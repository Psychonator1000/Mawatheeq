import {glide} from '@/lib/glide';
import {Fragment,useMemo,useState} from 'react';
import {Plus,Printer,ScanLine,Send,Trash2,Inbox,Users,List,CalendarDays,Pencil,HandHelping} from 'lucide-react';
import {toast} from 'sonner';
import {departmentRequest} from '@/lib/local-auth';
import type {CaseSummary} from '@/lib/departments';
import {CUSTODY_STATES,PAPER_FILES_EVENT,PURPOSES,type ArchiveFile,type ArchiveLocation,type ArchiveRequest,type Custody} from '@/lib/archive';
import {SHELF_SOURCES,likelySource,sittingFrom,type ShelfSource,type Sitting} from '@/lib/archive-shelves';
import {clientName} from '@/lib/clients';
import {matchLawyer} from '@/lib/lawyer-match';
import {shiftDays} from '@/lib/case-desk';
import {formatDate,todayISO} from '@/lib/domain';
import {handoverSheetsHtml,listHtml,printHtml} from '@/lib/print';
import {Field,DateField,Empty} from '../shared';
import {CompactDate} from '../date-picker';
import {OfficeSelect} from '../office-shared';
import Needs from '../needs';

type Person={id:string;username:string;displayName:string};
type Row={fileId:string;holderId:string;purpose:string;from:Exclude<ShelfSource,''>;sitting:string};
type Line={holder:string;cells:string[]};
type Sent={date:string;lines:Line[];delivered:boolean};
type PrintMode='list'|'pages'|'sections';
const personName=(p:Person)=>p.displayName||p.username;
const SITTING='حضور جلسة';

/**
 * «كشف التسليم»: the morning list of files going out. Scan or type each archive number or case code, or take a day's
 * sittings, pick who receives each file and which kind of shelf it came from, and send: every recipient is notified and
 * confirms with «استلمت». When the archive has already handed the papers over, it says so itself («سلّمتها بنفسي») and
 * nobody has to press anything. The sheet prints for signatures, as on paper.
 */
