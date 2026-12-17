// «الإعلانات» (owner, 16 December 2026: the office's management wants announcements «in a strip line»; «announcement
// makers are admins only»): one line across the top of every page with the newest announcement not read yet, «+2» when
// there are more, and «اطلعت» to hide it for this person. An urgent one stays its first day even once read. The whole
// list (read ones too) opens from the strip or from the account menu; admins write, change and remove them there and
// see who has read each. Server: supabase/migrations/20270131000000_announcements.sql.
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AlertTriangle,Check,Info,Megaphone,Pencil,Plus,Trash2,Users,X} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from './ui/dialog';
import {announcementRequest} from '@/lib/local-auth';
import {LIVE_EVENT,pollEvery,userIdle} from '@/lib/live';
import DatePicker from './date-picker';
import {LEVELS,OPEN_ANNOUNCEMENTS,stripItems,type Person,type Announcement,type AnnouncementFeed,type AnnouncementLevel,type Readers} from '@/lib/announcements';
import {officeTime} from './office-shared';

const ICON:Record<AnnouncementLevel,typeof Info>={urgent:AlertTriangle,warning:Megaphone,notice:Info};

export default function AnnouncementStrip(){
 const [feed,setFeed]=useState<AnnouncementFeed|null>(null),[open,setOpen]=useState(false);
 const load=useCallback(async()=>{try{setFeed(await announcementRequest<AnnouncementFeed>('active'))}catch{/* A client account, or offline: no strip. */}},[]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look at the server, then on news and on a timer
  void load();
  let timer:ReturnType<typeof setTimeout>;
  const tick=()=>{timer=setTimeout(()=>{if(!userIdle()&&document.visibilityState==='visible')void load();tick()},pollEvery(60000,300000))};tick();
  const show=()=>setOpen(true);
  addEventListener(LIVE_EVENT.announcements,load);addEventListener('focus',load);addEventListener(OPEN_ANNOUNCEMENTS,show);
  return()=>{clearTimeout(timer);removeEventListener(LIVE_EVENT.announcements,load);removeEventListener('focus',load);removeEventListener(OPEN_ANNOUNCEMENTS,show)};
 },[load]);
 const shown=stripItems(feed?.items||[]),top=shown[0],hasTop=!!top;
 // The compact pages give the strip its height (compact.css «--ann-h»), so nothing scrolls because of it.
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const root=document.documentElement,el=ref.current;
  if(!el){root.style.removeProperty('--ann-h');return}
  const fit=()=>root.style.setProperty('--ann-h',el.offsetHeight+'px');fit();
  const ro=new ResizeObserver(fit);ro.observe(el);return()=>{ro.disconnect();root.style.removeProperty('--ann-h')};
 },[hasTop]);
 // A news ticker (owner, 16 December 2026: «like a tv newscast …»; 17 December: «flip the scroll»): the text comes in
 // from the left edge, leaves by the right, and comes in again, at the same speed whatever its length. It runs on
 // slow computers too (owner, 17 December 2026: «doesn't move»: the light mode had stopped it); still only when the
 // person turns motion off in «المظهر والحركة»; paused under the mouse.
 const tickBox=useRef<HTMLSpanElement>(null),tickText=useRef<HTMLSpanElement>(null),topBody=top?.body;
 useLayoutEffect(()=>{const box=tickBox.current,text=tickText.current;if(!box||!text)return;
  const fit=()=>{const cw=box.clientWidth,tw=text.scrollWidth;box.style.setProperty('--cw',cw+'px');box.style.setProperty('--tw',tw+'px');box.style.setProperty('--ann-dur',Math.max(8,(cw+tw)/70)+'s')};
  fit();const ro=new ResizeObserver(fit);ro.observe(box);ro.observe(text);return()=>ro.disconnect();
 },[topBody]);
 async function read(a:Announcement){
  setFeed(f=>f&&{...f,items:f.items.map(x=>x.id===a.id?{...x,readAt:new Date().toISOString()}:x)});
  try{await announcementRequest('read',{id:a.id})}catch(e){toast.error((e as Error).message);void load()}
 }
 const Icon=top?ICON[top.level]:Info,readTop=!!top?.readAt;
 return <>
  {top&&<div ref={ref} className={'ann-strip lvl-'+top.level} role={top.level==='urgent'?'alert':'status'}>
   <Icon size={16} aria-hidden/><b className="ann-level">{LEVELS[top.level].label}</b>
   <span className="ann-body" ref={tickBox} title={top.body}><span className="ann-track" ref={tickText}>{top.body}</span></span>
   {shown.length>1&&<button type="button" className="ann-more" onClick={()=>setOpen(true)} aria-label={`${shown.length-1} إعلانات أخرى`}>+{shown.length-1}</button>}
   <span className="ann-actions">
    {readTop?<span className="ann-done"><Check size={14} aria-hidden/> اطلعت</span>:<button type="button" className="btn" onClick={()=>void read(top)}><Check size={14}/> اطلعت</button>}
    <button type="button" className="btn ghost" onClick={()=>setOpen(true)}>كل الإعلانات</button>
   </span>
  </div>}
  {open&&feed&&<AnnouncementsDialog feed={feed} onRead={read} onChanged={load} onClose={()=>setOpen(false)}/>}
 </>;
}

