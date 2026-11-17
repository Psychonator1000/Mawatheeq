'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Ticket as TicketIcon,Paperclip,Send,X,Flag,FileText,ImageIcon,RotateCcw,Play,CheckCircle2,Ban,Inbox} from 'lucide-react';
import {toast} from 'sonner';
import {ticketRequest} from '@/lib/local-auth';
import {pollEvery} from '@/lib/live';
import {STATUS_TONE,TICKET_KINDS,TICKET_STATUSES,TICKETS_EVENT,MAX_FILES,askedFrom,attachFile,changed,checkFile,openFile,pastedName,shrink,ticketTime,
 type Ticket,type TicketFull,type TicketKind,type TicketList,type TicketStatus,type TicketSummary} from '@/lib/tickets';
import {useTicketSlot} from './chat-slot';
import {Popover,PopoverContent,PopoverTrigger} from './ui/popover';
import {Sheet,SheetContent,SheetDescription,SheetTitle} from './ui/sheet';

const FAST=60000,HIDDEN=180000;
// Before the update is installed on the server the request is refused; the button then stays away.
const missing=(e:unknown)=>/غير متاحة|Could not find the function|PGRST202/.test(String((e as Error)?.message||e));
const size=(n:number)=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';

/**
 * «الطلبات» (owner, 17 November 2026): a button beside the chat. Anyone writes what they need, with screenshots
 * (Ctrl+V) or files, and follows their requests; those holding the tickets power see the whole queue and move each
 * request through جديد → قيد العمل → تم.
 */
export default function Tickets({userId}:{userId:string}){
 const slot=useTicketSlot();
 const [sum,setSum]=useState<TicketSummary|null>(null),[available,setAvailable]=useState(true),[open,setOpen]=useState(false);
 const [recent,setRecent]=useState<Ticket[]|null>(null),[win,setWin]=useState<{id?:number}|null>(null);
 const last=useRef<TicketSummary|null>(null);
 const refresh=useCallback(async()=>{
  try{const s=await ticketRequest<TicketSummary>('summary');
   const before=last.current;last.current=s;
   setSum(prev=>prev&&prev.unread===s.unread&&prev.open===s.open&&prev.stamp===s.stamp&&prev.admin===s.admin?prev:s);
   // Something new is said once: a new request for the queue, an answer for the one who asked.
   if(before&&s.unread>before.unread&&s.stamp!==before.stamp)toast.message(s.admin?'تحديث في الطلبات':'تحديث على طلبك',{id:'tickets-'+s.stamp,description:'اضغط زر الطلبات في الأعلى لعرضه.'});
  }catch(e){if(missing(e))setAvailable(false)}
 },[]);
 useEffect(()=>{let timer=0;const tick=()=>{void refresh();timer=window.setTimeout(tick,document.hidden?HIDDEN:pollEvery(FAST,300000))};tick();
  const wake=()=>{clearTimeout(timer);tick()};addEventListener('focus',wake);addEventListener(TICKETS_EVENT,wake);
  return()=>{clearTimeout(timer);removeEventListener('focus',wake);removeEventListener(TICKETS_EVENT,wake)}},[refresh,userId]);
 // The panel's own requests are read when it opens, and again when something changed while it is open.
 useEffect(()=>{if(!open)return;let live=true;void ticketRequest<TicketList>('list',{scope:'mine',status:'all'}).then(l=>{if(live)setRecent(l.tickets.slice(0,6))}).catch(()=>{});return()=>{live=false}},[open,sum?.stamp]);
 if(!available||!sum||!slot)return null;
 const label=sum.unread?`الطلبات: ${sum.unread} بتحديث جديد`:sum.admin&&sum.open?`الطلبات: ${sum.open} مفتوحة`:'الطلبات';
 const count=sum.unread||(sum.admin?sum.open:0);
 const show=(id?:number)=>{setOpen(false);setWin({id})};
 return <>{createPortal(<Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>
  <button type="button" className={'icon-btn notice-trigger ticket-trigger'+(open?' open':'')} aria-label={label} title="الطلبات"><TicketIcon/>{count>0&&<span key={'t-'+count} className={'notice-count'+(sum.unread?' urgent':'')} aria-hidden="true">{count>99?'99+':count}</span>}</button></PopoverTrigger>
  <PopoverContent align="end" dir="rtl" className="notice-panel ticket-panel" aria-label="الطلبات">
   <div className="notice-head"><b>طلب جديد</b><small>{sum.admin?'تصلك كل الطلبات وتراها الإدارة.':'يصل طلبك للدعم وتتابع حالته هنا.'}</small></div>
   <NewTicket onSent={id=>{setRecent(null);void refresh();toast.success(`أُرسل طلبك رقم ${id}`,{action:{label:'عرض',onClick:()=>show(id)}})}}/>
   {recent&&recent.length>0&&<section className="ticket-mine" aria-label="طلباتي"><h3>طلباتي</h3><ul>{recent.map(t=><li key={t.id}><button type="button" className={'ticket-line'+(t.unread?' unread':'')} onClick={()=>show(t.id)}>
    <span className="ticket-line-main"><b>{t.body}</b><small>{'#'+t.id} · {ticketTime(t.updatedAt)}{t.notes?` · ردود: ${t.notes}`:''}</small></span><span className={'tag '+STATUS_TONE[t.status]}>{TICKET_STATUSES[t.status]}</span></button></li>)}</ul></section>}
   <div className="mail-panel-foot"><button type="button" className="btn" onClick={()=>show()}><Inbox size={15}/> {sum.admin?`كل الطلبات${sum.open?` (${sum.open} مفتوحة)`:''}`:'كل طلباتي'}</button></div>
  </PopoverContent></Popover>,slot)}
  {win&&<TicketsWindow admin={sum.admin} start={win.id} onClose={()=>{setWin(null);void refresh()}}/>}</>;
}

