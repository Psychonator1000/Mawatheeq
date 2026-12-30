// «تنبيهات الهاتف» (owner, 30 December 2026: «Fix, then build both», as drawn): the switch of this phone, the four kinds each
// with its own, and the hour of the two that have one. On a phone it is a page over the open one, on a computer a window.
import {useCallback,useEffect,useId,useState,type ReactNode} from 'react';
import {Dialog} from 'radix-ui';
import {Bell,Share,Smartphone,SquarePlus,X} from 'lucide-react';
import {toast} from 'sonner';
import {alertsAble,chooseAlerts,readAlerts,removePhone,tryAlert,turnOff,turnOn,type AlertChoices,type PhoneAlerts} from '@/lib/phone-alerts';
import {cachedUser} from '@/lib/boot-cache';
import {useBack} from '@/lib/back';
import {usePhone} from '@/lib/use-look';
import {CLOSE_MENU,useDesk,useDress} from './desk/dress';

const clock=(t:string)=>{const h=Number(t.slice(0,2));return `${(h+11)%12+1}:${t.slice(3,5)} ${h<12?'ص':'م'}`};
/** The hours offered: from the end of the office's day for a sitting without a result, the evening for tomorrow's. */
const HOURS={tomorrowAt:['17:00','18:00','19:00','20:00','21:00','22:00'],unrecordedAt:['13:00','14:00','15:00','16:00','17:00','18:00','20:00']};
type Kind='tomorrow'|'unrecorded'|'assigned'|'deadline';
const KINDS:{id:Kind;title:string;line:string;at?:keyof typeof HOURS}[]=[
 {id:'tomorrow',title:'جلسات الغد',line:'كل مساء: عددها ومكان أولها',at:'tomorrowAt'},
 {id:'unrecorded',title:'جلسة بلا نتيجة',line:'بعد نهاية الدوام في يوم الجلسة',at:'unrecordedAt'},
 {id:'assigned',title:'أُسندت إليك جلسة أو مهمة',line:'فور إسنادها'},
 {id:'deadline',title:'مهلة طعن تقترب',line:'قبل 10 أيام، ثم 5، ثم يوم'},
];

function Row({title,line,on,disabled,onTurn,children}:{title:string;line?:string;on:boolean;disabled?:boolean;onTurn:(on:boolean)=>void;children?:ReactNode}){
 const id=useId();
 return <div className="pa-row"><span className="pa-what"><b id={id}>{title}</b>{line&&<small>{line}</small>}</span>{children}
  <button type="button" role="switch" className="pa-switch" aria-checked={on} aria-labelledby={id} disabled={disabled} onClick={()=>onTurn(!on)}><i/></button></div>;
}

