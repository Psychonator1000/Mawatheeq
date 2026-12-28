'use client';
// «جاهزة للطباعة» in the secretaries' workspace (owner, 10 December 2026: «in secretairia we will remove this button and
// only add "ready to print" with a notification and numbers»): every paper of «تحضير الملفات» that reached the
// secretaries — a note once sent, a bundle, memo or statement once approved and reviewed — waits here to be printed.
// The tab carries how many wait, a notice tells when new ones arrive, and printing one marks it printed.
// Grouped by kind of paper, with what was printed in the last 30 days and when (owner, 10 December 2026: «make the
// ready for printing sectioned to each type. also make it show what type of file printed and when»).
import {glide} from '@/lib/glide';
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {Eye,LoaderCircle,Printer,Search} from 'lucide-react';
import {toast} from 'sonner';
import {paperRequest} from '@/lib/local-auth';
import {pollEvery} from '@/lib/live';
import {KIND_LABEL,PAPER_KINDS,paperDate,type Paper,type PaperInbox,type PaperKind} from '@/lib/papers';
import {paperWord} from '../case-papers';
import type {WordItem} from './word-preview';
const WordPreview=lazy(()=>import('./word-preview'));
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

/** The papers waiting to be printed, checked every minute (and on returning to the window); a notice when more arrive. */
export function useReadyPapers(on:boolean){
 const [ready,setReady]=useState<Paper[]|null>(null),[printed,setPrinted]=useState<Paper[]>([]),last=useRef(-1);
 const refresh=useCallback(async()=>{
  try{const b=await paperRequest<PaperInbox>('inbox');const n=b.ready.length;
   if(last.current>=0&&n>last.current)toast.message(n-last.current===1?'ورقة جديدة جاهزة للطباعة':`${n-last.current} أوراق جديدة جاهزة للطباعة`,{id:'ready-'+b.stamp,description:'افتح «جاهزة للطباعة» لطباعتها.'});
   last.current=n;setReady(prev=>prev&&JSON.stringify(prev)===JSON.stringify(b.ready)?prev:b.ready);
   const done=b.printed||[];setPrinted(prev=>JSON.stringify(prev)===JSON.stringify(done)?prev:done)}
  catch{setReady(r=>r||[])}
 },[]);
 useEffect(()=>{if(!on)return;let timer=0;const tick=()=>{void refresh();timer=window.setTimeout(tick,document.hidden?180000:pollEvery(60000,300000))};tick();
  const wake=()=>{clearTimeout(timer);tick()};addEventListener('focus',wake);return()=>{clearTimeout(timer);removeEventListener('focus',wake)}},[refresh,on]);
 return {ready,printed,refresh};
}

