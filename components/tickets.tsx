'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Ticket as TicketIcon,Paperclip,Send,X,Flag,FileText,ImageIcon,RotateCcw,Play,CheckCircle2,Ban,Inbox,PenLine,MessageSquare} from 'lucide-react';
import {toast} from 'sonner';
import {ticketRequest} from '@/lib/local-auth';
import {pollEvery} from '@/lib/live';
import {STATUS_TONE,TICKET_KINDS,TICKET_STATUSES,TICKETS_EVENT,MAX_FILES,askedFrom,attachFile,changed,checkFile,openFile,pastedName,shrink,ticketTime,
 type Ticket,type TicketFull,type TicketKind,type TicketList,type TicketStatus,type TicketSummary} from '@/lib/tickets';
import {askedWhere,ticketCounts,ticketRest,ticketStamp,ticketTitle,ticketWhen} from '@/lib/ticket-words';
import {WORKSPACES,type WorkspaceId} from '@/lib/departments';
import {useEscape} from '@/lib/use-escape';
import {usePageLock} from '@/lib/page-lock';
import {useTicketSlot} from './chat-slot';
import {Popover,PopoverContent,PopoverTrigger} from './ui/popover';

const FAST=60000,HIDDEN=180000;
// Before the update is installed on the server the request is refused; the button then stays away.
const missing=(e:unknown)=>/غير متاحة|Could not find the function|PGRST202/.test(String((e as Error)?.message||e));
/** What is being written, kept while the panel or the window is closed, and carried from one to the other. */
type Draft={body:string;kind:TicketKind;urgent:boolean;files:File[]};
const EMPTY:Draft={body:'',kind:'app',urgent:false,files:[]};
const size=(n:number)=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toFixed(1)+' MB';

/**
 * «الطلبات» (owner, 17 November 2026): a button beside the chat. Anyone writes what they need, with screenshots
 * (Ctrl+V) or files, and follows their requests; those holding the tickets power see the whole queue and move each
 * request through جديد → قيد العمل → تم.
 */
