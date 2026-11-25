import {useEffect,useMemo,useState} from 'react';
import {Printer,CheckSquare,Square,FileStack,RefreshCw,LoaderCircle} from 'lucide-react';
import {toast} from 'sonner';
import {filesRequest} from '@/lib/local-auth';
import {copyText} from '@/lib/polyfills';
import {orders,quickPlan} from './order-import';
import {departmentPages,type CollectionRecord} from '@/lib/departments';
import {missingDocumentFields} from '@/lib/collection-documents';
import {formatDate} from '@/lib/domain';
import CollectionImport from './collection-import';
import WordPreview,{type WordItem} from './word-preview';
import {makePapers,markPrinted,printedAll} from './papers';
import {useFolderPapers} from './folder-papers';
import {onLiveSettled} from '@/lib/live';
import {normalizeSearch} from '@/lib/case-browse';
import {Field,DateField,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import {StatusMessage} from './shared';
import {PulseStrip,PulseTile} from '../pulse';
import {tidyName} from '@/lib/clients';
import {addDays,todayISO} from '@/lib/domain';
import {Deliveries} from './deliveries';
import PageNavigation from '../page-navigation';

const PER_PAGE=25;

type Kind='claim'|'bundle';
const KINDS:Record<Kind,{label:string}>={bundle:{label:'حافظة مستندات'},claim:{label:'صحيفة الدعوى'}};
type Row={record:CollectionRecord;missing:Record<Kind,string[]>};

/**
 * «طباعة الحافظة والدعوى»: choose any number of collection files (or make them from a client's Excel list of payment
 * orders) and each paper opens as it will print, to be corrected on the page and downloaded as its own Word file, named
 * after the opposite party. Each paper is generated on the server from the file's current data (revision-checked and
 * kept as an immutable snapshot), exactly as when generated one at a time.
 */
export default function BatchPrint({canExport,canImport=false,clients=[],onImported,version:outer}:{canExport:boolean;canImport?:boolean;clients?:{id:string;name:string}[];onImported?:()=>void;version?:unknown}){
 const [records,setRecords]=useState<CollectionRecord[]|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const [kinds,setKinds]=useState<'bundle'|'claim'|'both'>('bundle'),[search,setSearch]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[show,setShow]=useState<'unprinted'|'printed'|'ready'|'missing'|'all'>('unprinted'),[client,setClient]=useState(''),[batch,setBatch]=useState(''),[delivery,setDelivery]=useState('');
 const [preview,setPreview]=useState<WordItem[]|null>(null);
 const [selected,setSelected]=useState<Set<string>>(new Set()),[progress,setProgress]=useState<{done:number;total:number}|null>(null),[skipped,setSkipped]=useState<{name:string;reason:string}[]>([]);
 // Read again when the collections page saved (a file completed by a new reading).
 // Changes made on the files page, by a colleague or in another window, read in once they settle (inside the collections
 // workspace the files page's own copy brings them, through `version`).
 const standalone=outer===undefined;
 useEffect(()=>standalone?onLiveSettled('collections',()=>setVersion(v=>v+1)):undefined,[standalone]);
 useEffect(()=>{let active=true;departmentPages<CollectionRecord>('collections','records_page').then(r=>{if(active){setRecords(r.filter(x=>x.kind==='file'));setError('')}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[version,outer]);
 const wanted:Kind[]=kinds==='both'?['bundle','claim']:[kinds];
 const rows=useMemo<Row[]>(()=>(records||[]).filter(r=>!r.archived).map(r=>({record:r,missing:{claim:missingDocumentFields(r.payload,'claim'),bundle:missingDocumentFields(r.payload,'bundle')}})),[records]);
 const ready=(row:Row)=>wanted.every(k=>!row.missing[k].length);
 // Whose files to print (owner, 12 November 2026: «make me choose who to print»): one client, and one batch of a client's list.
 const who=(row:Row)=>tidyName(row.record.payload.company||'').trim();
 const clientsHere=useMemo(()=>{const m=new Map<string,number>();for(const r of rows){const k=tidyName(r.record.payload.company||'').trim();if(k)m.set(k,(m.get(k)||0)+1)}return [...m.entries()].sort((a,b)=>b[1]-a[1])},[rows]);
 const batchesHere=useMemo(()=>{const m=new Map<string,number>();for(const r of rows){if(client&&tidyName(r.record.payload.company||'').trim()!==client)continue;const k=String(r.record.payload.batchNumber||'').trim();if(k)m.set(k,(m.get(k)||0)+1)}return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ar',{numeric:true}))},[rows,client]);
 // The deliveries as sections here too (owner, 25 November 2026: «why don't the files organization carry over to the
 // actual good use case of printing?»): a delivery's files alone, printed or not by the papers chosen.
 const inDelivery=(row:Row)=>!delivery||(delivery==='none'?!row.record.delivery:row.record.delivery===delivery);
 // Counted as Arabic counts: «ملف واحد جاهز طُبع»، «ملفان جاهزان طُبعا»، «3 ملفات جاهزة طُبعت»، «182 ملفاً جاهزاً طُبع»، «200 ملف جاهز طُبع».
 const readyPrinted=(n:number)=>n===1?'ملف واحد جاهز طُبع':n===2?'ملفان جاهزان طُبعا':n%100>=3&&n%100<=10?`${n} ملفات جاهزة طُبعت`:n%100<=2?`${n} ملف جاهز طُبع`:`${n} ملفاً جاهزاً طُبع`;
 const shownPrinted=rows.filter(row=>inDelivery(row)&&(!client||who(row)===client)&&(!batch||String(row.record.payload.batchNumber||'').trim()===batch)&&ready(row)&&printedAll(row.record,wanted)).length;
 const visible=rows.filter(row=>inDelivery(row)&&(!client||who(row)===client)&&(!batch||String(row.record.payload.batchNumber||'').trim()===batch)&&(show==='all'||(show==='missing'?!ready(row):show==='unprinted'?ready(row)&&!printedAll(row.record,wanted):show==='printed'?printedAll(row.record,wanted):ready(row)))&&(!from||row.record.payload.hearingDate>=from)&&(!to||row.record.payload.hearingDate<=to)&&normalizeSearch([row.record.payload.code,row.record.payload.company,row.record.payload.defendant,row.record.payload.lawsuitNumber].join(' ')).includes(normalizeSearch(search)))
  .sort((a,b)=>(a.record.payload.hearingDate||'9999').localeCompare(b.record.payload.hearingDate||'9999')||(a.record.payload.code||'').localeCompare(b.record.payload.code||''));
 const chosen=visible.filter(row=>selected.has(row.record.id)&&ready(row));
 // A page of the list at a time, as every list (owner, 25 November 2026: «what did I tell you to stick to "non scroll
 // everything on one page" rule?»: 182 rows ran down the page and hid the question asked under them); back to the first
 // page whenever the choices change. «تحديد كل الجاهز» still takes every page.
 const listKey=[search,from,to,show,client,batch,delivery,kinds].join('|'),[paged,setPaged]=useState({key:'',page:1});
 const pages=Math.max(1,Math.ceil(visible.length/PER_PAGE)),current=paged.key===listKey?Math.min(paged.page,pages):1;
 const shown=visible.slice((current-1)*PER_PAGE,current*PER_PAGE);
 const allChosen=visible.filter(ready).length>0&&visible.filter(ready).every(row=>selected.has(row.record.id));
 const toggle=(id:string)=>setSelected(s=>{const n=new Set(s);if(n.has(id))n.delete(id);else n.add(id);return n});
 const toggleAll=()=>setSelected(allChosen?new Set():new Set(visible.filter(ready).map(row=>row.record.id)));
 // Everything each paper still needs at once, so the file is completed in one visit.
 const reason=(row:Row)=>[...wanted.map(k=>row.missing[k].length?`${KINDS[k].label}: ينقص ${row.missing[k].slice(0,4).join('، ')}${row.missing[k].length>4?` و${row.missing[k].length-4} غيرها`:''}`:'')].filter(Boolean).join(' · ');

 const [marking,setMarking]=useState(false);
 async function mark(printed:boolean){setMarking(true);try{const n=await markPrinted(chosen.flatMap(row=>wanted.map(kind=>({id:row.record.id,kind}))),printed);toast.success(printed?`عُلّمت ${n} ورقة كمطبوعة.`:`أُلغي تعليم ${n} ورقة.`);setSelected(new Set());setVersion(v=>v+1)}catch(e){toast.error((e as Error).message)}finally{setMarking(false)}}
 // Files printed before among those chosen: printed again or left out, asked once for all of them (owner, 25 November
 // 2026: «have you made it so that if a file already has a printed file whether to overwrite or not?»).
 const [again,setAgain]=useState<{count:number;answer:(v:'all'|'skip'|null)=>void}|null>(null),folderPapers=useFolderPapers();
 async function run(list:Row[]=chosen){
  if(!list.length)return;
  const before=list.filter(row=>printedAll(row.record,wanted));
  if(before.length){
   const answer=await new Promise<'all'|'skip'|null>(done=>setAgain({count:before.length,answer:done}));setAgain(null);
   if(answer===null)return;
   if(answer==='skip')list=list.filter(row=>!before.includes(row));
   if(!list.length){toast.message('كل الملفات المحددة طُبعت من قبل، فلم يُنشأ شيء.');return}
  }
  setSkipped([]);
  try{
   const {made,failed}=await makePapers(list.map(row=>row.record),wanted,(done,total)=>setProgress({done,total}));
   setSkipped(failed);
   if(failed.length)toast.error(`تعذر إنشاء ${failed.length} مستند. التفاصيل أسفل القائمة.`);
   if(made.length)setPreview(made);
  }finally{setProgress(null)}
 }
 // The papers of a delivery's files saved in that delivery's folder too, as downloaded or printed from the preview
 // (corrected, under their names there), as from the Files workspace, when this computer reaches the payment orders'
 // folder (here, through its files program, or through the office computer).
 // Which delivery folders the papers go into, said in the preview (owner, 25 November 2026: «how do I know which button
 // to press that will put them in their own folders inside the main folder?»).
 const foldersNote=(made:WordItem[])=>{
  const of=new Map(rows.map(row=>[row.record.id,String(row.record.delivery||'').trim()]));
  const names=[...new Set(made.map(it=>of.get(it.id.split(':')[0])||'').filter(Boolean))];
  if(!names.length)return undefined;
  const where=names.length===1?`مجلد «${names[0]}»`:names.length===2?`مجلدي «${names[0]}» و«${names[1]}»`:`مجلدات تسليمها (${names.length})`;
  return `عند التنزيل أو الطباعة تُحفظ الأوراق أيضاً في ${where}، داخل «حافظة» و«صحيفة دعوى». أو احفظها هناك وحدها بزر «حفظ في مجلد التسليم فقط».`;
 };
 async function saveInFolders(list:Row[],made:WordItem[]){
  const folderOf=new Map(list.map(row=>[row.record.id,String(row.record.delivery||'').trim()]));
  const byFolder=new Map<string,WordItem[]>();
  for(const it of made){const f=folderOf.get(it.id.split(':')[0]);if(f)byFolder.set(f,[...(byFolder.get(f)||[]),it])}
  if(!byFolder.size)return;
  const {reachFiles}=await import('@/lib/file-room');
  const store=await reachFiles((a,d)=>filesRequest(a,d),'orders').catch(()=>null);
  if(!store?.write||!store.writes){toast.message('لم تُحفظ الأوراق في مجلدات التسليم: لا يصل هذا الجهاز إلى مجلد أوامر الأداء الآن.');return}
  for(const [folder,items] of byFolder)await folderPapers.save(store,folder,items);
 }

 // A file that cannot print yet: its payment order's PDF found by its automatic number in «أوامر الأداء» (from this
 // computer, or from the office computer through the server) and read again (owner, 15 November 2026: «quick access to
 // files for easier rescan»). Without a way to the folder, its PDF names are copied for the file window instead.
 const [rescanning,setRescanning]=useState('');
 const autoOf=(row:Row)=>String(row.record.payload.orderAuto||row.record.payload.fileAutoNumber||'').trim();
 async function rescan(list:Row[]){
  const autos=[...new Set(list.map(autoOf).filter(a=>/^\d{9}$/.test(a)))];
  if(!autos.length){toast.error('لا رقم آلي لهذه الملفات يُبحث به عن ملف أمر الأداء.');return}
  setRescanning('جارٍ البحث عن ملفات أوامر الأداء…');
  try{
   const {reachFiles,findOrderPdfs,readFile}=await import('@/lib/file-room');
   const store=await reachFiles((a,d)=>filesRequest(a,d),'orders');
   if(!store){await copyText(autos.map(a=>`"${a}.pdf"`).join(' '));toast.message('لا يصل هذا الجهاز إلى مجلد أوامر الأداء الآن، فنُسخت أسماء ملفاتها: الصقها في نافذة «من أوامر أداء (PDF)» في صفحة ملفات التحصيل.',{duration:9000});return}
   const found=await findOrderPdfs(store,autos),pdfs:File[]=[];let n=0;
   for(const f of found.values()){setRescanning(`جارٍ جلب ${++n} من ${found.size}…`);pdfs.push(new File([await readFile(store,f)],f.name,{type:'application/pdf',lastModified:f.modified}))}
   const lost=autos.filter(a=>!found.has(a));
   if(pdfs.length){const {orderReading}=await import('@/lib/order-reading');orderReading.start(pdfs,quickPlan(records||[]));toast.success(`بدأت إعادة قراءة ${orders(pdfs.length)}. راجعها واحفظها من شريط القراءة.`)}
   if(lost.length)toast.error(`لم يوجد في مجلد أوامر الأداء ملف لـ: ${lost.join('، ')}`,{duration:9000});
  }catch(e){toast.error((e as Error).message)}finally{setRescanning('')}
 }
 const lacking=visible.filter(row=>!ready(row)&&/^\d{9}$/.test(autoOf(row)));

 return <section className="panel batch-print"><div className="department-toolbar"><h2><FileStack size={20}/> طباعة الحافظة والدعوى</h2>{canImport&&records&&<CollectionImport files={records} clients={clients} label="إنشاء ملفات من Excel" onImported={ids=>{setSelected(new Set(ids));setVersion(v=>v+1);onImported?.()}} onDone={()=>setVersion(v=>v+1)}/>}</div>
  <p className="subtitle">اختر الملفات الجاهزة ونوع المستند (أو أنشئ الملفات من كشف Excel)، فيظهر كل مستند كما سيُطبع لتعدله في الصفحة، ثم يُنزَّل كل مستند في ملف Word باسم المدعى عليه.</p>
  <div className="batch-kinds" role="group" aria-label="نوع المستند">{([['bundle','حافظة مستندات'],['claim','صحيفة الدعوى'],['both','الاثنان معاً']] as const).map(([k,label])=><button key={k} className={'btn '+(kinds===k?'primary':'')} aria-pressed={kinds===k} onClick={()=>setKinds(k)}>{label}</button>)}</div>
  <Deliveries active={rows.map(r=>r.record)} chosen={delivery} onChoose={v=>{setDelivery(v);setSelected(new Set())}} printed={r=>printedAll(r,wanted)}/>
  <div className="department-filters"><Field label="بحث في ملفات الطباعة" value={search} onChange={setSearch}/><DateField label="جلسة من" value={from} onChange={setFrom}/><DateField label="جلسة إلى" value={to} onChange={setTo}/><OfficeSelect label="عرض" value={show} onChange={v=>{setShow(v as typeof show);setSelected(new Set())}} options={[['unprinted','جاهزة ولم تُطبع بعد'],['printed','طُبعت'],['ready','كل الجاهزة للطباعة'],['missing','غير الجاهزة (ينقصها)'],['all','كل الملفات النشطة']]}/>
   <OfficeSelect label="الموكل" value={client} onChange={v=>{setClient(v);setBatch('');setSelected(new Set())}} options={[['','كل الموكلين'],...clientsHere.map(([k,n])=>[k,`${k} (${n})`] as [string,string])]}/>
   {batchesHere.length>0&&<OfficeSelect label="الباتش" value={batch} onChange={v=>{setBatch(v);setSelected(new Set())}} options={[['','كل الباتشات'],...batchesHere.map(([k,n])=>[k,`${k} (${n})`] as [string,string])]}/>}</div>
  <StatusMessage loading={!records&&!error} error={error}/>
  {records&&<>
   <div className="batch-bar"><button className="btn" onClick={toggleAll} disabled={!visible.some(ready)}>{allChosen?<CheckSquare size={16}/>:<Square size={16}/>} {allChosen?'إلغاء تحديد الكل':'تحديد كل الجاهز'}</button>{/* What the list counts, said (owner, 25 November 2026: «why are numbers not matching? 182 and 183??»: the tile
       counted the ready files printed before too, the list only those not printed yet). */}
      <span className="subtitle">محدد {chosen.length} من {visible.filter(ready).length} {show==='unprinted'?'جاهز لم يُطبع بعد':show==='printed'?'طُبع من قبل':'جاهز'}{show==='unprinted'&&shownPrinted>0?` · و${readyPrinted(shownPrinted)} من قبل لا ${shownPrinted===1?'يظهر':shownPrinted===2?'يظهران':'تظهر'} هنا (اختر «طُبعت» أو «كل الملفات النشطة»)`:''}</span>
    {canExport?<button className="btn primary" disabled={!chosen.length||!!progress} onClick={()=>void run()}><Printer size={16}/> {progress?`جارٍ الإنشاء ${progress.done} من ${progress.total}…`:`معاينة وطباعة (${chosen.length})`}</button>:<span className="notice">يحتاج الإنشاء إلى صلاحية التصدير.</span>}
    {/* Files printed before marks were kept, or printed elsewhere, marked by hand; a mark set by mistake taken back. */}
    {canExport&&chosen.length>0&&(show==='printed'
     ?<button type="button" className="btn" disabled={!!marking} onClick={()=>void mark(false)}>{marking?<LoaderCircle className="spin" size={15}/>:null} إلغاء تعليم الطباعة ({chosen.length})</button>
     :<button type="button" className="btn" disabled={!!marking} onClick={()=>void mark(true)} title="لملفات طُبعت من قبل أو خارج هذه الصفحة">{marking?<LoaderCircle className="spin" size={15}/>:<CheckSquare size={15}/>} تعليمها كمطبوعة ({chosen.length})</button>)}</div>
   {canImport&&(lacking.length>0||!!rescanning)&&<div className="batch-bar batch-rescan">{rescanning?<span className="tag" role="status"><LoaderCircle className="spin" size={13}/> {rescanning}</span>
    :<button className="btn" onClick={()=>void rescan(lacking)} title="يبحث عن ملف PDF لكل ملف ناقص في مجلد أوامر الأداء ويقرؤه من جديد"><RefreshCw size={15}/> إعادة قراءة الناقصة ({lacking.length})</button>}</div>}
   {/* Right under the button, where the click was (owner, 25 November 2026: «does this button work?»: the question sat under the list, out of sight). */}
   {again&&<div className="notice folder-papers-clash" role="alertdialog" aria-label="ملفات طُبعت من قبل" ref={el=>el?.scrollIntoView({block:'nearest',behavior:'smooth'})}><span>{again.count===1?'ملف واحد من المحددة طُبع من قبل.':`${again.count} من الملفات المحددة طُبعت من قبل.`}</span>
    <button type="button" className="btn primary" onClick={()=>again.answer('all')}>إعادة طباعتها</button><button type="button" className="btn" onClick={()=>again.answer('skip')}>تخطيها</button><button type="button" className="btn" onClick={()=>again.answer(null)}>إلغاء</button></div>}
   {!preview&&folderPapers.ui}
   {progress&&<div className="batch-progress" aria-hidden><i style={{width:`${Math.round(progress.done/Math.max(1,progress.total)*100)}%`}}/></div>}
   <BatchPulse rows={rows.filter(row=>inDelivery(row)&&(!client||who(row)===client)&&(!batch||String(row.record.payload.batchNumber||'').trim()===batch))} done={row=>ready(row)&&printedAll(row.record,wanted)}/>
   <div className="table-wrap"><table className="office-table batch-table"><thead><tr><th aria-label="تحديد"/><th>الملف</th><th>الأطراف</th><th>المبلغ</th><th>الجلسة</th><th>الأوراق</th><th>الحالة</th></tr></thead>
    <tbody>{shown.map(row=>{const ok=ready(row),p=row.record.payload,paper=(k:Kind)=><span className={'batch-paper '+(row.missing[k].length?'no':'ok')} title={row.missing[k].length?'ينقص: '+row.missing[k].join('، '):'جاهزة للطباعة'}>{row.missing[k].length?'✗':'✓'} {k==='bundle'?'حافظة':'صحيفة'}{row.record.printed?.[k]?<em className="batch-printed" title={'طُبعت '+new Date(row.record.printed[k]!.at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+(row.record.printed[k]!.by?' · '+row.record.printed[k]!.by:'')}><Printer size={11} aria-label="طُبعت"/></em>:null}</span>;
     return <tr key={row.record.id} className={'batch-row '+(ok?'edge-green':'edge-amber ledger-void')}><td><input type="checkbox" aria-label={'تحديد '+(p.code||p.defendant)} disabled={!ok} checked={ok&&selected.has(row.record.id)} onChange={()=>toggle(row.record.id)}/></td>
      <td><b>{p.code||<span dir="ltr" title="الرقم الآلي لأمر الأداء">{p.orderAuto||p.fileAutoNumber||'—'}</span>}</b>{p.orderNumber?<small>أمر {p.orderNumber}</small>:<small className="batch-other">بلا رقم أمر أداء</small>}</td>
      <td title={`${tidyName(p.company)} ضد ${tidyName(p.defendant)}`}><b>{tidyName(p.company)}</b> <small>ضد {tidyName(p.defendant)||'—'}</small></td>
      <td className="mono">{p.amount?`${p.amount} د.ك`:<span className="muted">—</span>}</td>
      <td>{p.hearingDate?formatDate(p.hearingDate):<span className="muted">بلا موعد</span>}{(p.hearingCourt||p.hearingCircuit)&&<small>{[p.hearingCourt,p.hearingCircuit].filter(Boolean).join(' · ')}</small>}</td>
      <td className="batch-papers">{paper('bundle')}{paper('claim')}</td>
      <td className="batch-state">{(()=>{
       // «جاهز» only when both papers can be printed (owner, 14 November 2026: «جاهز» beside a claim marked ✗ read as a
       // finished file); ready for the chosen paper only says which, and what the other one still lacks.
       const lacks=(k:Kind)=>row.missing[k].length?`${KINDS[k].label}: ينقص ${row.missing[k].join('، ')}`:'';
       // Printed, said in this column (the papers only carry a printer mark: «spacing?», owner, 25 November 2026).
       if(!row.missing.bundle.length&&!row.missing.claim.length)return <span className={'tag '+(printedAll(row.record,wanted)?'':'green')}>{printedAll(row.record,wanted)?'طُبعت':'جاهز'}</span>;
       const again=canImport&&/^\d{9}$/.test(autoOf(row))&&<button type="button" className="text-link batch-again" disabled={!!rescanning} onClick={()=>void rescan([row])}><RefreshCw size={12} aria-hidden/> إعادة القراءة</button>;
       if(!ok)return <><span className="line-story" title={reason(row)}>{reason(row)}</span>{again}</>;
       const other=(['bundle','claim'] as Kind[]).filter(k=>!wanted.includes(k)).map(lacks).filter(Boolean).join(' · ');
       return <><span className="tag green">{wanted.length===1&&wanted[0]==='bundle'?'جاهز للحافظة':'جاهز للصحيفة'}</span>{other&&<span className="line-story batch-other" title={other}>{other}</span>}</>;
      })()}</td></tr>})}</tbody></table></div>
   {pages>1&&<PageNavigation page={current} pages={pages} total={visible.length} onChange={page=>setPaged({key:listKey,page})}/>}
   {!visible.length&&<Empty title="لا توجد ملفات" text={show==='unprinted'?'كل الملفات الجاهزة بهذه التصفية طُبعت. اختر «طُبعت» لرؤيتها.':show==='printed'?'لم يُطبع شيء بهذه التصفية بعد.':show==='ready'?'لا توجد ملفات جاهزة بهذه التصفية. الملف الجاهز حقوله المطلوبة مكتملة.':show==='missing'?'كل الملفات بهذه التصفية جاهزة للطباعة.':'لا توجد ملفات تحصيل نشطة.'}/>}
   {skipped.length>0&&<div className="notice" role="alert"><b>لم تُنشأ هذه المستندات:</b><ul>{skipped.map(s=><li key={s.name}>{s.name}: {s.reason}</li>)}</ul></div>}
  </>}
 {preview&&<WordPreview items={preview} onClose={()=>setPreview(null)} onPrinted={list=>void markPrinted(list).then(()=>setVersion(v=>v+1)).catch(()=>{})} onFinal={list=>void saveInFolders(rows,list)} extra={folderPapers.ui} folders={foldersNote(preview)}/>}</section>;
}

/** The print page's summary tiles: how many files each paper can print now, what is missing most, and when their hearings are. */
function BatchPulse({rows,done}:{rows:Row[];done:(row:Row)=>boolean}){
 const today=todayISO(),week=addDays(today,7);
 const both=rows.filter(r=>!r.missing.bundle.length&&!r.missing.claim.length).length,bundle=rows.filter(r=>!r.missing.bundle.length&&r.missing.claim.length).length,claim=rows.filter(r=>r.missing.bundle.length&&!r.missing.claim.length).length;
 const counts=new Map<string,number>();for(const r of rows)for(const f of new Set([...r.missing.bundle,...r.missing.claim]))counts.set(f,(counts.get(f)||0)+1);
 const top=[...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,4),tones=['red','amber','blue','grey'] as const;
 const h=(r:Row)=>r.record.payload.hearingDate||'';
 return <PulseStrip label="ملخص الطباعة">
  <PulseTile title="الجاهزة للطباعة" value={both+bundle+claim} sub={'من '+rows.length+' ملف'+(rows.some(done)?` · منها ${rows.filter(done).length} طُبعت من قبل`:'')} parts={[{label:'الحافظة والصحيفة',value:both,tone:'green'},{label:'الحافظة فقط',value:bundle,tone:'blue'},{label:'الصحيفة فقط',value:claim,tone:'brand'},{label:'غير جاهزة',value:rows.length-both-bundle-claim,tone:'amber'}]}/>
  {/* Printed and not yet (owner, 23 November 2026), for both papers. */}
  <PulseTile title="الطباعة" sub="الحافظة والصحيفة معاً" parts={[{label:'طُبعت',value:rows.filter(r=>r.record.printed?.bundle&&r.record.printed?.claim).length,tone:'green'},{label:'طُبع بعضها',value:rows.filter(r=>!!r.record.printed?.bundle!==!!r.record.printed?.claim).length,tone:'amber'},{label:'لم تُطبع',value:rows.filter(r=>!r.record.printed?.bundle&&!r.record.printed?.claim).length,tone:'grey'}]}/>
  <PulseTile title="أكثر ما ينقص" sub="عدد الملفات" parts={top.length?top.map(([f,n],i)=>({label:f,value:n,tone:tones[i]})):[{label:'لا شيء ينقص',value:rows.length,tone:'green'}]}/>
  <PulseTile title="الجلسات" parts={[{label:'هذا الأسبوع',value:rows.filter(r=>h(r)>=today&&h(r)<=week).length,tone:'red'},{label:'لاحقاً',value:rows.filter(r=>h(r)>week).length,tone:'brand'},{label:'فائتة',value:rows.filter(r=>h(r)&&h(r)<today).length,tone:'grey'},{label:'بلا موعد',value:rows.filter(r=>!h(r)).length,tone:'amber'}]}/>
 </PulseStrip>;
}
