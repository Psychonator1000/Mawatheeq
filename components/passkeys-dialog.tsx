// «مفاتيح الدخول» (owner, 23 November 2026: «can we add passkey feature in the app? so that we don't have to enter
// password each time … can't they do it through their phones as well?»): each person's passkeys, added from this device
// or a phone, and removed; and, for those who manage the staff, an employee's passkeys removed (a lost phone).
import {useCallback,useEffect,useState} from 'react';
import {Fingerprint,Smartphone,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from './ui/dialog';
import {addPasskey,deviceName,listPasskeys,passkeyReady,removeAllPasskeys,removePasskey,type Passkey} from '@/lib/passkeys';
import {officeTime} from './office-shared';

const when=(at:string|null)=>at?officeTime(at):'لم يُستعمل بعد';

export default function PasskeysDialog({onClose}:{onClose:()=>void}){
 const [keys,setKeys]=useState<Passkey[]|null>(null),[name,setName]=useState(deviceName),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(()=>listPasskeys().then(setKeys,e=>setError((e as Error).message)),[]);
 useEffect(()=>{void load()},[load]);
 // A device that can hold no passkey and reach no phone: Windows would only ask for a USB security key.
 const [can,setCan]=useState<{here:boolean;phone:boolean}|null>(null);
 useEffect(()=>{let live=true;void passkeyReady().then(c=>{if(live)setCan(c)});return()=>{live=false}},[]);
 const unable=!!can&&!can.here&&!can.phone;
 async function add(){setBusy(true);setError('');try{await addPasskey(name.trim()||deviceName());toast.success('أُضيف مفتاح المرور. سجّل دخولك به في المرة القادمة.');await load()}catch(e){if(!(e as {cancelled?:boolean}).cancelled)setError((e as Error).message)}finally{setBusy(false)}}
 async function remove(k:Passkey){if(!confirm(`إزالة مفتاح المرور «${k.name||'بلا اسم'}»؟ لن يعود يفتح حسابك.`))return;setBusy(true);setError('');try{await removePasskey(k.id);await load()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog passkeys-dialog">
  <DialogHeader><DialogTitle>مفاتيح الدخول</DialogTitle><DialogDescription>ادخل إلى مواثيق دون كلمة المرور: برمز PIN أو بصمة أو وجه هذا الجهاز، أو بهاتفك. تبقى كلمة المرور صالحة دائماً.</DialogDescription></DialogHeader>
  <section className="passkeys-add" aria-label="إضافة مفتاح مرور">
   <label className="field"><span>اسم المفتاح (ليعرفه في القائمة)</span><input value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
   <button type="button" className="btn primary" disabled={busy||unable} onClick={()=>void add()}><Fingerprint size={16}/> {busy?'جارٍ الإضافة…':'إضافة مفتاح مرور'}</button>
   {unable&&<p className="notice" role="status">لا يمكن إضافة مفتاح من هذا الجهاز: لم يُفعَّل فيه Windows Hello (رمز PIN أو بصمة) ولا Bluetooth للربط بالهاتف. فعّل رمز PIN من إعدادات Windows ← الحسابات ← خيارات تسجيل الدخول، أو افتح مواثيق على هاتفك وأضف المفتاح منه.</p>}
   <ul className="passkeys-how">
    <li><Fingerprint size={14} aria-hidden/> <span><b>هذا الجهاز:</b> يطلب Windows رمز PIN أو البصمة أو الوجه (Windows Hello).</span></li>
    <li><Smartphone size={14} aria-hidden/> <span><b>هاتفك:</b> اختر «استخدام هاتف أو جهاز لوحي» وامسح رمز QR بكاميرا الهاتف (يلزم تشغيل Bluetooth في الجهاز)، أو افتح مواثيق على الهاتف نفسه وأضف المفتاح منه.</span></li>
   </ul>
  </section>
  {error&&<p className="notice" role="alert">{error}</p>}
  <h3 className="passkeys-title">مفاتيحك{keys?` (${keys.length})`:''}</h3>
  {!keys?<p className="muted" role="status">جارٍ التحميل…</p>:!keys.length?<p className="muted">لا مفاتيح بعد. أضف مفتاحاً لهذا الجهاز أو لهاتفك.</p>:
   <ul className="passkeys-list" aria-label="مفاتيح الدخول">{keys.map(k=><li key={k.id}><Fingerprint size={16} aria-hidden/><span><b>{k.name||'بلا اسم'}</b><small>أُضيف {officeTime(k.createdAt)} · آخر دخول: {when(k.lastUsed)}</small></span>
    <button type="button" className="icon-btn" disabled={busy} aria-label={'إزالة '+(k.name||'مفتاح المرور')} onClick={()=>void remove(k)}><Trash2 size={15}/></button></li>)}</ul>}
 </DialogContent></Dialog>;
}

/** An employee's passkeys in their account's password step, to remove them all (a lost or changed phone). */
export function StaffPasskeys({userId,name}:{userId:string;name:string}){
 const [count,setCount]=useState<number|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;listPasskeys(userId).then(k=>{if(live)setCount(k.length)},()=>{if(live)setCount(null)});return()=>{live=false}},[userId]);
 if(!count)return null;
 return <p className="passkeys-staff"><Fingerprint size={15} aria-hidden/> <span>لدى {name} {count===1?'مفتاح دخول واحد':`${count} مفاتيح دخول`}.</span>
  <button type="button" className="btn" disabled={busy} onClick={()=>{if(!confirm(`إزالة كل مفاتيح دخول ${name}؟ يدخل بعدها بكلمة المرور فقط حتى يضيف مفتاحاً جديداً.`))return;setBusy(true);removeAllPasskeys(userId).then(()=>{setCount(0);toast.success('أُزيلت مفاتيح الدخول.')},e=>toast.error((e as Error).message)).finally(()=>setBusy(false))}}>إزالة مفاتيح الدخول</button></p>;
}