function NewTicket({onSent}:{onSent:(id:number)=>void}){
 const [body,setBody]=useState(''),[kind,setKind]=useState<TicketKind>('app'),[urgent,setUrgent]=useState(false),[files,setFiles]=useState<File[]>([]),[busy,setBusy]=useState(false);
 const picker=useRef<HTMLInputElement>(null);
 async function add(list:File[]){
  const next=[...files];
  for(const raw of list){if(next.length>=MAX_FILES){toast.error('خمسة مرفقات على الأكثر لكل طلب.');break}
   const f=await shrink(raw),bad=checkFile(f);if(bad){toast.error(bad);continue}next.push(f)}
  setFiles(next);
 }
 function onPaste(e:React.ClipboardEvent){const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(!imgs.length)return;e.preventDefault();void add(imgs.map(f=>new File([f],pastedName(f),{type:f.type})))}
 async function send(){
  if(busy||!body.trim())return;setBusy(true);
  try{const {id}=await ticketRequest<{id:number}>('create',{body:body.trim(),kind,urgent,context:askedFrom()});
   let failed=0;for(const f of files){try{await attachFile(id,f)}catch{failed++}}
   if(failed)toast.error(`تعذر رفع ${failed===1?'مرفق واحد':'بعض المرفقات'}. افتح الطلب وأرفقه مرة أخرى.`);
   setBody('');setFiles([]);setUrgent(false);changed();onSent(id);
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 return <form className="ticket-new" onSubmit={e=>{e.preventDefault();void send()}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add([...e.dataTransfer.files])}}>
  <div className="ticket-kinds" role="radiogroup" aria-label="نوع الطلب">{(Object.keys(TICKET_KINDS) as TicketKind[]).map(k=><button key={k} type="button" role="radio" aria-checked={kind===k} className={'chip'+(kind===k?' on':'')} onClick={()=>setKind(k)}>{TICKET_KINDS[k]}</button>)}</div>
  <textarea className="field" rows={3} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)} onPaste={onPaste} placeholder="ماذا تحتاج؟ صف المشكلة أو الطلب. الصق لقطة الشاشة هنا بـ Ctrl+V." aria-label="ماذا تحتاج؟"
   onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void send()}}}/>
  {files.length>0&&<ul className="ticket-files">{files.map((f,i)=><li key={i}>{f.type.startsWith('image/')?<ImageIcon size={14}/>:<FileText size={14}/>}<span>{f.name}</span><small>{size(f.size)}</small>
   <button type="button" className="icon-btn" aria-label={'إزالة '+f.name} onClick={()=>setFiles(x=>x.filter((_,j)=>j!==i))}><X size={14}/></button></li>)}</ul>}
  <div className="ticket-new-foot">
   <button type="button" className="btn" onClick={()=>picker.current?.click()} disabled={files.length>=MAX_FILES}><Paperclip size={15}/> إرفاق</button>
   <input ref={picker} type="file" multiple hidden onChange={e=>{void add([...(e.target.files||[])]);e.target.value=''}}/>
   <label className="ticket-urgent"><input type="checkbox" checked={urgent} onChange={e=>setUrgent(e.target.checked)}/> <Flag size={13}/> عاجل</label>
   <button type="submit" className="btn primary" disabled={busy||!body.trim()}><Send size={15}/> {busy?'جارٍ الإرسال…':'إرسال'}</button>
  </div>
  {!body.trim()&&<small className="ticket-hint">اكتب الطلب أولاً ليُفعّل «إرسال». تُرفق الصفحة التي أنت فيها وآخر رسالة خطأ ظهرت تلقائياً.</small>}
 </form>;
}

