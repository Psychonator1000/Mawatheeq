import {Suspense,lazy,useEffect,useRef,useState} from 'react';
import {Mail} from 'lucide-react';
import {toast} from 'sonner';
import {OPEN_MAIL_EVENT,openMail,personOf,useMailAvailable,useMailCounts} from '@/lib/mail';

const MailPage=lazy(()=>import('./mail-page'));

/** The envelope in every header, the workspace chooser's too: it opens the person's mail over the page that is showing, as the
 * chat's button does (owner, 23 December 2026: «make it open like the chat one by default without tying it to a workspace»). */
export default function MailBell(){
 const ok=useMailAvailable(),counts=useMailCounts(ok),[open,setOpen]=useState<{id:string;at:number}|null>(null);
 useEffect(()=>{const on=(e:Event)=>setOpen({id:(e as CustomEvent<{id?:string}>).detail?.id||'',at:Date.now()});addEventListener(OPEN_MAIL_EVENT,on);return()=>removeEventListener(OPEN_MAIL_EVENT,on)},[]);
 // A toast for mail that arrives while the app is open (not for what was already waiting).
 const seen=useRef<Set<string>|null>(null);
 useEffect(()=>{if(!counts)return;const ids=new Set(counts.latest.map(l=>l.id));
  if(seen.current){const fresh=counts.latest.filter(l=>!seen.current!.has(l.id));if(fresh.length===1)toast('بريد جديد',{description:`${personOf(fresh[0])}: ${fresh[0].subject||'(بلا عنوان)'}`,action:{label:'فتح',onClick:()=>openMail(fresh[0].id)}});
   else if(fresh.length>1)toast(`${fresh.length} رسائل جديدة`,{action:{label:'فتح',onClick:()=>openMail()}});}
  seen.current=ids},[counts]);
 if(!ok)return null;
 const total=counts?.total||0,errors=counts?.errors||[];
 return <><button type="button" className="icon-btn notice-trigger mail-trigger" title={errors.length?'تعذر جلب '+errors.map(e=>e.address).join('، '):'البريد'} aria-label={total?`البريد: ${total} غير مقروءة`:'البريد'} onClick={()=>openMail()}><Mail/>{total>0&&<span key={'mail-'+total} className="notice-count mail-count" aria-hidden="true">{total>99?'99+':total}</span>}{!total&&errors.length>0&&<span className="mail-warn" aria-hidden="true">!</span>}</button>
  {open&&<Suspense fallback={null}><MailPage key={open.at} focusId={open.id} onClose={()=>setOpen(null)}/></Suspense>}</>;
}
