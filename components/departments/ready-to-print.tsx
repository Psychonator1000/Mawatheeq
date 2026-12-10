'use client';
// «جاهزة للطباعة» in the secretaries' workspace (owner, 10 December 2026: «in secretairia we will remove this button and
// only add "ready to print" with a notification and numbers»): every paper of «تحضير الملفات» that reached the
// secretaries — a note once sent, a bundle, memo or statement once approved and reviewed — waits here to be printed.
// The tab carries how many wait, a notice tells when new ones arrive, and printing one marks it printed.
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {Eye,LoaderCircle,Printer} from 'lucide-react';
import {toast} from 'sonner';
import {paperRequest} from '@/lib/local-auth';
import {pollEvery} from '@/lib/live';
import {KIND_LABEL,paperDate,type Paper,type PaperInbox} from '@/lib/papers';
import {paperWord} from '../case-papers';
import type {WordItem} from './word-preview';
const WordPreview=lazy(()=>import('./word-preview'));
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

/** The papers waiting to be printed, checked every minute (and on returning to the window); a notice when more arrive. */
export function useReadyPapers(on:boolean){
 const [ready,setReady]=useState<Paper[]|null>(null),last=useRef(-1);
 const refresh=useCallback(async()=>{
  try{const b=await paperRequest<PaperInbox>('inbox');const n=b.ready.length;
   if(last.current>=0&&n>last.current)toast.message(n-last.current===1?'ورقة جديدة جاهزة للطباعة':`${n-last.current} أوراق جديدة جاهزة للطباعة`,{id:'ready-'+b.stamp,description:'افتح «جاهزة للطباعة» لطباعتها.'});
   last.current=n;setReady(prev=>prev&&JSON.stringify(prev)===JSON.stringify(b.ready)?prev:b.ready)}
  catch{setReady(r=>r||[])}
 },[]);
 useEffect(()=>{if(!on)return;let timer=0;const tick=()=>{void refresh();timer=window.setTimeout(tick,document.hidden?180000:pollEvery(60000,300000))};tick();
  const wake=()=>{clearTimeout(timer);tick()};addEventListener('focus',wake);return()=>{clearTimeout(timer);removeEventListener('focus',wake)}},[refresh,on]);
 return {ready,refresh};
}

export default function ReadyToPrint({ready,refresh}:{ready:Paper[]|null;refresh:()=>Promise<void>}){
 const [busy,setBusy]=useState(''),[preview,setPreview]=useState<{item:WordItem;paper:Paper}|null>(null);
 async function show(p:Paper){
  setBusy(p.id);
  try{const full=await paperRequest<Paper>('get',{id:p.id});setPreview({item:await paperWord(full),paper:full})}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function printed(p:Paper){
  try{await paperRequest('printed',{id:p.id});toast.success('سُجلت طباعة '+KIND_LABEL[p.kind]);await refresh()}catch(e){toast.error((e as Error).message)}
 }
 return <section className="panel ready-print"><div className="department-toolbar"><h2><Printer size={20}/> جاهزة للطباعة{ready?.length?` (${ready.length})`:''}</h2></div>
  <p className="subtitle">أوراق «تحضير الملفات» التي وصلت إليك: النوتة حين يرسلها كاتبها، وبقية الأوراق بعد اعتمادها ومراجعتها. اطبع الورقة فتُسجل طباعتها وتخرج من القائمة.</p>
  {ready===null?<p role="status">جارٍ التحميل…</p>:!ready.length?<p className="day-empty">لا أوراق جاهزة للطباعة الآن.</p>:
  <table className="office-table ready-print-table"><thead><tr><th>الورقة</th><th>القضية</th><th>الجلسة</th><th>كتبها</th><th>وصلت</th><th aria-label="إجراءات"/></tr></thead><tbody>
   {ready.map(p=><tr key={p.id}><td><b>{KIND_LABEL[p.kind]}</b>{p.title&&p.kind!=='note'?<small> · {p.title}</small>:null}</td><td>{p.caseLabel||'—'}</td><td>{p.sittingDate?paperDate(p.sittingDate):'—'}</td>
    <td>{p.createdBy.name}</td><td>{when(p.updatedAt)}</td>
    <td className="ready-print-acts"><button type="button" className="btn primary" disabled={busy===p.id} onClick={()=>void show(p)}>{busy===p.id?<LoaderCircle className="spin" size={14}/>:<Eye size={14}/>} معاينة وطباعة</button>
     <button type="button" className="btn" onClick={()=>void printed(p)} title="طُبعت خارج البرنامج"><Printer size={14}/> تمت الطباعة</button></td></tr>)}
  </tbody></table>}
  {preview&&<Suspense fallback={null}><WordPreview items={[preview.item]} onClose={()=>setPreview(null)} onPrinted={()=>{if(preview.paper.status==='ready')void printed(preview.paper)}}/></Suspense>}
 </section>;
}