type Filter='open'|'new'|'doing'|'closed'|'all';
const FILTERS:[Filter,string][]=[['open','المفتوحة'],['new','جديد'],['doing','قيد العمل'],['closed','المنتهية'],['all','الكل']];

/** The queue (all requests for those with the tickets power, one's own for everyone else), with the chosen request beside it. */
function TicketsWindow({admin,start,onClose}:{admin:boolean;start?:number;onClose:()=>void}){
 const [filter,setFilter]=useState<Filter>(start?'all':'open'),[list,setList]=useState<TicketList|null>(null),[current,setCurrent]=useState<number|null>(start??null);
 const load=useCallback(()=>ticketRequest<TicketList>('list',{status:filter}).then(setList).catch(e=>{toast.error((e as Error).message)}),[filter]);
 useEffect(()=>{const run=()=>{void load()};run();addEventListener(TICKETS_EVENT,run);return()=>removeEventListener(TICKETS_EVENT,run)},[load]);
 const tickets=list?.tickets||[],counts=list?.counts;
 return <Sheet open onOpenChange={v=>{if(!v)onClose()}}><SheetContent side="left" className="detail-sheet ticket-window" dir="rtl">
  <div className="ticket-window-head"><SheetTitle>{admin?'الطلبات':'طلباتي'}</SheetTitle>
   <SheetDescription>{counts?`جديد: ${counts.new} · قيد العمل: ${counts.doing} · تم: ${counts.done}${counts.declined?` · مرفوض: ${counts.declined}`:''}`:'جارٍ التحميل…'}</SheetDescription></div>
  <div className="ticket-body">
   <section className="ticket-list" aria-label="قائمة الطلبات">
    <div className="ticket-filters" role="tablist">{FILTERS.map(([f,l])=><button key={f} type="button" role="tab" aria-selected={filter===f} className={'chip'+(filter===f?' on':'')} onClick={()=>setFilter(f)}>{l}</button>)}</div>
    {!list?<p className="ticket-empty" role="status">جارٍ التحميل…</p>:!tickets.length?<p className="ticket-empty">لا طلبات هنا.</p>
     :<ul>{tickets.map(t=><li key={t.id}><button type="button" className={'ticket-line'+(t.unread?' unread':'')+(current===t.id?' on':'')} onClick={()=>setCurrent(t.id)}>
      <span className="ticket-line-main"><b>{t.urgent&&t.status!=='done'&&<Flag size={12} className="ticket-flag" aria-label="عاجل"/>}{t.body}</b>
       <small>{'#'+t.id} · {TICKET_KINDS[t.kind]}{admin&&!t.mine?' · '+t.by.name:''} · {ticketTime(t.updatedAt)}{t.files?` · مرفقات: ${t.files}`:''}{t.notes?` · ردود: ${t.notes}`:''}</small></span>
      <span className={'tag '+STATUS_TONE[t.status]}>{TICKET_STATUSES[t.status]}</span></button></li>)}</ul>}
   </section>
   <section className="ticket-detail" aria-label="الطلب">{current?<TicketDetail key={current} id={current} admin={admin} onChanged={()=>void load()}/>:<p className="ticket-empty">اختر طلباً من القائمة.</p>}</section>
  </div>
 </SheetContent></Sheet>;
}