export default function PhoneAlertsDialog({onClose}:{onClose:()=>void}){
 const [state,setState]=useState<PhoneAlerts|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[able,setAble]=useState(alertsAble),dress=useDress('frame'),shade=useDress('shade');
 // On a phone the red bar stays at the foot, as under every page, and its buttons lead out of this one.
 const desk=useDesk(),phone=usePhone(),[strip]=useState(()=>document.querySelector('.dk-bar .dk-strip')),page=phone&&desk&&!!strip,[foot,setFoot]=useState(0);
 useEffect(()=>{if(!page)return;dispatchEvent(new Event(CLOSE_MENU));const fit=()=>setFoot(Math.max(0,innerHeight-strip!.getBoundingClientRect().top));fit();addEventListener('resize',fit);return()=>removeEventListener('resize',fit)},[page,strip]);
 useBack('phone-alerts','1',v=>{if(!v)onClose()},true);
 const load=useCallback(()=>readAlerts().then(setState,e=>setError((e as Error).message)),[]);
 useEffect(()=>{void load()},[load]);
 async function run(job:()=>Promise<PhoneAlerts>){setBusy(true);setError('');try{setState(await job())}catch(e){setError((e as Error).message)}finally{setBusy(false);setAble(alertsAble())}}
 // The switch answers the press at once; the server's word follows, and a failure puts it back.
 async function choose(c:Partial<AlertChoices>){if(!state)return;const was=state;setState({...was,choices:{...was.choices,...c}});setError('');try{setState(await chooseAlerts(c))}catch(e){setState(was);setError((e as Error).message)}}
 const here=!!state?.here&&able==='ready',others=(state?.devices||[]).filter(d=>!d.here||able==='desk'),off=!here&&!others.length;
 return <Dialog.Root open modal={!page} onOpenChange={v=>{if(!v&&!busy)onClose()}}><Dialog.Portal><Dialog.Overlay className={'cd-veil pa-veil '+shade}/>
  <Dialog.Content className={'pa '+dress} style={page?{bottom:foot}:undefined} dir="rtl" onFocusOutside={e=>{if(page)e.preventDefault()}} onPointerDownOutside={e=>{if((e.target as HTMLElement).closest('[data-sonner-toaster]'))e.preventDefault()}}>
   <header><div><Dialog.Title>تنبيهات الهاتف</Dialog.Title><Dialog.Description>{able==='desk'?'تصل إلى هاتفك والتطبيق مغلق.':'تصل إلى هذا الهاتف والتطبيق مغلق.'}</Dialog.Description></div>
    <Dialog.Close className="pa-close" aria-label="إغلاق" disabled={busy}><X size={19}/></Dialog.Close></header>
   {error&&<p className="pa-error" role="alert">{error}</p>}
   {!state?!error&&<p className="pa-note" role="status">جارٍ التحميل…</p>:<>
    {able==='ready'&&<section className="pa-card"><Row title="التنبيهات على هذا الهاتف" on={here} disabled={busy} onTurn={on=>void run(()=>on?turnOn(cachedUser()?.id||'',state.key):turnOff())}/></section>}
    {able==='install'&&<section className="pa-card pa-how"><b>على iPhone أضف مواثيق إلى الشاشة الرئيسية أولاً</b><ol>
     <li><Share size={18} aria-hidden/><span>اضغط زر المشاركة في المتصفح.</span></li>
     <li><SquarePlus size={18} aria-hidden/><span>اختر «إضافة إلى الشاشة الرئيسية».</span></li>
     <li><Bell size={18} aria-hidden/><span>افتح مواثيق من أيقونتها، ثم شغّل التنبيهات من هذه الصفحة.</span></li></ol></section>}
    {able==='blocked'&&<section className="pa-card pa-how"><b>التنبيهات محظورة على هذا الهاتف</b><p>اسمح بإشعارات مواثيق من إعدادات الهاتف أو المتصفح، ثم افتح هذه الصفحة من جديد.</p></section>}
    {able==='old'&&<section className="pa-card pa-how"><b>هذا المتصفح لا يدعم التنبيهات</b><p>حدّث نظام الهاتف، أو افتح مواثيق في متصفح Chrome أو Safari.</p></section>}
    {able==='desk'&&off&&<section className="pa-card pa-how"><b>لتشغيلها افتح مواثيق على هاتفك</b><p>ثم «تنبيهات الهاتف» من قائمة حسابك.</p></section>}
    <section className={'pa-card'+(off?' pa-off':'')} aria-label="أنواع التنبيهات">{KINDS.map(k=><Row key={k.id} title={k.title} line={k.line} on={state.choices[k.id]} disabled={busy||off} onTurn={on=>void choose({[k.id]:on})}>
     {k.at&&<label className="pa-time"><span aria-hidden>{clock(state.choices[k.at])}</span><select aria-label={'وقت '+k.title} value={state.choices[k.at]} disabled={busy||off||!state.choices[k.id]} onChange={e=>void choose({[k.at!]:e.target.value})}>
      {[...new Set([...HOURS[k.at],state.choices[k.at]])].sort().map(t=><option key={t} value={t}>{clock(t)}</option>)}</select></label>}</Row>)}</section>
    <p className="pa-note">على الشاشة المقفلة يظهر رقم القضية فقط، دون أسماء الموكلين.</p>
    {here&&<button type="button" className="pa-try" disabled={busy} onClick={()=>void run(async()=>{const s=await tryAlert();toast.success('أُرسل تنبيه تجربة إلى هذا الهاتف.');return s})}>جرّب التنبيه</button>}
    {!!others.length&&<section className="pa-card" aria-label="هواتفك">{others.map(d=><div className="pa-row" key={d.id}><Smartphone size={18} aria-hidden/><span className="pa-what"><b>{d.name||'هاتف'}</b><small>تصل إليه التنبيهات</small></span>
     <button type="button" className="pa-stop" disabled={busy} onClick={()=>void run(()=>removePhone(d.id))}>إيقاف</button></div>)}</section>}
   </>}
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