export default function DispatchSheet({files,locations,custody,cases,people,requests,sittings,canPrint,printedBy,onDone}:{files:ArchiveFile[];locations:ArchiveLocation[];custody:Map<string,Custody>;cases:CaseSummary[];people:Person[];requests:ArchiveRequest[];
 /** Each file's sittings, soonest first. */ sittings:Map<string,Sitting[]>;canPrint:boolean;printedBy:string;onDone:()=>void}) {
 const today=todayISO();
 const [rows,setRows]=useState<Row[]>([]),[code,setCode]=useState(''),[holder,setHolder]=useState(''),[purpose,setPurpose]=useState('');
 const [view,setView]=useState<'all'|'person'>('all'),[mode,setMode]=useState<PrintMode>('list');
 const [date,setDate]=useState(today),[dueDate,setDueDate]=useState(''),[notes,setNotes]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState<Sent|null>(null);
 const [day,setDay]=useState(today),[fixing,setFixing]=useState<{fileId:string;value:string}|null>(null);
 const fileMap=useMemo(()=>new Map(files.map(f=>[f.id,f])),[files]),caseMap=useMemo(()=>new Map(cases.map(c=>[c.id,c])),[cases]);
 const fileOf=(id:string)=>fileMap.get(id),caseOf=(id:string)=>caseMap.get(id),nameOf=(id:string)=>{const p=people.find(x=>x.id===id);return p?personName(p):''};
 const open=requests.filter(r=>!r.archived&&(r.payload.status==='pending'||r.payload.status==='ready')&&r.payload.requesterId&&custody.get(r.subjectId)?.state==='in'&&!rows.some(x=>x.fileId===r.subjectId));
 // Which shelf a file came from and its sitting, as recorded; both can be changed on its line.
 const place=(f:ArchiveFile,on?:string):Pick<Row,'from'|'sitting'>=>{const shelf=locations.find(l=>l.id===custody.get(f.id)?.locationId),next=sittingFrom(sittings.get(f.id),on||today);
  const from=likelySource(shelf?.payload,next,today);return {from,sitting:on||(from==='sittings'?next?.date||'':'')}};
 function add(list:ArchiveFile[],extra:Partial<Row>={}){
  const fresh=list.filter(f=>!rows.some(r=>r.fileId===f.id));
  const away=fresh.filter(f=>custody.get(f.id)?.state!=='in');
  if(away.length){const c=custody.get(away[0].id)!;toast.error(`الملف ${away[0].payload.number} خارج الأرشيف الآن (${CUSTODY_STATES[c.state]}${c.holder?': '+c.holder:''}).`)}
  const ok=fresh.filter(f=>custody.get(f.id)?.state==='in');
  if(ok.length)setRows(r=>[...r,...ok.map(f=>({fileId:f.id,holderId:holder,purpose,...place(f),...extra}))]);
  return ok.length;
 }
 // An archive number, a case code (every paper file of that case), or a bare number of either.
 function find(text:string){const v=text.trim(),up=v.toUpperCase();
  let found=files.filter(f=>f.payload.number.toUpperCase()===up||f.payload.number.toUpperCase()==='ARC-'+up);
  if(!found.length){const ids=new Set(cases.filter(c=>c.code&&c.code.toUpperCase()===up).map(c=>c.id));found=files.filter(f=>ids.has(f.caseId))}
  if(!found.length)toast.error('لا يوجد ملف بهذا الرقم أو كود القضية: '+v);
  return found}
 function scan(){if(!code.trim())return;const found=find(code);if(!found.length)return;
  if(found.every(f=>rows.some(r=>r.fileId===f.id))){toast.message('الملف مضاف إلى الكشف بالفعل.');setCode('');return}
  if(add(found))setCode('');
 }
 // A wrong number typed: the line takes the right file and keeps its recipient and purpose.
 function fix(){const x=fixing;if(!x)return;const v=x.value.trim(),old=fileOf(x.fileId);if(!v||v.toUpperCase()===old?.payload.number.toUpperCase()){setFixing(null);return}
  const found=find(v);if(!found.length)return;const f=found.find(f=>!rows.some(r=>r.fileId===f.id)&&custody.get(f.id)?.state==='in');
  if(!f){const c=custody.get(found[0].id);toast.error(rows.some(r=>r.fileId===found[0].id)?`الملف ${found[0].payload.number} مضاف إلى الكشف بالفعل.`:`الملف ${found[0].payload.number} خارج الأرشيف الآن${c?.holder?' ('+c.holder+')':''}.`);return}
  setRows(r=>r.map(y=>y.fileId===x.fileId?{...y,fileId:f.id,...place(f)}:y));setFixing(null);toast.success('صُحّح الرقم إلى '+f.payload.number,{id:'fix-'+x.fileId})}
 const addRequests=()=>{let n=0;for(const r of open){const f=fileOf(r.subjectId);if(f&&!rows.some(x=>x.fileId===f.id)){setRows(x=>[...x,{fileId:f.id,holderId:r.payload.requesterId,purpose:r.payload.purpose,...place(f)}]);n++}}if(n)toast.success(`أُضيف ${n} ملف مطلوب`)};
 const update=(id:string,v:Partial<Row>)=>setRows(r=>r.map(x=>x.fileId===id?{...x,...v}:x));
 // The files a day's sittings need, each to who attends it: the person named in the calendar, or the case's lawyer.
 const names=people.map(personName);
 const ofDay=(d:string)=>files.flatMap(f=>{const s=sittings.get(f.id)?.find(x=>x.date===d);return s?[{f,s}]:[]}).sort((a,b)=>(a.s.time||'99').localeCompare(b.s.time||'99')||a.f.payload.number.localeCompare(b.f.payload.number,'en',{numeric:true}));
 const attendee=(s:Sitting)=>people.find(p=>p.id===s.assigneeId)?.id||(()=>{const n=matchLawyer(s.lawyer,names);return n?people.find(p=>personName(p)===n)?.id||'':''})();
 const tomorrow=shiftDays(today,1),dayFiles=ofDay(day),ready=dayFiles.filter(x=>custody.get(x.f.id)?.state==='in'&&!rows.some(r=>r.fileId===x.f.id));
 const addSittings=(list:{f:ArchiveFile;s:Sitting}[])=>{setRows(r=>[...r,...list.filter(x=>!r.some(y=>y.fileId===x.f.id)).map(({f,s})=>({fileId:f.id,holderId:holder||attendee(s),purpose:purpose||SITTING,...place(f,s.date)}))])};
 const missing=rows.filter(r=>!r.holderId).length;
 const source=(r:Row)=>SHELF_SOURCES[r.from]+(r.sitting?' · جلسة '+formatDate(r.sitting):'');
 const line=(r:Row):Line=>{const f=fileOf(r.fileId)!,k=caseOf(f.caseId);return {holder:nameOf(r.holderId)||'بلا مستلم',cells:[k?.code||'',f.payload.number,k?clientName(k):f.payload.title,k?.opponent||'',source(r),r.purpose]}};
 // One list with a signature per file, a page for each recipient, or one sheet divided by recipient.
 const byHolder=(lines:Line[])=>{const m=new Map<string,Line[]>();for(const l of lines){if(!m.has(l.holder))m.set(l.holder,[]);m.get(l.holder)!.push(l)}return [...m].map(([name,ls])=>({name,rows:ls.map((l,i)=>[String(i+1),...l.cells])}))};
 const print=(s:Pick<Sent,'date'|'lines'>,how:PrintMode,only?:string)=>{const lines=only?s.lines.filter(l=>l.holder===only):s.lines,title='كشف تسليم ملفات من الأرشيف',sub=formatDate(s.date);
  const html=how==='list'?listHtml(title,`${sub} · ${lines.length} ملف`,['م','الكود','رقم الأرشيف','الموكل','الخصم','المصدر','المستلم','الغرض','توقيع المستلم'],lines.map((l,i)=>[String(i+1),...l.cells.slice(0,5),l.holder,l.cells[5],'']),formatDate(today),printedBy)
   :handoverSheetsHtml(title,sub,['م','الكود','رقم الأرشيف','الموكل','الخصم','المصدر','الغرض'],byHolder(lines),how==='pages',formatDate(today),printedBy);
  if(!printHtml(html))toast.error('تعذر فتح نافذة الطباعة.')};
 const printChoice=<OfficeSelect label="طريقة الطباعة" value={mode} onChange={v=>setMode(v as PrintMode)} options={[['list','كشف واحد بتوقيع لكل ملف'],['pages','صفحة لكل مستلم'],['sections','صفحة واحدة مقسّمة حسب المستلم']]}/>;
 async function send(delivered:boolean){setBusy(true);setError('');
  try{const lines=rows.map(line);
   await departmentRequest('dispatch',{workspace:'archive',date,notes,...(delivered?{delivered:true}:{}),items:rows.map(r=>({fileId:r.fileId,holderId:r.holderId,purpose:r.purpose,dueDate,fromShelf:r.from,sittingDate:r.from==='sittings'?r.sitting:''}))});
   setSent({date,lines,delivered});setRows([]);setNotes('');onDone();dispatchEvent(new Event(PAPER_FILES_EVENT));
   if(delivered)toast.success(`سُجّل تسليم ${lines.length} ملف باسمك`,{description:'الملفات الآن مع مستلميها، ولا يلزمهم الضغط على شيء.'});
   else toast.success(`أُرسل ${lines.length} ملف وأُشعر المستلمون`,{description:'يظهر كل ملف «بانتظار تأكيد الاستلام» حتى يضغط صاحبه «استلمت» أو تؤكد التسليم من «العهدة».'})}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const rowEl=(r:Row,i:number)=>{const f=fileOf(r.fileId);if(!f)return null;const k=caseOf(f.caseId),n=f.payload.number,s=sittings.get(f.id)?.find(x=>x.date===r.sitting)||sittingFrom(sittings.get(f.id),today);return <tr key={r.fileId}><td>{i+1}</td>
    <td className="nowrap">{fixing?.fileId===r.fileId?<input className="dispatch-fix" dir="ltr" autoFocus aria-label={'الرقم الصحيح بدلاً من '+n} value={fixing.value} onChange={e=>setFixing({...fixing,value:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();fix()}else if(e.key==='Escape'){e.stopPropagation();setFixing(null)}}} onBlur={()=>{fix();setFixing(null)}}/>
     :<span className="dispatch-code"><b dir="ltr">{n}</b><button type="button" className="icon-btn" title="تصحيح الرقم" aria-label={'تصحيح '+n} onClick={()=>setFixing({fileId:r.fileId,value:n})}><Pencil size={13}/></button></span>}</td>
    <td><b>{k?`${k.code||k.autoNumber||''} · ${clientName(k)}`:f.payload.title}</b><small>{k?'ضد '+k.opponent:f.payload.type}</small></td>
    <td><div className="dispatch-from"><span className="work-chips" role="group" aria-label={'مصدر '+n}>{(['cases','sittings'] as const).map(v=><button key={v} type="button" className={'work-chip'+(r.from===v?' on':'')} aria-pressed={r.from===v} onClick={()=>update(f.id,{from:v,sitting:v==='sittings'?r.sitting||s?.date||'':r.sitting})}>{SHELF_SOURCES[v]}</button>)}</span>
     {(r.from==='sittings'||r.sitting)&&<CompactDate label={'جلسة '+n} value={r.sitting} onChange={v=>update(f.id,{sitting:v})}/>}</div>
     {s&&<small>{[r.sitting===s.date?'':'جلسته القادمة '+formatDate(s.date),s.time,s.court].filter(Boolean).join(' · ')}</small>}</td>
    <td><OfficeSelect label={'مستلم '+n} value={r.holderId} onChange={v=>update(f.id,{holderId:v})} empty="اختر المستلم" options={people.map(p=>[p.id,personName(p)])}/></td>
    <td><Field label={'غرض '+n} value={r.purpose} onChange={v=>update(f.id,{purpose:v})} suggestions={PURPOSES}/></td>
    <td><button type="button" className="icon-btn" aria-label={'حذف '+n+' من الكشف'} onClick={()=>setRows(x=>x.filter(y=>y.fileId!==f.id))}><Trash2 size={15}/></button></td></tr>};
 // By recipient: each person's files together, in the order they were first added; files with no recipient yet last.
 const groups=[...new Set(rows.map(r=>r.holderId))].sort((a,b)=>Number(!a)-Number(!b)).map(id=>({id,items:rows.map((r,i)=>({r,i})).filter(x=>x.r.holderId===id)}));
 const openOf=(id:string)=>open.filter(r=>r.payload.requesterId===id);
 const addFor=(id:string)=>{const list=openOf(id);setRows(x=>[...x,...list.flatMap(r=>{const f=fileOf(r.subjectId);return f&&!x.some(y=>y.fileId===f.id)?[{fileId:f.id,holderId:id,purpose:r.payload.purpose,...place(f)}]:[]})]);toast.success(`أُضيف ${list.length} ملف مطلوب لـ ${nameOf(id)}`)};
 const bad=!date||(!!dueDate&&dueDate<date);
 return <section className="panel dispatch-sheet"><div className="panel-head"><div><h2 className="books-echo">كشف التسليم</h2><p className="panel-note">أضف الملفات بالباركود أو الرقم أو الكود، أو من جلسات اليوم، واختر مستلم كل ملف. أرسلها ليؤكد كل مستلم بنفسه، أو سجّل أنك سلّمتها فلا يلزمه شيء.</p></div>
  {open.length>0&&<button type="button" className="btn" onClick={addRequests}><Inbox size={15}/> إضافة الطلبات المفتوحة ({open.length})</button>}</div>
  {sent&&<div className="notice dispatch-done" role="status"><span>{sent.delivered?'سُجّل تسليم':'أُرسل'} كشف {formatDate(sent.date)}: {sent.lines.length} ملف.</span>{canPrint&&<>{printChoice}<button type="button" className="btn" onClick={()=>print(sent,mode)}><Printer size={15}/> طباعة الكشف للتوقيع</button></>}<button type="button" className="btn" onClick={()=>setSent(null)}>إخفاء</button></div>}
  <div className="dispatch-add"><div className="archive-scan"><ScanLine size={18} aria-hidden/><label className="field"><span>رقم الأرشيف أو كود القضية</span><input dir="ltr" value={code} onChange={e=>setCode(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();scan()}}} placeholder="ARC-00001 أو 4532"/></label><button type="button" className="btn" onClick={scan}><Plus size={15}/> إضافة</button></div>
   <OfficeSelect label="المستلم للملفات المضافة" value={holder} onChange={setHolder} empty="اختر لكل ملف" options={people.map(p=>[p.id,personName(p)])}/>
   <Field label="الغرض للملفات المضافة" value={purpose} onChange={setPurpose} suggestions={PURPOSES}/>
   <DateField label="تاريخ التسليم" value={date} onChange={setDate}/><DateField label="موعد الإعادة" value={dueDate} onChange={setDueDate}/></div>
  <section className="dispatch-day" aria-label="ملفات الجلسات"><div className="dispatch-day-head"><CalendarDays size={15} aria-hidden/><b>ملفات جلسات</b>
    <div className="work-chips" role="group" aria-label="يوم الجلسات">{([[today,'اليوم'],[tomorrow,'غداً']] as const).map(([d,l])=><button key={d} type="button" className={'work-chip'+(day===d?' on':'')} aria-pressed={day===d} onClick={()=>glide(()=>setDay(d))}>{l} <b>{ofDay(d).length}</b></button>)}</div>
    <CompactDate label="يوم آخر" value={day} onChange={setDay}/>
    {ready.length>0&&<button type="button" className="btn" onClick={()=>addSittings(ready)}><Plus size={15}/> إضافتها كلها ({ready.length})</button>}</div>
   {!dayFiles.length?<p className="muted">لا ملفات لها جلسة في {formatDate(day)}.</p>:<ul>{dayFiles.map(({f,s})=>{const k=caseOf(f.caseId),c=custody.get(f.id),on=rows.some(r=>r.fileId===f.id);return <li key={f.id}><b dir="ltr">{f.payload.number}</b><span>{k?`${clientName(k)} ضد ${k.opponent}`:f.payload.title}<small>{[s.time,s.court,s.lawyer].filter(Boolean).join(' · ')}</small></span>
     {on?<span className="tag green">في الكشف</span>:c?.state==='in'?<button type="button" className="btn" aria-label={'إضافة '+f.payload.number} onClick={()=>addSittings([{f,s}])}><Plus size={14}/> إضافة</button>:<span className="tag amber">{c?.holder?'مع '+c.holder:'خارج الأرشيف'}</span>}</li>})}</ul>}</section>
  {rows.length>0&&<div className="status-chips dispatch-view" role="group" aria-label="عرض الكشف"><button type="button" className={'chip'+(view==='all'?' on':'')} aria-pressed={view==='all'} onClick={()=>glide(()=>setView('all'))}><List size={14}/> كل الملفات</button><button type="button" className={'chip'+(view==='person'?' on':'')} aria-pressed={view==='person'} onClick={()=>glide(()=>setView('person'))}><Users size={14}/> حسب المستلم <b>{new Set(rows.map(r=>r.holderId).filter(Boolean)).size}</b></button></div>}
  {!rows.length?<Empty title="الكشف فارغ" text="امسح باركود الملف أو اكتب رقمه أو كود القضية ثم اضغط Enter."/>:<div className="table-wrap"><table className="office-table dispatch-table"><thead><tr><th>م</th><th>رقم الأرشيف</th><th>الملف والقضية</th><th>من أي رف</th><th>المستلم</th><th>الغرض</th><th><span className="sr-only">حذف</span></th></tr></thead><tbody>
   {view==='all'?rows.map((r,i)=>rowEl(r,i)):groups.map(g=><Fragment key={g.id||'none'}><tr className="dispatch-group"><th colSpan={7}><span><Users size={14} aria-hidden/> {g.id?nameOf(g.id):'بلا مستلم بعد'} · {g.items.length} ملف</span>
    {g.id&&canPrint&&<button type="button" className="btn" disabled={busy} onClick={()=>print({date,lines:g.items.map(x=>line(x.r))},'pages',nameOf(g.id))}><Printer size={14}/> كشفه وحده</button>}
    {g.id&&(openOf(g.id).length>0)&&<button type="button" className="btn" onClick={()=>addFor(g.id)}><Inbox size={14}/> طلباته المفتوحة ({openOf(g.id).length})</button>}</th></tr>
    {g.items.map(x=>rowEl(x.r,x.i))}</Fragment>)}</tbody></table></div>}
  {rows.length>0&&<div className="dispatch-foot"><Field label="ملاحظات الكشف" value={notes} onChange={setNotes} placeholder="مثل: ملفات جلسات الغد"/>
   <Needs items={[missing>0&&`اختر المستلم لـ ${missing} ملف`,!date&&'اختر «تاريخ التسليم»',!!dueDate&&dueDate<date&&'موعد الإعادة يسبق تاريخ التسليم']}/>
   {error&&<p role="alert" className="notice">{error}</p>}
   <div className="actions"><button type="button" className="btn primary" disabled={busy||missing>0||bad} onClick={()=>void send(false)}><Send size={15}/> إرسال وإشعار المستلمين ({rows.length})</button>
    <button type="button" className="btn" title="الأوراق معهم الآن: يُسجَّل التسليم باسمك ولا ينتظر ضغطهم «استلمت»" disabled={busy||missing>0||bad} onClick={()=>void send(true)}><HandHelping size={15}/> سلّمتها بنفسي ({rows.length})</button>
    {canPrint&&<>{printChoice}<button type="button" className="btn" disabled={busy||missing>0} onClick={()=>print({date,lines:rows.map(line)},mode)}><Printer size={15}/> معاينة الكشف</button></>}<button type="button" className="btn" disabled={busy} onClick={()=>setRows([])}>تفريغ الكشف</button></div></div>}
 </section>;
}