function TicketDetail({id,admin,onChanged}:{id:number;admin:boolean;onChanged:()=>void}){
 const [t,setT]=useState<TicketFull|null>(null),[reply,setReply]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 const load=useCallback(()=>ticketRequest<TicketFull>('get',{id}).then(r=>{setT(r);setError('')}).catch(e=>{setError((e as Error).message)}),[id]);
 useEffect(()=>{const run=()=>{void load()};run();addEventListener(TICKETS_EVENT,run);return()=>removeEventListener(TICKETS_EVENT,run)},[load]);
 async function act(key:string,run:()=>Promise<unknown>,done?:string){setBusy(key);try{await run();if(done)toast.success(done);await load();onChanged()}catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 const status=(s:TicketStatus,done:string)=>act(s,()=>ticketRequest('status',{id,status:s,note:reply.trim()}).then(()=>setReply('')),done);
 const send=()=>{if(reply.trim())void act('note',()=>ticketRequest('note',{id,body:reply.trim()}).then(()=>setReply('')))};
 async function add(list:File[]){
  if(!t)return;if(t.attachments.length+list.length>MAX_FILES){toast.error('خمسة مرفقات على الأكثر لكل طلب.');return}
  await act('file',async()=>{for(const raw of list){const f=await shrink(raw),bad=checkFile(f);if(bad)throw new Error(bad);await attachFile(id,f)}changed()},'أُرفق الملف');
 }
 if(error)return <p className="ticket-empty" role="alert">{error}</p>;
 if(!t)return <p className="ticket-empty" role="status">جارٍ التحميل…</p>;
 const c=t.context||{},open=t.status==='new'||t.status==='doing';
 const facts:[string,string][]=admin?[['الصفحة',[c.workspace,c.page].filter(Boolean).join(' ')],['الشاشة',[c.screen,c.browser].filter(Boolean).join(' · ')],...(c.offline?[['الاتصال','دون اتصال'] as [string,string]]:[])]:[];
 return <div className="ticket-full">
  <header><div><b>{'#'+t.id} · {TICKET_KINDS[t.kind]}</b><small>{t.by.name} · {ticketTime(t.createdAt)}{t.handledBy?` · يتابعه ${t.handledBy}`:''}</small></div>
   <span className="ticket-tags">{t.urgent&&<span className="tag red"><Flag size={12}/> عاجل</span>}<span className={'tag '+STATUS_TONE[t.status]}>{TICKET_STATUSES[t.status]}</span></span></header>
  <p className="ticket-text">{t.body}</p>
  {facts.length>0&&<dl className="ticket-facts">{facts.map(([k,v])=><div key={k}><dt>{k}</dt><dd dir="auto">{v||'—'}</dd></div>)}</dl>}
  {admin&&c.error&&<p className="ticket-error" dir="auto"><b>آخر خطأ ظهر له:</b> {c.error}</p>}
  {(t.attachments.length>0||open)&&<div className="ticket-attach">
   {t.attachments.map(f=><button key={f.path} type="button" className="btn" onClick={()=>void openFile(f).catch(e=>toast.error((e as Error).message))}>{f.mime.startsWith('image/')?<ImageIcon size={14}/>:<FileText size={14}/>} {f.name} <small>{size(f.size)}</small></button>)}
   {open&&t.attachments.length<MAX_FILES&&<><button type="button" className="btn" disabled={!!busy} onClick={()=>picker.current?.click()}><Paperclip size={14}/> {busy==='file'?'جارٍ الرفع…':'إرفاق'}</button>
    <input ref={picker} type="file" multiple hidden onChange={e=>{void add([...(e.target.files||[])]);e.target.value=''}}/></>}
  </div>}
  {t.thread.length>0&&<ol className="ticket-thread">{t.thread.map(n=><li key={n.id} className={n.mine?'mine':''}>
   <small>{n.by} · {ticketTime(n.at)}{n.kind==='status'&&n.status?<> · غيّر الحالة إلى <b>{TICKET_STATUSES[n.status]}</b></>:null}</small>{n.body&&<p>{n.body}</p>}</li>)}</ol>}
  <div className="ticket-reply">
   <textarea className="field" rows={2} maxLength={4000} value={reply} onChange={e=>setReply(e.target.value)} placeholder={admin?'رد أو ملاحظة (تُرسل مع تغيير الحالة أيضاً)':'أضف توضيحاً'} aria-label="الرد"
    onPaste={e=>{const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(imgs.length&&open){e.preventDefault();void add(imgs.map(f=>new File([f],pastedName(f),{type:f.type})))}}}
    onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}}}/>
   <div className="ticket-actions">
    <button type="button" className="btn" disabled={!!busy||!reply.trim()} onClick={send}><Send size={14}/> رد</button>
    {admin&&t.status==='new'&&<button type="button" className="btn primary" disabled={!!busy} onClick={()=>void status('doing','بدأ العمل على الطلب')}><Play size={14}/> قيد العمل</button>}
    {admin&&open&&<button type="button" className="btn primary" disabled={!!busy} onClick={()=>void status('done','أُنجز الطلب')}><CheckCircle2 size={14}/> تم</button>}
    {admin&&open&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void status('declined','رُفض الطلب')}><Ban size={14}/> رفض</button>}
    {admin&&!open&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void status('doing','أُعيد فتح الطلب')}><RotateCcw size={14}/> إعادة فتح</button>}
    {admin&&open&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void act('urgent',()=>ticketRequest('status',{id,status:t.status,urgent:!t.urgent}))}><Flag size={14}/> {t.urgent?'ليس عاجلاً':'عاجل'}</button>}
    {!admin&&t.mine&&t.status==='new'&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void status('declined','سُحب الطلب')}><X size={14}/> سحب الطلب</button>}
   </div>
  </div>
 </div>;
}
