'use client';
// «تحضير الملفات» beside the chat (owner, 9 December 2026): what waits for this person — papers to approve or review,
// papers sent back to their writer, papers ready to print for the secretaries («the secretaire should see a
// notification somewhere that there are files ready to print») — and work handed over by an advisor going on leave,
// which the receiving advisor confirms here. The owner and the papers' managers set who approves and reviews.
import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FileCheck2,Eye,Printer,UserRoundCog,Handshake,Check,X,LoaderCircle} from 'lucide-react';
import {toast} from 'sonner';
import {paperRequest} from '@/lib/local-auth';
import {pollEvery} from '@/lib/live';
import {requestOpen} from '@/lib/open-record';
import {KIND_LABEL,paperDate,type Handover,type Paper,type PaperInbox,type Person} from '@/lib/papers';
import {usePrepSlot} from './chat-slot';
import {Popover,PopoverContent,PopoverTrigger} from './ui/popover';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from './ui/dialog';
import {DateField} from './shared';
import {paperWord} from './case-papers';
import type {WordItem} from './departments/word-preview';

const WordPreview=lazy(()=>import('./departments/word-preview'));
const FAST=60000,HIDDEN=180000;
const missing=(e:unknown)=>/غير متاحة|Could not find the function|PGRST202/.test(String((e as Error)?.message||e));
const count=(b:PaperInbox)=>b.approve.length+b.review.length+b.returned.length+b.ready.length+b.handovers.length;

