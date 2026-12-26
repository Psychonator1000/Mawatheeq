'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {Plus,Printer,Pencil,Trash2,Search,Reply} from 'lucide-react';
import {toast} from 'sonner';
import {consultationRequest} from '@/lib/local-auth';
import type {Permissions} from '@/lib/permissions';
import {todayISO,formatDate,normalize} from '@/lib/domain';
import {KINDS,MONTHS,QUARTERS,REPLY_VIA,STATES,TARGET_DAYS,TARGET_RATE,VIA,bareName,consultationReport,countBy,daysWord,guessKind,isLate,replyDays,stateOf,timeLabel,type Consultation,type Kind} from '@/lib/consultations';
import {consultationFormHtml,consultationReportHtml,num} from '@/lib/consultation-print';
import {printHtml} from '@/lib/print';
import {Field,DateField,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import PageNavigation from '../page-navigation';
import {PulseStrip,PulseTile} from '../pulse';
import {EditorDialog,StatusMessage} from './shared';
import {DeskTitle} from '../desk/frame';

type Register={canEdit:boolean;next:number;rows:Consultation[];people:string[]};
const PER_PAGE=12,FILTERS=['new','prog','late','done'] as const;
const blank=():Consultation=>({id:'',number:null,client_name:'',received_on:todayISO(),subject:'',kind:'',received_via:'',assignee:'',second_assignee:'',assignee_replied_on:null,assignee_replied_via:'',client_replied_on:null,client_replied_via:'',minutes:null,second_minutes:null,follow_on:null,closed:false,notes:'',box:'',revision:0});
const send=(html:string)=>{if(!printHtml(html))toast.error('تعذرت الطباعة من هذا المتصفح.')};

/** «سجل الاستشارات» in «الاستقبال» (owner, 24 December 2026): the register, with the sheet's columns and the office form, and its report. */
export default function Consultations({access,view,chips,desk=false}:{access:Permissions;view:'consult'|'report';chips:ReactNode;desk?:boolean}){
 const [data,setData]=useState<Register|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0),[edited,setEdited]=useState<Consultation|null>(null),[busy,setBusy]=useState(false);
 const today=todayISO(),[find,setFind]=useState(''),[filter,setFilter]=useState<''|typeof FILTERS[number]>(''),[person,setPerson]=useState(''),[page,setPage]=useState(1);
 const [year,setYear]=useState(Number(today.slice(0,4))),[quarter,setQuarter]=useState(0);
 useEffect(()=>{let live=true;consultationRequest<Register>('list').then(d=>{if(live){setData(d);setError('')}}).catch(e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[version]);
 const rows=useMemo(()=>data?.rows||[],[data]),edit=!!data?.canEdit&&access.canEdit;
 async function save(c:Consultation){setBusy(true);try{const {id,...rest}=c;await consultationRequest('save',{consultation:id?c:rest});setEdited(null);toast.success('حُفظت الاستشارة');setVersion(v=>v+1)}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function remove(c:Consultation){if(!window.confirm(`حذف الاستشارة رقم ${c.number} «${c.client_name}»؟`))return;try{await consultationRequest('delete',{id:c.id,revision:c.revision});setVersion(v=>v+1)}catch(e){toast.error((e as Error).message)}}
 const has=(c:Consultation,f:string)=>f==='late'?isLate(c,today):stateOf(c)===f;
 const words=normalize(find).toLowerCase().split(' ').filter(Boolean);
 const found=rows.filter(c=>{if(person&&![c.assignee,c.second_assignee].some(n=>normalize(bareName(n))===normalize(person)))return false;
  const text=normalize([c.number,'#'+c.number,c.client_name,c.subject,c.notes,c.assignee,c.second_assignee].join(' ')).toLowerCase();return words.every(w=>text.includes(w))});
 const list=found.filter(c=>!filter||has(c,filter)),pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages);
 const pick=(f:typeof filter)=>{setFilter(filter===f?'':f);setPage(1)};
 const people=useMemo(()=>countBy(rows.flatMap(r=>[bareName(r.assignee),bareName(r.second_assignee)])).map(([n])=>n),[rows]);
 const report=consultationReport(rows,year,quarter,today);
 const years=[...new Set([Number(today.slice(0,4)),...rows.filter(r=>r.received_on).map(r=>Number(r.received_on!.slice(0,4)))])].sort((a,b)=>b-a);
 return <section className="panel work-desk reception-desk">
  <div className="work-desk-head"><DeskTitle desk={desk} classic="الاستقبال" title={view==='report'?'تقرير الاستشارات':'سجل الاستشارات'} count={view==='report'?String(year):list.length}/>{chips}<div className="actions">
   {view==='report'?<>
    <div className="work-chips" role="group" aria-label="الفترة">{['السنة كاملة',...QUARTERS.map(q=>q[0])].map((label,q)=><button key={label} className={'work-chip'+(quarter===q?' on':'')} aria-pressed={quarter===q} disabled={q>0&&report.quarters[q-1].ahead} onClick={()=>setQuarter(q)}>{label}</button>)}</div>
    <OfficeSelect label="السنة" value={String(year)} onChange={v=>{setYear(Number(v)||year);setQuarter(0)}} options={years.map(y=>[String(y),String(y)])}/>
    {access.canExport&&<button className="btn" disabled={!report.quarters.some(q=>q.count)} onClick={()=>send(consultationReportHtml(report,year,quarter,formatDate(today)))}><Printer size={15}/> طباعة التقرير</button>}</>
   :edit&&<button className="btn primary" onClick={()=>setEdited(blank())}><Plus size={15}/> استشارة جديدة</button>}
  </div></div>
  {!data||error?<StatusMessage loading={!data&&!error} error={error}/>:view==='report'?<ReportView report={report} year={year} quarter={quarter} onQuarter={q=>setQuarter(quarter===q?0:q)}/>:<>
   <PulseStrip label="ملخص الاستشارات"><PulseTile title="الاستشارات" value={found.length} sub="استشارة" onClick={()=>{setFilter('');setPage(1)}} on={!filter} parts={FILTERS.map(f=>({label:f==='late'?'متأخرة':STATES[f][0],value:found.filter(c=>has(c,f)).length,tone:f==='late'?'red':STATES[f][1],on:filter===f,onClick:()=>pick(f)}))}/></PulseStrip>
   {rows.length>0&&<div className="work-desk-filters"><label className="field"><span>بحث</span><span className="consult-find"><Search size={15} aria-hidden/><input value={find} onChange={e=>{setFind(e.target.value);setPage(1)}} placeholder="الرقم أو العميل أو الموضوع"/></span></label>
    <OfficeSelect label="المكلف" value={person} onChange={v=>{setPerson(v);setPage(1)}} empty="الكل" options={people.map(p=>[p,p])}/></div>}
   <div className="work-desk-body">{!list.length?<Empty title={rows.length?'لا استشارات مطابقة':'لا استشارات مسجلة بعد'} text={rows.length?'غيّر البحث أو اعرض الكل.':'سجّل كل استشارة عند ورودها، ثم تاريخ رد المكلف والرد على العميل.'}/>
    :<ul className="story-list consult-lines" aria-label="سجل الاستشارات"><li className="story-head" aria-hidden><span>الرقم</span><span>العميل</span><span>الموضوع</span><span>المكلف</span><span>الحالة</span><span/></li>
     {list.slice((current-1)*PER_PAGE,current*PER_PAGE).map(c=>{const state=stateOf(c),late=isLate(c,today),days=replyDays(c);return <li key={c.id}><div className={'story-row e-'+(late?'red':STATES[state][1])}>
      <span className="story-num">{c.number}<small>{c.received_on?formatDate(c.received_on):'بلا تاريخ'}</small></span>
      <span><b>{c.client_name}</b>{c.received_via&&<small>{c.received_via}</small>}</span>
      <span className="line-story consult-subject" title={[c.subject,c.notes].filter(Boolean).join('\n')}>{c.subject}</span>
      <span>{c.assignee||'—'}{c.second_assignee&&<small>{c.second_assignee}</small>}</span>
      <span><span className={'tag '+(late?'red':STATES[state][1])}>{late?'متأخرة':STATES[state][0]}</span><small>{c.client_replied_on?(days===null?formatDate(c.client_replied_on):days===0?'رُد في اليوم نفسه':`رُد خلال ${daysWord(days)}`):c.follow_on&&state!=='done'?'متابعة '+formatDate(c.follow_on):c.assignee_replied_on?'رد المكلف '+formatDate(c.assignee_replied_on):timeLabel(c)}</small></span>
      <span className="actions">{edit&&state!=='done'&&<button className="btn" onClick={()=>setEdited(state==='new'&&!c.assignee_replied_on?{...c,assignee_replied_on:today}:{...c,client_replied_on:today})}><Reply size={14}/> {state==='new'?'رد المكلف':'رُد على العميل'}</button>}
       {access.canExport&&<button className="icon-btn" aria-label={'طباعة استمارة '+c.number} title="طباعة الاستمارة" onClick={()=>send(consultationFormHtml(c,formatDate(today)))}><Printer size={14}/></button>}
       {edit&&<button className="icon-btn" aria-label={'تعديل '+c.number} title="تعديل" onClick={()=>setEdited(c)}><Pencil size={14}/></button>}
       {edit&&<button className="icon-btn" aria-label={'حذف '+c.number} title="حذف" onClick={()=>void remove(c)}><Trash2 size={14}/></button>}</span></div></li>})}</ul>}
    {list.length>PER_PAGE&&<PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/>}</div></>}
  {edited&&data&&<Editor value={edited} register={data} busy={busy} onSave={c=>void save(c)} onClose={()=>setEdited(null)}/>}
 </section>;
}

function Editor({value,register,busy,onSave,onClose}:{value:Consultation;register:Register;busy:boolean;onSave:(c:Consultation)=>void;onClose:()=>void}){
 const [c,setC]=useState(value),set=(p:Partial<Consultation>)=>setC(x=>({...x,...p}));
 // What was written before is offered again, so the same client and the same way of answering are written one way.
 const known=useMemo(()=>{const r=register.rows,of=(names:string[],more:string[]=[])=>[...new Set([...countBy(names).map(([n])=>n),...more])];
  return {clients:of(r.map(x=>x.client_name)),via:of(r.map(x=>x.received_via),VIA),people:of(r.flatMap(x=>[x.assignee,x.second_assignee]),register.people),assignee:of(r.map(x=>x.assignee_replied_via),REPLY_VIA),client:of(r.map(x=>x.client_replied_via),REPLY_VIA)}},[register]);
 const hours=(key:'minutes'|'second_minutes',label:string)=><label className="field"><span>{label}</span><input type="number" min="0" step="0.25" inputMode="decimal" placeholder="مثلاً 1.5" value={c[key]===null?'':c[key]!/60} onChange={e=>set({[key]:e.target.value===''?null:Math.round(Number(e.target.value)*60)})}/></label>;
 const kind=c.kind||guessKind(c.subject);
 return <EditorDialog title={value.id?`استشارة رقم ${value.number}`:'استشارة جديدة'} description="بيانات استمارة الاستشارة القانونية." busy={busy} onClose={onClose}>
  <form className="office-form consult-form" onSubmit={e=>{e.preventDefault();if(!c.client_name.trim()){toast.error('اكتب اسم العميل.');return}if(!c.subject.trim()){toast.error('اكتب موضوع الاستشارة.');return}onSave({...c,kind})}}><div className="form-grid">
   <Field label="اسم العميل" value={c.client_name} onChange={x=>set({client_name:x})} suggestions={known.clients} placeholder="اسم العميل"/>
   <label className="field"><span>رقم الاستشارة</span><input type="number" min="1" value={c.number??''} placeholder={String(value.id?value.number:register.next)} onChange={e=>set({number:e.target.value===''?null:Number(e.target.value)})}/></label>
   <DateField label="تاريخ الورود" value={c.received_on||''} onChange={x=>set({received_on:x||null})}/>
   <Field label="وردت من خلال" value={c.received_via} onChange={x=>set({received_via:x})} suggestions={known.via}/>
   <OfficeSelect label="نوع الاستشارة" value={kind} onChange={x=>set({kind:x as Kind})} empty="من الموضوع" options={Object.entries(KINDS)}/>
   <Field label="رقم ملف الحفظ" value={c.box} onChange={x=>set({box:x})} placeholder="Box File"/>
   <Field label="موضوع الاستشارة" value={c.subject} onChange={x=>set({subject:x})} wide multiline/>
   <Field label="المكلف بالاستشارة" value={c.assignee} onChange={x=>set({assignee:x})} suggestions={known.people}/>
   <Field label="مكلف ثانٍ" value={c.second_assignee} onChange={x=>set({second_assignee:x})} suggestions={known.people} placeholder="إن وجد"/>
   {hours('minutes',c.second_assignee?'ساعات المكلف':'وقت الاستشارة (ساعات)')}
   <DateField label="رد المكلف بتاريخ" value={c.assignee_replied_on||''} onChange={x=>set({assignee_replied_on:x||null})}/>
   <Field label="رد المكلف من خلال" value={c.assignee_replied_via} onChange={x=>set({assignee_replied_via:x})} suggestions={known.assignee}/>
   <DateField label="تاريخ المتابعة" value={c.follow_on||''} onChange={x=>set({follow_on:x||null})}/>
   <DateField label="الرد على العميل بتاريخ" value={c.client_replied_on||''} onChange={x=>set({client_replied_on:x||null})}/>
   <Field label="الرد على العميل من خلال" value={c.client_replied_via} onChange={x=>set({client_replied_via:x})} suggestions={known.client}/>
   {c.second_assignee?hours('second_minutes','ساعات المكلف الثاني'):null}
   <Field label="ملاحظات" value={c.notes} onChange={x=>set({notes:x})} wide multiline/>
   <label className="check-row wide"><input type="checkbox" checked={c.closed} onChange={e=>set({closed:e.target.checked})}/> أُغلقت دون رد على العميل (للحفظ)</label>
  </div><div className="actions"><button className="btn primary" disabled={busy}>حفظ</button><button type="button" className="btn" onClick={onClose}>إلغاء</button></div></form>
 </EditorDialog>;
}

function Bars({title,rows,more}:{title:string;rows:[string,number,number?][];more?:string}){
 const shown=rows.filter(r=>r[1]),max=Math.max(1,...shown.map(r=>r[1]));
 return <section className="consult-box" aria-label={title}><h3>{title}</h3>{!shown.length?<p className="muted">—</p>:<ul>{shown.map(([name,n,second])=><li key={name} title={`${name}: ${n}${second?` (${second} مشاركاً)`:''}`}><span>{name}</span><i aria-hidden><u style={{width:n/max*100+'%'}}/></i><b>{n}</b></li>)}</ul>}{more&&<small className="muted">{more}</small>}</section>;
}
function ReportView({report,year,quarter,onQuarter}:{report:ReturnType<typeof consultationReport>;year:number;quarter:number;onQuarter:(q:number)=>void}){
 const t=report.total,most=Math.max(1,...report.months.map(m=>m.value));
 if(!report.quarters.some(q=>q.count))return <div className="work-desk-body"><Empty title={`لا استشارات مسجلة في ${year}`} text="يُحسب التقرير وحده من الاستشارات المسجلة."/></div>;
 return <div className="work-desk-body consult-report">
  <div className="consult-quarters">{report.quarters.map((q,i)=><button key={i} className={'consult-quarter'+(quarter===i+1?' on':'')} aria-pressed={quarter===i+1} disabled={q.ahead} onClick={()=>onQuarter(i+1)}>
   <span><b>{QUARTERS[i][0]}</b><small>{QUARTERS[i][1]}</small></span><strong>{q.ahead?'—':q.count}{q.change!==null&&<em dir="ltr" title="عن الربع السابق">{q.change>0?'▲':q.change<0?'▼':'='} {Math.abs(q.change)}%</em>}</strong>
   <dl><dt>عملاء مختلفون</dt><dd>{q.clients}</dd><dt>وسيط زمن الرد</dt><dd>{num(q.median,' يوم')}</dd><dt>ردود خلال يومين</dt><dd>{num(q.within,'%')}</dd><dt>ما زالت مفتوحة</dt><dd>{q.open}</dd><dt>الربع نفسه {year-1}</dt><dd>{q.lastYear}</dd></dl></button>)}</div>
  <div className="consult-boxes">
   <section className="consult-box" aria-label="الواردة شهرياً"><h3>الواردة شهرياً</h3><ol className="consult-months">{report.months.map((m,i)=><li key={m.label} title={`${MONTHS[i]} ${year}: ${m.value}`} className={quarter===Math.floor(i/3)+1?'on':''}><b>{m.value||''}</b><i aria-hidden><u style={{height:m.value/most*100+'%'}}/></i><span>{m.label}</span></li>)}</ol></section>
   <Bars title="أنواع الاستشارات" rows={report.kinds}/>
   <Bars title="أكثر العملاء طلباً" rows={report.clients.slice(0,7)} more={report.clients.length>7?`و${report.clients.length-7} آخرون`:''}/>
   <Bars title="المكلفون بالاستشارات" rows={report.people.slice(0,9)}/>
   <Bars title="وسيلة الورود" rows={report.via.slice(0,6)}/>
   <section className="consult-box" aria-label="المستهدف"><h3>المستهدف</h3><table className="night-week"><tbody>
    <tr><th>وسيط زمن الرد</th><td>{num(t.median,' يوم')}</td><td>{t.median===null?'—':<span className={'tag '+(t.median<=TARGET_DAYS?'green':'amber')}>{t.median<=TARGET_DAYS?'ضمن المستهدف':'أعلى من يومين'}</span>}</td></tr>
    <tr><th>ردود خلال يومين</th><td>{num(t.within,'%')}</td><td>{t.within===null?'—':<span className={'tag '+(t.within>=TARGET_RATE?'green':'amber')}>{t.within>=TARGET_RATE?'ضمن المستهدف':`المستهدف ${TARGET_RATE}%`}</span>}</td></tr>
    <tr><th>مفتوحة</th><td>{t.open}</td><td>{t.late?<span className="tag red">{t.late} متأخرة</span>:<span className="tag green">لا متأخرة</span>}</td></tr></tbody></table>
    <small className="muted">زمن الرد من {t.answered} استشارة سُجل فيها تاريخ الورود والرد على العميل.</small></section>
  </div></div>;
}