export default function Tickets({userId}:{userId:string}){
 const slot=useTicketSlot();
 const [sum,setSum]=useState<TicketSummary|null>(null),[available,setAvailable]=useState(true),[open,setOpen]=useState(false);
 const [recent,setRecent]=useState<Ticket[]|null>(null),[win,setWin]=useState<{id?:number}|null>(null),[draft,setDraft]=useState(EMPTY);
 const last=useRef<TicketSummary|null>(null),inside=useRef(false);
 const refresh=useCallback(async()=>{
  try{const s=await ticketRequest<TicketSummary>('summary');
   const before=last.current;last.current=s;
   setSum(prev=>prev&&prev.unread===s.unread&&prev.open===s.open&&prev.stamp===s.stamp&&prev.admin===s.admin?prev:s);
   // Something new is said once: a new request for the queue, an answer for the one who asked. With the window open, its list shows it.
   if(before&&!inside.current&&s.unread>before.unread&&s.stamp!==before.stamp)toast.message(s.admin?'تحديث في الطلبات':'تحديث على طلبك',{id:'tickets',description:'اضغط زر الطلبات في الأعلى لعرضه.'});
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
 const show=(id?:number)=>{inside.current=true;toast.dismiss('tickets');setOpen(false);setWin({id})};
 return <>{createPortal(<Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>
  <button type="button" className={'icon-btn notice-trigger ticket-trigger'+(open?' open':'')} aria-label={label} title="الطلبات"><TicketIcon/>{count>0&&<span key={'t-'+count} className={'notice-count'+(sum.unread?' urgent':'')} aria-hidden="true">{count>99?'99+':count}</span>}</button></PopoverTrigger>
  <PopoverContent align="end" dir="rtl" className="notice-panel ticket-panel" aria-label="الطلبات">
   <div className="notice-head"><b>طلب جديد</b><small>{sum.admin?'تصلك كل الطلبات وتراها الإدارة.':'يصل طلبك للدعم وتتابع حالته هنا.'}</small></div>
   <NewTicket draft={draft} setDraft={setDraft} onSent={id=>{setRecent(null);void refresh();toast.success(`أُرسل طلبك رقم ${id}`,{action:{label:'عرض',onClick:()=>show(id)}})}}/>
   {recent&&recent.length>0&&<section className="ticket-mine" aria-label="طلباتي"><h3>طلباتي</h3><ul>{recent.map(t=><li key={t.id}><button type="button" className={'ticket-line'+(t.unread?' unread':'')} onClick={()=>show(t.id)}>
    <span className="ticket-line-main"><b>{t.body}</b><small>{'#'+t.id} · {ticketTime(t.updatedAt)}{t.notes?` · ردود: ${t.notes}`:''}</small></span><span className={'tag '+STATUS_TONE[t.status]}>{TICKET_STATUSES[t.status]}</span></button></li>)}</ul></section>}
   <div className="mail-panel-foot"><button type="button" className="btn" onClick={()=>show()}><Inbox size={15}/> {sum.admin?`كل الطلبات${sum.open?` (${sum.open} مفتوحة)`:''}`:'كل طلباتي'}</button></div>
  </PopoverContent></Popover>,slot)}
  {win&&<TicketsWindow admin={sum.admin} start={win.id} draft={draft} setDraft={setDraft} onRead={refresh} onClose={()=>{inside.current=false;setWin(null);void refresh()}}/>}</>;
}

type Drafting={draft:Draft;setDraft:React.Dispatch<React.SetStateAction<Draft>>;onSent:(id:number)=>void};
/** A new request, in the button's small panel or as a page of the window. */
function NewTicket({draft,setDraft,onSent,page}:Drafting&{page?:boolean}){
 const {body,kind,urgent,files}=draft,[busy,setBusy]=useState(false);
 const picker=useRef<HTMLInputElement>(null);
 const set=(d:Partial<Draft>)=>setDraft(x=>({...x,...d}));
 async function add(list:File[]){
  const next=[...files];
  for(const raw of list){if(next.length>=MAX_FILES){toast.error('خمسة مرفقات على الأكثر لكل طلب.');break}
   const f=await shrink(raw),bad=checkFile(f);if(bad){toast.error(bad);continue}next.push(f)}
  set({files:next});
 }
 function onPaste(e:React.ClipboardEvent){const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(!imgs.length)return;e.preventDefault();void add(imgs.map(f=>new File([f],pastedName(f),{type:f.type})))}
 async function send(){
  if(busy||!body.trim())return;setBusy(true);
  try{const {id}=await ticketRequest<{id:number}>('create',{body:body.trim(),kind,urgent,context:askedFrom()});
   let failed=0;for(const f of files){try{await attachFile(id,f)}catch{failed++}}
   if(failed)toast.error(`تعذر رفع ${failed===1?'مرفق واحد':'بعض المرفقات'}. افتح الطلب وأرفقه مرة أخرى.`);
   setDraft(d=>({...EMPTY,kind:d.kind}));changed();onSent(id);
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 const plain=page?'asst-open':'btn',chip=(on:boolean)=>page?'asst-open'+(on?' solid':''):'chip'+(on?' on':'');
 return <form className={page?'ticket-page':'ticket-new'} onSubmit={e=>{e.preventDefault();void send()}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add([...e.dataTransfer.files])}}>
  <div className="ticket-kinds" role="radiogroup" aria-label="نوع الطلب">{(Object.keys(TICKET_KINDS) as TicketKind[]).map(k=><button key={k} type="button" role="radio" aria-checked={kind===k} className={chip(kind===k)} onClick={()=>set({kind:k})}>{TICKET_KINDS[k]}</button>)}</div>
  <textarea className={page?'asst-answer ticket-paper':'field'} rows={3} maxLength={4000} autoFocus={page} value={body} onChange={e=>set({body:e.target.value})} onPaste={onPaste} placeholder={page?'صف المشكلة أو الطلب. الصق لقطة الشاشة هنا بـ Ctrl+V.':'ماذا تحتاج؟ صف المشكلة أو الطلب. الصق لقطة الشاشة هنا بـ Ctrl+V.'} aria-label="ماذا تحتاج؟"
   onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void send()}}}/>
  {files.length>0&&<ul className="ticket-files">{files.map((f,i)=><li key={i}>{f.type.startsWith('image/')?<ImageIcon size={14}/>:<FileText size={14}/>}<span>{f.name}</span><small dir="ltr">{size(f.size)}</small>
   <button type="button" className={page?'mail-close':'icon-btn'} aria-label={'إزالة '+f.name} onClick={()=>set({files:files.filter((_,j)=>j!==i)})}><X size={14}/></button></li>)}</ul>}
  <div className="ticket-new-foot">
   <button type="button" className={plain} onClick={()=>picker.current?.click()} disabled={files.length>=MAX_FILES}><Paperclip size={15}/> إرفاق</button>
   <input ref={picker} type="file" multiple hidden onChange={e=>{void add([...(e.target.files||[])]);e.target.value=''}}/>
   <label className="ticket-urgent"><input type="checkbox" checked={urgent} onChange={e=>set({urgent:e.target.checked})}/> <Flag size={13}/> عاجل</label>
   <button type="submit" className={page?'asst-open solid':'btn primary'} disabled={busy||!body.trim()}><Send size={15}/> {busy?'جارٍ الإرسال…':'إرسال'}</button>
  </div>
  {!body.trim()&&<small className="ticket-hint">اكتب الطلب أولاً ليُفعّل «إرسال». تُرفق الصفحة التي أنت فيها وآخر رسالة خطأ ظهرت تلقائياً.</small>}
 </form>;
}

type Filter='open'|'new'|'doing'|'closed'|'all';
const FILTERS:[Filter,string][]=[['open','المفتوحة'],['new','جديد'],['doing','قيد العمل'],['closed','المنتهية'],['all','الكل']];

/**
 * The queue (all requests for those with the tickets power, one's own for everyone else), in the clean style of «البريد» and
 * «المساعد» (owner, 30 December 2026: «change this to follow the same mail and ai ui»): the whole screen, the list on the
 * dark side, one request or a new one on a quiet page.
 */
function TicketsWindow({admin,start,draft,setDraft,onRead,onClose}:Omit<Drafting,'onSent'>&{admin:boolean;start?:number;onRead:()=>unknown;onClose:()=>void}){
 const [filter,setFilter]=useState<Filter>(start?'all':'open'),[list,setList]=useState<TicketList|null>(null),[current,setCurrent]=useState<number|null>(start??null),[writing,setWriting]=useState(false);
 const [replies,setReplies]=useState<Record<number,string>>({});
 const canvas=useRef<HTMLElement>(null);
 usePageLock(true);useEscape(true,onClose);
 const load=useCallback(()=>ticketRequest<TicketList>('list',{status:filter}).then(setList).catch(e=>{toast.error((e as Error).message)}),[filter]);
 useEffect(()=>{const run=()=>{void load()};run();addEventListener(TICKETS_EVENT,run);return()=>removeEventListener(TICKETS_EVENT,run)},[load]);
 useEffect(()=>{canvas.current?.scrollTo({top:0})},[current,writing]);
 const open=(id:number)=>{setWriting(false);setCurrent(id)};
 const read=useCallback((id:number)=>{setList(l=>l&&{...l,tickets:l.tickets.map(t=>t.id===id?{...t,unread:false}:t)});void onRead()},[onRead]);
 const name=admin?'الطلبات':'طلباتي',tickets=list?.tickets||[];
 return createPortal(<section className={'mailroom ticket-room'+(writing||current?' reading':'')} dir="rtl" aria-label="صفحة الطلبات">
  <aside className="mailroom-side">
   <header><b>{name}</b><span/><button type="button" className="asst-icon" aria-label="إغلاق الطلبات" title="إغلاق الطلبات" onClick={onClose}><X size={16}/></button></header>
   <button type="button" className="mailroom-new" onClick={()=>{setCurrent(null);setWriting(true)}}><PenLine size={15}/> طلب جديد</button>
   <div className="mailroom-folders" role="group" aria-label="حالة الطلبات">{FILTERS.map(([f,l])=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{l}</button>)}</div>
   <div className="mail-list" role="list" aria-label="قائمة الطلبات">{!list?<p className="mailroom-none" role="status">جارٍ التحميل…</p>:!tickets.length?<p className="mailroom-none"><b>لا طلبات هنا</b>{filter==='open'?'اكتب طلباً جديداً، أو اضغط «الكل».':'اختر حالة أخرى من الأعلى.'}</p>
    :tickets.map(t=><button key={t.id} type="button" role="listitem" className={'mail-row'+(t.unread?' unread':'')+(current===t.id&&!writing?' active':'')} onClick={()=>open(t.id)}>
     <span className="mail-row-top"><b>{!admin?'طلب '+t.id:t.mine?'أنت':t.by.name}</b><time>{ticketStamp(t.updatedAt)}</time></span>
     <span className="mail-subject">{ticketTitle(t.body)}</span>
     <span className="mail-tags">{t.urgent&&t.status!=='done'&&<i className="flag"><Flag size={12}/> عاجل</i>}<i className={t.status==='new'?'wait':''}>{TICKET_STATUSES[t.status]}</i><i>{TICKET_KINDS[t.kind]}</i>
      {t.notes>0&&<i title={'ردود: '+t.notes}><MessageSquare size={11} aria-label="ردود"/> {t.notes}</i>}{t.files>0&&<i title={'مرفقات: '+t.files}><Paperclip size={11} aria-label="مرفقات"/> {t.files}</i>}</span></button>)}</div>
  </aside>
  <main className="mailroom-canvas" ref={canvas}>{writing?<article className="mail-message">
    <div className="mail-message-head"><p className="asst-eyebrow">طلب جديد</p><button type="button" className="mail-close" aria-label="إغلاق الطلب" title="إغلاق الطلب" onClick={()=>setWriting(false)}><X size={18}/></button></div>
    <h3 className="asst-title">ماذا تحتاج؟</h3>
    <NewTicket page draft={draft} setDraft={setDraft} onSent={id=>{toast.success(`أُرسل طلبك رقم ${id}`);open(id)}}/></article>
   :current?<TicketDetail key={current} id={current} admin={admin} reply={replies[current]||''} setReply={v=>setReplies(r=>({...r,[current]:v}))} onRead={read} onClose={()=>setCurrent(null)} onChanged={()=>void load()}/>
   :<div className="asst-empty"><p className="asst-eyebrow">{name}</p><h2>اختر طلباً لقراءته، <em>أو اكتب طلباً جديداً.</em></h2><p className="asst-note">{list?ticketCounts(list.counts):'جارٍ التحميل…'}</p></div>}</main>
 </section>,document.body);
}

function TicketDetail({id,admin,reply,setReply,onRead,onClose,onChanged}:{id:number;admin:boolean;reply:string;setReply:(v:string)=>void;onRead:(id:number)=>void;onClose:()=>void;onChanged:()=>void}){
 const [t,setT]=useState<TicketFull|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 const load=useCallback(()=>ticketRequest<TicketFull>('get',{id}).then(r=>{setT(r);setError('')}).catch(e=>{setError((e as Error).message)}),[id]);
 useEffect(()=>{const run=()=>{void load().then(()=>onRead(id))};run();addEventListener(TICKETS_EVENT,run);return()=>removeEventListener(TICKETS_EVENT,run)},[load,onRead,id]);
 async function act(key:string,run:()=>Promise<unknown>,done?:string){setBusy(key);try{await run();if(done)toast.success(done);await load();onChanged()}catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 const status=(s:TicketStatus,done:string)=>act(s,()=>ticketRequest('status',{id,status:s,note:reply.trim()}).then(()=>setReply('')),done);
 const send=()=>{if(reply.trim())void act('note',()=>ticketRequest('note',{id,body:reply.trim()}).then(()=>setReply('')))};
 async function add(list:File[]){
  if(!t)return;if(t.attachments.length+list.length>MAX_FILES){toast.error('خمسة مرفقات على الأكثر لكل طلب.');return}
  await act('file',async()=>{for(const raw of list){const f=await shrink(raw),bad=checkFile(f);if(bad)throw new Error(bad);await attachFile(id,f)}changed()},'أُرفق الملف');
 }
 const top=(eyebrow:string)=><div className="mail-message-head"><p className="asst-eyebrow">{eyebrow}</p><button type="button" className="mail-close" aria-label="إغلاق الطلب" title="إغلاق الطلب" onClick={onClose}><X size={18}/></button></div>;
 if(error||!t)return <article className="mail-message">{top('طلب '+id)}<p className="asst-note" role={error?'alert':'status'}>{error||'جارٍ التحميل…'}</p></article>;
 const c=t.context||{},open=t.status==='new'||t.status==='doing',rest=ticketRest(t.body);
 // Where it was asked from, for those who answer it.
 const from=admin?[askedWhere(c,c.workspace?WORKSPACES[c.workspace as WorkspaceId]?.name:''),c.screen,c.browser,c.offline?'دون اتصال':''].filter(Boolean):[];
 const button=(label:string,Icon:typeof Play,run:()=>unknown,solid=false)=><button type="button" className={'asst-open'+(solid?' solid':'')} disabled={!!busy} onClick={()=>void run()}><Icon size={14}/> {label}</button>;
 const actions=<>{admin&&t.status==='new'&&button('قيد العمل',Play,()=>status('doing','بدأ العمل على الطلب'),true)}
  {admin&&open&&button('تم',CheckCircle2,()=>status('done','أُنجز الطلب'),t.status==='doing')}
  {admin&&open&&button('رفض',Ban,()=>status('declined','رُفض الطلب'))}
  {admin&&!open&&button('إعادة فتح',RotateCcw,()=>status('doing','أُعيد فتح الطلب'))}
  {admin&&open&&button(t.urgent?'ليس عاجلاً':'عاجل',Flag,()=>act('urgent',()=>ticketRequest('status',{id,status:t.status,urgent:!t.urgent})))}
  {!admin&&t.mine&&t.status==='new'&&button('سحب الطلب',X,()=>status('declined','سُحب الطلب'))}</>;
 return <article className="mail-message">
  {top(['طلب '+t.id,TICKET_KINDS[t.kind],TICKET_STATUSES[t.status],t.urgent&&t.status!=='done'?'عاجل':''].filter(Boolean).join(' · '))}
  <h3 className="asst-title" dir="auto">{ticketTitle(t.body)}</h3>
  <div className="mail-who"><span className="chat-avatar" aria-hidden>{t.by.name.trim().slice(0,1)}</span>
   <div><p><b>{t.by.name}</b>{t.handledBy&&<small> · بمتابعة {t.handledBy}</small>}</p>{from.length>0&&<p><small>{from.map((x,i)=><span key={i}>{i>0&&' · '}<bdi>{x}</bdi></span>)}</small></p>}</div><time>{ticketWhen(t.createdAt)}</time></div>
  {(admin||t.mine&&t.status==='new')&&<div className="mail-actions" role="group" aria-label="إجراءات الطلب">{actions}</div>}
  {(rest||t.attachments.length>0)&&<div className="asst-answer ticket-text">{rest&&<p dir="auto">{rest}</p>}
   {t.attachments.length>0&&<div className="ticket-attach">{t.attachments.map(f=><button key={f.path} type="button" className="asst-open" onClick={()=>void openFile(f).catch(e=>toast.error((e as Error).message))}>{f.mime.startsWith('image/')?<ImageIcon size={14}/>:<FileText size={14}/>} <bdi>{f.name}</bdi> <small dir="ltr">{size(f.size)}</small></button>)}</div>}</div>}
  {admin&&c.error&&<p className="ticket-error" dir="auto"><b>آخر خطأ ظهر قبل الطلب:</b> {c.error}</p>}
  {t.thread.length>0&&<ol className="ticket-thread" aria-label="ما كُتب على الطلب">{t.thread.map(n=><li key={n.id} className={(n.mine?'mine':'')+(n.body?'':' said')}>
   <small>{n.mine?'أنت':n.by} · {ticketWhen(n.at)}{n.kind==='status'&&n.status?<> · تغيّرت الحالة إلى <b>{TICKET_STATUSES[n.status]}</b></>:null}</small>{n.body&&<p dir="auto">{n.body}</p>}</li>)}</ol>}
  <div className="ticket-reply">
   <div className="ticket-write"><textarea rows={1} maxLength={4000} value={reply} onChange={e=>setReply(e.target.value)} placeholder={admin?'اكتب رداً…':'أضف توضيحاً…'} aria-label="الرد"
    onPaste={e=>{const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(imgs.length&&open){e.preventDefault();void add(imgs.map(f=>new File([f],pastedName(f),{type:f.type})))}}}
    onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send()}}}/>
    {open&&t.attachments.length<MAX_FILES&&<><button type="button" className="mail-close" aria-label="إرفاق" title={busy==='file'?'جارٍ الرفع…':'إرفاق'} disabled={!!busy} onClick={()=>picker.current?.click()}><Paperclip size={17}/></button>
     <input ref={picker} type="file" multiple hidden onChange={e=>{void add([...(e.target.files||[])]);e.target.value=''}}/></>}
    <button type="button" className="asst-open solid" disabled={!!busy||!reply.trim()} onClick={send}><Send size={14}/> رد</button></div>
   {busy==='file'?<small role="status">جارٍ رفع الملف…</small>:admin&&reply.trim()&&<small>يُرسل الرد أيضاً مع تغيير الحالة من الأزرار أعلاه.</small>}
  </div>
 </article>;
}