export default function ReadyToPrint({ready,printed,refresh}:{ready:Paper[]|null;printed:Paper[];refresh:()=>Promise<void>}){
 const [busy,setBusy]=useState(''),[preview,setPreview]=useState<{items:WordItem[];papers:Paper[]}|null>(null),[sel,setSel]=useState<Set<string>>(new Set()),[loading,setLoading]=useState<{done:number;of:number}|null>(null),[q,setQ]=useState(''),[qKind,setQKind]=useState<PaperKind|''>(''),[hits,setHits]=useState<{key:string;list:Paper[]}|null>(null),[tab,setTab]=useState<'ready'|'printed'>('ready'),[pick,setPick]=useState<PaperKind|null>(null);
 // Was it printed, and when? (owner, 10 December 2026: «add a search to make sure whether something was printed and
 // when»): two letters or more look through every print ever made, by the case or the paper's title.
 const term=q.trim(),key=term+'|'+qKind,found=term.length<2?null:hits?.key===key?hits.list:null;
 useEffect(()=>{if(term.length<2)return;let on=true;
  const t=window.setTimeout(()=>{paperRequest<Paper[]>('printed_search',{q:term,kind:qKind}).then(r=>{if(on)setHits({key,list:r})},e=>{if(on){setHits({key,list:[]});toast.error((e as Error).message)}})},300);
  return()=>{on=false;clearTimeout(t)}},[term,qKind,key]);
 async function show(p:Paper){
  setBusy(p.id);
  try{const full=await paperRequest<Paper>('get',{id:p.id});setPreview({items:[await paperWord(full)],papers:[full]})}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function markPrinted(p:Paper){
  try{await paperRequest('printed',{id:p.id});toast.success('سُجلت طباعة '+KIND_LABEL[p.kind]);await refresh()}catch(e){toast.error((e as Error).message)}
 }
 // A batch (owner, 10 December 2026: «make selection. could be a huge batch»): the papers chosen are read a few at a
 // time with the count shown, opened together in one preview to print at once, or marked printed together.
 async function inBatches<T>(ids:string[],work:(id:string)=>Promise<T>){
  const out:T[]=new Array(ids.length);let next=0,done=0;setLoading({done:0,of:ids.length});
  try{await Promise.all(Array.from({length:Math.min(6,ids.length)},async()=>{while(next<ids.length){const i=next++;out[i]=await work(ids[i]);setLoading({done:++done,of:ids.length})}}));return out}
  finally{setLoading(null)}
 }
 async function showMany(){
  try{const papers=await inBatches([...sel],id=>paperRequest<Paper>('get',{id}));setPreview({items:await Promise.all(papers.map(paperWord)),papers})}
  catch(e){toast.error((e as Error).message)}
 }
 async function markMany(papers:Paper[]){
  try{await inBatches(papers.map(p=>p.id),id=>paperRequest('printed',{id}));toast.success(papers.length===1?'سُجلت طباعة '+KIND_LABEL[papers[0].kind]:`سُجلت طباعة ${papers.length} ورقة`);setSel(new Set());await refresh()}
  catch(e){toast.error((e as Error).message);await refresh()}
 }
 // One button a kind, side by side (owner, 10 December 2026: «I'd rather a button for each type instead of underneath
 // each other»): the kind chosen stays while it has papers, else the first that has.
 const kinds=PAPER_KINDS.filter(k=>ready?.some(p=>p.kind===k)),k=pick&&kinds.includes(pick)?pick:kinds[0],list=(ready||[]).filter(p=>p.kind===k);
 const chosen=list.filter(p=>sel.has(p.id)),all=list.length>0&&chosen.length===list.length;
 const toggle=(id:string,on:boolean)=>setSel(v=>{const n=new Set(v);if(on)n.add(id);else n.delete(id);return n});
 const paperName=(p:Paper)=><><b>{KIND_LABEL[p.kind]}</b>{p.title&&p.kind!=='note'?<small> · {p.title}</small>:null}</>;
 return <section className="panel ready-print"><div className="department-toolbar"><h2><Printer size={20}/> جاهزة للطباعة{ready?.length?` (${ready.length})`:''}</h2>
  <div className="seg" role="tablist" aria-label="عرض الأوراق">{([['ready','بانتظار الطباعة'+(ready?.length?` (${ready.length})`:'')],['printed','ما طُبع'+(printed.length?` (${printed.length})`:'')]] as const).map(([k,l])=>
   <button key={k} type="button" role="tab" aria-selected={tab===k} className={'seg-opt'+(tab===k?' on show':'')} onClick={()=>glide(()=>setTab(k))}>{l}</button>)}</div></div>
  {tab==='ready'?<>
  <p className="subtitle">أوراق «تحضير الملفات» التي وصلت إليك، اختر نوعها من الأزرار: النوتة حين يرسلها كاتبها، وبقية الأوراق بعد اعتمادها ومراجعتها. اطبع الورقة فتُسجل طباعتها وتنتقل إلى «ما طُبع».</p>
  {ready===null?<p role="status">جارٍ التحميل…</p>:!ready.length?<p className="day-empty">لا أوراق جاهزة للطباعة الآن.</p>:
  <><div className="ready-print-kinds" role="tablist" aria-label="نوع الورقة">{kinds.map(x=><button key={x} type="button" role="tab" aria-selected={x===k} className={'btn'+(x===k?' primary':'')} onClick={()=>{setPick(x);setSel(new Set())}}>{KIND_LABEL[x]} <span className="nav-count">{ready.filter(p=>p.kind===x).length}</span></button>)}</div>
  <div className="ready-print-batch">{chosen.length?<><b>{chosen.length} محددة</b>
   <button type="button" className="btn primary" disabled={!!loading} onClick={()=>void showMany()}>{loading?<LoaderCircle className="spin" size={14}/>:<Eye size={14}/>} معاينة وطباعة المحدد ({chosen.length})</button>
   <button type="button" className="btn" disabled={!!loading} onClick={()=>{if(chosen.length<5||window.confirm(`تسجيل طباعة ${chosen.length} ورقة دون معاينتها؟`))void markMany(chosen)}} title="طُبعت خارج البرنامج"><Printer size={14}/> تمت طباعة المحدد</button>
   <button type="button" className="btn" disabled={!!loading} onClick={()=>setSel(new Set())}>إلغاء التحديد</button>
   {loading&&<small role="status">جارٍ التجهيز {loading.done} من {loading.of}…</small>}</>
   :<small className="muted">حدد أوراقاً لطباعتها معاً، أو «تحديد الكل».</small>}</div>
  <table className="office-table ready-print-table"><thead><tr><th className="ready-print-check"><input type="checkbox" aria-label="تحديد الكل" title="تحديد الكل" checked={all} ref={el=>{if(el)el.indeterminate=chosen.length>0&&!all}} onChange={e=>setSel(e.target.checked?new Set(list.map(p=>p.id)):new Set())}/></th>{k!=='note'&&<th>الورقة</th>}<th>القضية</th><th>الجلسة</th><th>كتبها</th><th>وصلت</th><th aria-label="إجراءات"/></tr></thead><tbody>
   {list.map(p=><tr key={p.id} className={sel.has(p.id)?'on':undefined}><td className="ready-print-check"><input type="checkbox" aria-label={'تحديد '+(p.caseLabel||KIND_LABEL[p.kind])} checked={sel.has(p.id)} onChange={e=>toggle(p.id,e.target.checked)}/></td>{k!=='note'&&<td>{p.title||'—'}</td>}<td>{p.caseLabel||'—'}</td><td>{p.sittingDate?paperDate(p.sittingDate):'—'}</td>
    <td>{p.createdBy.name}</td><td>{when(p.updatedAt)}</td>
    <td className="ready-print-acts"><button type="button" className="btn primary" disabled={busy===p.id} onClick={()=>void show(p)}>{busy===p.id?<LoaderCircle className="spin" size={14}/>:<Eye size={14}/>} معاينة وطباعة</button>
     <button type="button" className="btn" onClick={()=>void markPrinted(p)} title="طُبعت خارج البرنامج"><Printer size={14}/> تمت الطباعة</button></td></tr>)}
  </tbody></table></>}</>
  :<><p className="subtitle">كل ما طُبع في آخر 30 يوماً، الأحدث أولاً: نوع الورقة، ومتى طُبعت، ومن طبعها. الورقة التي طُبعت مرتين تظهر مرتين. وللتأكد من ورقة أقدم ابحث عنها: يشمل البحث كل ما طُبع.</p>
  <div className="ready-print-search"><div className="searchbox"><Search size={15} aria-hidden/><input type="search" aria-label="بحث فيما طُبع" placeholder="ابحث بالكود أو الرقم الآلي أو اسم الموكل أو الخصم…" value={q} onChange={e=>setQ(e.target.value)}/></div>
   <select aria-label="نوع الورقة" value={qKind} onChange={e=>setQKind(e.target.value as PaperKind|'')}><option value="">كل الأنواع</option>{PAPER_KINDS.map(x=><option key={x} value={x}>{KIND_LABEL[x]}</option>)}</select>
   {term.length>=2&&!found&&<small role="status"><LoaderCircle className="spin" size={13}/> جارٍ البحث…</small>}{found&&<small role="status">{found.length?`طُبعت ${found.length} مرة`+(found.length>=200?' أو أكثر (أول 200)':''):'لم يُطبع شيء بهذا البحث'}</small>}</div>
  {(()=>{const shown=found||printed;return !shown.length?<p className="day-empty">{found?'لم تُطبع أي ورقة تطابق البحث.':'لم يُطبع شيء في آخر 30 يوماً.'}</p>:
  <table className="office-table ready-print-table"><thead><tr><th>الورقة</th><th>القضية</th><th>الجلسة</th><th>طُبعت</th><th>طبعها</th><th>كتبها</th><th aria-label="إجراءات"/></tr></thead><tbody>
   {shown.map((p,i)=><tr key={p.id+'-'+i}><td>{paperName(p)}</td><td>{p.caseLabel||'—'}</td><td>{p.sittingDate?paperDate(p.sittingDate):'—'}</td>
    <td>{p.printedAt?when(p.printedAt):'—'}</td><td>{p.printedBy||'—'}</td><td>{p.createdBy.name}</td>
    <td className="ready-print-acts"><button type="button" className="btn" disabled={busy===p.id} onClick={()=>void show(p)} title="معاينة الورقة كما هي الآن، وطباعتها مرة أخرى">{busy===p.id?<LoaderCircle className="spin" size={14}/>:<Eye size={14}/>} معاينة</button></td></tr>)}
  </tbody></table>})()}</>}
  {preview&&<Suspense fallback={null}><WordPreview items={preview.items} onClose={()=>setPreview(null)} onPrinted={list=>{const ids=new Set(list.map(x=>x.id));
   const done=preview.papers.filter((p,i)=>ids.has(preview.items[i].id)&&(p.status==='ready'||p.status==='printed'));if(done.length)void markMany(done)}}/></Suspense>}
 </section>;
}