export default function PapersInbox({userId}:{userId:string}){
 const slot=usePrepSlot();
 const [box,setBox]=useState<PaperInbox|null>(null),[available,setAvailable]=useState(true),[open,setOpen]=useState(false);
 const [preview,setPreview]=useState<{item:WordItem;paper:Paper}|null>(null),[busy,setBusy]=useState(''),[dialog,setDialog]=useState<'handover'|'settings'|null>(null);
 const last=useRef(-1);
 const refresh=useCallback(async()=>{
  try{const b=await paperRequest<PaperInbox>('inbox');const n=count(b);
   if(last.current>=0&&n>last.current)toast.message('أوراق جديدة تنتظرك',{id:'papers-'+b.stamp,description:'اضغط زر «تحضير الملفات» في الأعلى.'});
   last.current=n;setBox(prev=>prev&&JSON.stringify(prev)===JSON.stringify(b)?prev:b)}
  catch(e){if(missing(e))setAvailable(false)}
 },[]);
 useEffect(()=>{let timer=0;const tick=()=>{void refresh();timer=window.setTimeout(tick,document.hidden?HIDDEN:pollEvery(FAST,300000))};tick();
  const wake=()=>{clearTimeout(timer);tick()};addEventListener('focus',wake);return()=>{clearTimeout(timer);removeEventListener('focus',wake)}},[refresh,userId]);
 if(!available||!box||!slot)return null;
 const n=count(box);
 const go=(p:Paper)=>{setOpen(false);requestOpen({type:'case',id:p.caseId,tab:'paper-'+p.kind,paperId:p.id})};
 async function show(p:Paper){
  setBusy(p.id);
  try{const full=await paperRequest<Paper>('get',{id:p.id});setPreview({item:await paperWord(full),paper:full});setOpen(false)}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function printed(p:Paper){
  try{await paperRequest('printed',{id:p.id});toast.success('سُجلت طباعة '+KIND_LABEL[p.kind]);void refresh()}catch(e){toast.error((e as Error).message)}
 }
 async function answer(id:number,accept:boolean){
  try{await paperRequest('handover_answer',{id,accept});toast.success(accept?'استلمت العمل. تظهر لك قضاياه الآن؛ أعد فتح الصفحة لتراها في القوائم.':'اعتذرت عن الاستلام');void refresh()}catch(e){toast.error((e as Error).message)}
 }
 const line=(p:Paper,extra?:React.ReactNode)=><li key={p.id}><div className="ticket-line prep-line">
  <button type="button" className="ticket-line-main" onClick={()=>go(p)} title="فتح الورقة في ملف القضية"><b>{p.title||KIND_LABEL[p.kind]}</b><small>{p.caseLabel||'قضية'}{p.sittingDate?' · جلسة '+paperDate(p.sittingDate):''} · {p.createdBy.name}</small>
   {p.lastNote?.action==='return'&&p.status==='draft'&&<small className="prep-note">«{p.lastNote.note}» — {p.lastNote.by}</small>}</button>{extra}</div></li>;
 const group=(title:string,list:Paper[],extra?:(p:Paper)=>React.ReactNode)=>list.length?<section className="ticket-mine" aria-label={title}><h3>{title} ({list.length})</h3><ul>{list.map(p=>line(p,extra?.(p)))}</ul></section>:null;
 return <>{createPortal(<Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>
  <button type="button" className={'icon-btn notice-trigger prep-trigger'+(open?' open':'')} aria-label={n?`تحضير الملفات: ${n} بانتظارك`:'تحضير الملفات'} title="تحضير الملفات"><FileCheck2/>{n>0&&<span key={'p-'+n} className="notice-count urgent" aria-hidden="true">{n>99?'99+':n}</span>}</button></PopoverTrigger>
  <PopoverContent align="end" dir="rtl" className="notice-panel ticket-panel prep-panel" aria-label="تحضير الملفات">
   <div className="notice-head"><b>تحضير الملفات</b><small>{n?'أوراق وأعمال تنتظرك':'لا شيء ينتظرك الآن'}</small></div>
   {box.handovers.length>0&&<section className="ticket-mine" aria-label="تسليم عمل بانتظار تأكيدك"><h3>تسليم عمل بانتظار تأكيدك</h3><ul>{box.handovers.map(h=><li key={h.id}><div className="ticket-line prep-line"><span className="ticket-line-main"><b>{h.from} يسلمك عمله</b><small>من {paperDate(h.starts)}{h.ends?' إلى '+paperDate(h.ends):''}{h.mail?' · مع بريده':''}{h.note?' · '+h.note:''}</small></span>
    <span className="prep-acts"><button type="button" className="btn primary" onClick={()=>void answer(h.id,true)}><Check size={14}/> استلام</button><button type="button" className="btn" onClick={()=>void answer(h.id,false)}><X size={14}/> اعتذار</button></span></div></li>)}</ul></section>}
   {group('بانتظار اعتمادك',box.approve)}
   {group('بانتظار مراجعتك',box.review)}
   {group('أُعيدت إليك للتعديل',box.returned)}
   {group('جاهزة للطباعة',box.ready,p=><span className="prep-acts"><button type="button" className="btn" disabled={busy===p.id} onClick={()=>void show(p)}>{busy===p.id?<LoaderCircle className="spin" size={14}/>:<Eye size={14}/>} معاينة وطباعة</button>
    <button type="button" className="btn" onClick={()=>void printed(p)}><Printer size={14}/> تمت</button></span>)}
   {group('أرسلتها وتنتظر',box.waiting)}
   {box.manager&&<div className="mail-panel-foot"><button type="button" className="btn" onClick={()=>{setOpen(false);setDialog('settings')}}><UserRoundCog size={15}/> المعتمد والمراجع</button></div>}
  </PopoverContent></Popover>,slot)}
  {/* Handing work over stands on its own in the header (owner, 10 December 2026: «this button should be standalone»). */}
  {createPortal(<button type="button" className="icon-btn notice-trigger handover-trigger" aria-label={box.handovers.length?`تسليم العمل لزميل: ${box.handovers.length} بانتظار تأكيدك`:'تسليم العمل لزميل'} title="تسليم العمل لزميل" onClick={()=>setDialog('handover')}><Handshake/>{box.handovers.length>0&&<span className="notice-count urgent" aria-hidden="true">{box.handovers.length}</span>}</button>,slot)}
  {preview&&<Suspense fallback={null}><WordPreview items={[preview.item]} onClose={()=>setPreview(null)} onPrinted={()=>{if(preview.paper.status==='ready')void printed(preview.paper)}}/></Suspense>}
  {dialog==='handover'&&<HandoverDialog userId={userId} onClose={()=>{setDialog(null);void refresh()}}/>}
  {dialog==='settings'&&<SettingsDialog onClose={()=>setDialog(null)}/>}</>;
}

const STATUS={pending:'بانتظار تأكيد الزميل',active:'قائم',declined:'اعتذر الزميل',ended:'انتهى'} as const;
type Handovers={manager:boolean;list:Handover[];people:Person[];mailAdmin?:boolean;mailboxes?:string[]};
/** An advisor hands his cases and papers to another for his leave; the other confirms before anything changes. */
function HandoverDialog({userId,onClose}:{userId:string;onClose:()=>void}){
 const [data,setData]=useState<Handovers|null>(null),[busy,setBusy]=useState(false);
 const [form,setForm]=useState({from:userId,to:'',starts:'',ends:'',note:'',mail:false});
 const load=useCallback(()=>paperRequest<Handovers>('handovers').then(setData).catch(e=>toast.error((e as Error).message)),[]);
 useEffect(()=>{void load()},[load]);
 async function send(){setBusy(true);try{await paperRequest('handover_create',form);toast.success('أُرسل التسليم. يبدأ حين يؤكده الزميل.');setForm(f=>({...f,to:'',note:'',mail:false}));void load()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function end(id:number){try{await paperRequest('handover_end',{id});void load()}catch(e){toast.error((e as Error).message)}}
 async function answer(id:number,accept:boolean){try{await paperRequest('handover_answer',{id,accept});toast.success(accept?'استلمت العمل. تظهر لك قضاياه الآن؛ أعد فتح الصفحة لتراها في القوائم.':'اعتذرت عن الاستلام');void load()}catch(e){toast.error((e as Error).message)}}
 const others=(data?.people||[]).filter(p=>p.id!==form.from);
 // The mail goes with the work only when asked to (owner, 23 December 2026), by the person themselves or the administrator.
 const self=form.from===userId,canMail=!!data?.mailboxes&&(self||!!data.mailAdmin),noBox=!data?.mailboxes?.includes(form.from);
 return <Dialog open onOpenChange={o=>{if(!o)onClose()}}><DialogContent dir="rtl" className="office-dialog prep-dialog">
  <DialogHeader><DialogTitle><Handshake size={18}/> تسليم العمل لزميل</DialogTitle><DialogDescription>يرى الزميل قضاياك وأوراقها كأنها له طوال المدة، بعد أن يؤكد الاستلام. ينتهي التسليم في تاريخ العودة أو حين تنهيه.</DialogDescription></DialogHeader>
  {!data?<p role="status"><LoaderCircle className="spin" size={15}/> جارٍ التحميل…</p>:<>
   <div className="form-grid prep-form">
    {data.manager&&<label className="field"><span>المُسلِّم</span><select value={form.from} onChange={e=>setForm(f=>({...f,from:e.target.value,to:'',mail:false}))}>{[{id:userId,name:'أنا'},...data.people.filter(p=>p.id!==userId)].map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <label className="field"><span>الزميل المستلم</span><select value={form.to} onChange={e=>setForm(f=>({...f,to:e.target.value}))}><option value="">اختر…</option>{others.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <DateField label="من" value={form.starts} onChange={v=>setForm(f=>({...f,starts:v||''}))}/><DateField label="إلى (العودة)" value={form.ends} onChange={v=>setForm(f=>({...f,ends:v||''}))}/>
    <label className="field wide"><span>ملاحظة للزميل</span><input value={form.note} onChange={e=>setForm(f=>({...f,note:e.target.value}))} placeholder="إجازة سنوية، ما يحتاج متابعة…"/></label>
    {canMail&&<label className="checkbox-line wide handover-mail"><input type="checkbox" checked={form.mail} onChange={e=>setForm(f=>({...f,mail:e.target.checked}))}/> <span>افتح له {self?'بريدي':'بريد المُسلِّم'} أيضاً طوال المدة<small>يقرأ الوارد والصادر ويرد من {self?'عنوانك':'العنوان نفسه'}، ويُسجل اسمه على كل رد.{noBox&&` لم يُربط ${self?'بريدك':'بريده'} بعد؛ يُفتح له حين يُربط.`}</small></span></label>}</div>
   <div className="actions"><button type="button" className="btn primary" disabled={busy||!form.to} onClick={()=>void send()}>{busy?<LoaderCircle className="spin" size={15}/>:<Handshake size={15}/>} إرسال للزميل ليؤكد</button>{!form.to&&<small className="muted">اختر الزميل المستلم.</small>}</div>
   {data.list.length>0&&<table className="office-table prep-table"><thead><tr><th>المُسلِّم</th><th>المستلم</th><th>المدة</th><th>الحالة</th><th><span className="sr-only">إنهاء</span></th></tr></thead><tbody>
    {data.list.map(h=><tr key={h.id}><td>{h.from.name}</td><td>{h.to.name}</td><td className="mono">{paperDate(h.starts)}{h.ends?' — '+paperDate(h.ends):''}</td><td>{h.live?'قائم الآن':STATUS[h.status]}{h.mail&&<small className="muted handover-with-mail">مع البريد</small>}</td>
     <td className="prep-acts">{h.status==='pending'&&h.to.id===userId&&<><button type="button" className="btn primary" onClick={()=>void answer(h.id,true)}><Check size={14}/> استلام</button><button type="button" className="btn" onClick={()=>void answer(h.id,false)}><X size={14}/> اعتذار</button></>}
      {(h.status==='pending'||h.status==='active')&&h.to.id!==userId&&<button type="button" className="btn" onClick={()=>void end(h.id)}>إنهاء</button>}{h.status==='active'&&h.to.id===userId&&<button type="button" className="btn" onClick={()=>void end(h.id)}>إنهاء</button>}</td></tr>)}</tbody></table>}</>}
 </DialogContent></Dialog>;
}

/** Who approves and who reviews the papers by default; the owner also names who else manages this. */
function SettingsDialog({onClose}:{onClose:()=>void}){
 type S={owner:boolean;approver:Person|null;reviewer:Person|null;managers:Person[];people:Person[]};
 const [s,setS]=useState<S|null>(null),[form,setForm]=useState({approver:'',reviewer:'',managers:[] as string[]}),[busy,setBusy]=useState(false);
 useEffect(()=>{paperRequest<S>('settings').then(x=>{setS(x);setForm({approver:x.approver?.id||'',reviewer:x.reviewer?.id||'',managers:x.managers.map(m=>m.id)})}).catch(e=>toast.error((e as Error).message))},[]);
 async function save(){setBusy(true);try{await paperRequest('save_settings',s?.owner?form:{approver:form.approver,reviewer:form.reviewer});toast.success('حُفظ. تذهب الأوراق الجديدة إليهما.');onClose()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 return <Dialog open onOpenChange={o=>{if(!o)onClose()}}><DialogContent dir="rtl" className="office-dialog prep-dialog">
  <DialogHeader><DialogTitle><UserRoundCog size={18}/> المعتمد والمراجع</DialogTitle><DialogDescription>تذهب كل حافظة ومذكرة وصحيفة إليهما، ويمكن تغييرهما لورقة بعينها من داخل ملف القضية.</DialogDescription></DialogHeader>
  {!s?<p role="status"><LoaderCircle className="spin" size={15}/> جارٍ التحميل…</p>:<>
   <div className="form-grid prep-form">
    <label className="field"><span>المعتمد</span><select value={form.approver} onChange={e=>setForm(f=>({...f,approver:e.target.value}))}><option value="">—</option>{s.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="field"><span>المراجع</span><select value={form.reviewer} onChange={e=>setForm(f=>({...f,reviewer:e.target.value}))}><option value="">—</option>{s.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {s.owner&&<fieldset className="wide prep-managers"><legend>يحدد المعتمد والمراجع أيضاً</legend>{s.people.map(p=><label key={p.id} className="checkbox-line"><input type="checkbox" checked={form.managers.includes(p.id)} onChange={e=>setForm(f=>({...f,managers:e.target.checked?[...f.managers,p.id]:f.managers.filter(x=>x!==p.id)}))}/> {p.name}</label>)}</fieldset>}
   </div>
   <div className="actions"><button type="button" className="btn primary" disabled={busy} onClick={()=>void save()}>{busy?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} حفظ</button><button type="button" className="btn" onClick={onClose}>إلغاء</button></div></>}
 </DialogContent></Dialog>;
}