function AnnouncementsDialog({feed,onRead,onChanged,onClose}:{feed:AnnouncementFeed;onRead:(a:Announcement)=>Promise<void>;onChanged:()=>Promise<void>;onClose:()=>void}){
 const blank={id:'',level:'notice' as AnnouncementLevel,body:'',endsOn:'',people:null as string[]|null};
 // Everyone it can be sent to, once the form opens, to choose from (owner, 16 December 2026: «which specific person»).
 const [everyone,setEveryone]=useState<Person[]|null>(null),[find,setFind]=useState('');
 const [form,setForm]=useState<typeof blank|null>(null),[busy,setBusy]=useState(false),[readers,setReaders]=useState<{id:string;r:Readers}|null>(null);
 useEffect(()=>{if(form&&!everyone)announcementRequest<Person[]>('people').then(setEveryone,e=>toast.error((e as Error).message))},[form,everyone]);
 async function save(){if(!form)return;if(form.people&&!form.people.length){toast.error('اختر شخصاً واحداً على الأقل، أو «الجميع».');return}setBusy(true);
  try{await announcementRequest('save',{...form,body:form.body.trim()});toast.success(form.id?'حُفظ الإعلان.':form.people?'نُشر الإعلان لمن اخترتهم.':'نُشر الإعلان للجميع.');setForm(null);await onChanged()}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function remove(a:Announcement){if(!confirm('إزالة هذا الإعلان من عند الجميع؟'))return;setBusy(true);
  try{await announcementRequest('remove',{id:a.id});toast.success('أُزيل الإعلان.');await onChanged()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function who(a:Announcement){if(readers?.id===a.id){setReaders(null);return}
  try{setReaders({id:a.id,r:await announcementRequest<Readers>('readers',{id:a.id})})}catch(e){toast.error((e as Error).message)}}
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog announcements-dialog">
  <DialogHeader><DialogTitle>الإعلانات</DialogTitle><DialogDescription>{feed.canManage?'تبقى في الشريط أعلى الصفحة حتى يزيلها من نشرها أو ينتهي تاريخها؛ «اطلعت» تسجل من رآها. يكتبها المسؤولون فقط، ويعدّل كل إعلان ويزيله من نشره.':'إعلانات المكتب الجارية. اضغط «اطلعت» بعد قراءة كل إعلان.'}</DialogDescription></DialogHeader>
  {feed.canManage&&(form?<form className="ann-form" onSubmit={e=>{e.preventDefault();void save()}}>
   <div className="ann-levels" role="radiogroup" aria-label="درجة الإعلان">{(Object.keys(LEVELS) as AnnouncementLevel[]).map(l=>
    <button key={l} type="button" role="radio" aria-checked={form.level===l} title={LEVELS[l].hint} className={'btn ann-level-pick lvl-'+l+(form.level===l?' on':'')} onClick={()=>setForm({...form,level:l})}>{LEVELS[l].label}</button>)}</div>
   <label>نص الإعلان<textarea value={form.body} maxLength={300} rows={2} autoFocus onChange={e=>setForm({...form,body:e.target.value})} placeholder="مثال: المكتب مغلق يوم الخميس بمناسبة العطلة الرسمية"/></label>
   <DatePicker label="ينتهي في (اختياري)" value={form.endsOn} onChange={v=>setForm({...form,endsOn:v})}/>
   <div className="ann-to"><span>إلى</span><div className="view-switch" role="radiogroup" aria-label="إلى">
    <button type="button" role="radio" aria-checked={!form.people} className={'btn'+(!form.people?' primary':'')} onClick={()=>setForm({...form,people:null})}>الجميع</button>
    <button type="button" role="radio" aria-checked={!!form.people} className={'btn'+(form.people?' primary':'')} onClick={()=>setForm({...form,people:form.people||[]})}>أشخاص محددون{form.people?.length?` (${form.people.length})`:''}</button></div></div>
   {form.people&&<div className="ann-people"><input type="search" placeholder="ابحث بالاسم" aria-label="ابحث عن شخص" value={find} onChange={e=>setFind(e.target.value)}/>
    {!everyone?<small className="muted">جارٍ التحميل…</small>:<ul>{everyone.filter(p=>!find.trim()||p.name.includes(find.trim())).map(p=>{const on=form.people!.includes(p.id);return <li key={p.id}><label>
     <input type="checkbox" checked={on} onChange={()=>setForm({...form,people:on?form.people!.filter(x=>x!==p.id):[...form.people!,p.id]})}/> {p.name}</label></li>})}</ul>}</div>}
   <small className="muted">{form.body.trim().length}/300{form.id?' · تعديل النص يُظهره من جديد للجميع.':''}</small>
   <div className="ann-form-actions"><button type="submit" className="btn primary" disabled={busy||!form.body.trim()}>{form.id?'حفظ':form.people?'نشر لمن اخترتهم':'نشر للجميع'}</button><button type="button" className="btn" disabled={busy} onClick={()=>setForm(null)}>إلغاء</button></div>
  </form>:<button type="button" className="btn primary ann-new" onClick={()=>setForm(blank)}><Plus size={15}/> إعلان جديد</button>)}
  {!feed.items.length?<p className="muted ann-empty">لا إعلانات جارية.</p>:<ul className="ann-list">{feed.items.map(a=>{const Icon=ICON[a.level];return <li key={a.id} className={'lvl-'+a.level}>
   <div className="ann-row"><Icon size={15} aria-hidden/><b className="ann-level">{LEVELS[a.level].label}</b><span className="ann-text">{a.body}</span></div>
   <div className="ann-meta"><small className="muted">{a.by} · {officeTime(a.updatedAt)}{a.endsOn?' · حتى '+a.endsOn:''}{feed.canManage&&a.people?' · إلى: '+a.people.map(p=>p.name).join('، '):''}</small>
    <span className="ann-row-actions">{feed.canManage&&a.audience!=null&&<button type="button" className="ann-count" title="من قرأه" onClick={()=>void who(a)}>اطلع {a.readCount} من {a.audience}</button>}{a.forMe===false?null:a.readAt?<span className="ann-done"><Check size={13} aria-hidden/> اطلعت</span>:<button type="button" className="btn" disabled={busy} onClick={()=>void onRead(a)}><Check size={13}/> اطلعت</button>}
     {feed.canManage&&<><button type="button" className="icon-btn" title="من قرأه" aria-label="من قرأه" onClick={()=>void who(a)}><Users size={15}/></button>
      {a.canChange&&<><button type="button" className="icon-btn" title="تعديل" aria-label="تعديل" disabled={busy} onClick={()=>setForm({id:a.id,level:a.level,body:a.body,endsOn:a.endsOn||'',people:a.people?a.people.map(p=>p.id):null})}><Pencil size={15}/></button>
      <button type="button" className="icon-btn" title="إزالة" aria-label="إزالة" disabled={busy} onClick={()=>void remove(a)}><Trash2 size={15}/></button></>}</>}</span></div>
   {readers?.id===a.id&&<div className="ann-readers"><button type="button" className="icon-btn" aria-label="إغلاق" onClick={()=>setReaders(null)}><X size={14}/></button>
    <p><b>اطلع ({readers.r.read.length}):</b>{readers.r.read.length?'':' لا أحد بعد'}</p>{readers.r.read.length>0&&<ul className="ann-read-list">{readers.r.read.map(x=><li key={x.name+x.at}><span>{x.name}</span><small className="muted">{officeTime(x.at)}</small></li>)}</ul>}
    <p><b>لم يطلع بعد ({readers.r.unread.length}):</b> {readers.r.unread.join('، ')||'الجميع اطلع'}</p></div>}
  </li>})}</ul>}
 </DialogContent></Dialog>;
}
