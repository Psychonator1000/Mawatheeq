'use client';
import {useEffect,useState} from 'react';
import {toast} from 'sonner';
import {MonitorSmartphone} from 'lucide-react';
import {deviceRequest} from '@/lib/local-auth';
import type {Member} from '@/lib/office';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from './ui/dialog';
import {officeTime} from './office-shared';

// Full access only from the office (owner, 10 December 2026): each employee's main computer at an office's internet
// address; anywhere else his permissions for outside the office. Admins (the owner, the staff or settings power) are never
// limited. The server decides on every request (migration 20270122000000_device_access).
type Device={id:string;label:string;mobile:boolean;status:'main'|'other'|'retired';ip:string|null;firstIp:string|null;office:string|null;requestedAt:string|null;approvedAt:string|null;approvedBy:string|null;createdAt:string;lastSeen:string;user?:string};
type Office={id:string;name:string;ip:string|null;ipSeen:string|null;bridgeId:string|null;bridge:string|null};
type Overview={enforce:boolean;here:string|null;offices:Office[];bridges:{id:string;name:string;lastSeen:string|null}[];requests:Device[];addresses:{ip:string;lastSeen:string;people:string[]}[]};
const err=(e:unknown)=>{const m=(e as Error).message;return /غير متاحة|does not exist|Could not find/.test(m)?'هذه الميزة تحتاج تحديث قاعدة البيانات أولاً.':m};
const deviceName=(d:Device)=>d.label||(d.mobile?'هاتف':'جهاز');

/** The offices, the limit itself and the devices waiting for an admin: «المكاتب والأجهزة» on the staff page. */
export function OfficeDevices({owner,onClose,onCount}:{owner:boolean;onClose:()=>void;onCount?:(n:number)=>void}){
 const [o,setO]=useState<Overview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [draft,setDraft]=useState<{id?:string;name:string;ip:string;bridgeId:string}|null>(null);
 const load=()=>deviceRequest<Overview>('overview').then(v=>{setO(v);onCount?.(v.requests.length)},e=>setError(err(e)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{void load()},[]);
 async function act(action:string,data:Record<string,unknown>,done:string){setBusy(true);try{await deviceRequest(action,data);toast.success(done);await load()}catch(e){toast.error(err(e))}finally{setBusy(false)}}
 async function enforce(on:boolean){
  if(!window.confirm(on?'تفعيل الحصر الآن؟ كل موظف خارج المكتب أو على غير جهازه الرئيسي يرى صلاحيات «خارج المكتب» فقط (لا شيء ما لم تحددها له).':'إيقاف الحصر؟ يعود كل موظف إلى صلاحياته الكاملة من أي جهاز.'))return;
  await act('enforce',{on},on?'فُعّل الحصر.':'أُوقف الحصر.')}
 async function saveOffice(e:React.FormEvent){e.preventDefault();if(!draft)return;
  await act('save_office',{...(draft.id?{id:draft.id}:{}),name:draft.name,bridgeId:draft.bridgeId,...(draft.bridgeId&&!draft.ip?{}:{ip:draft.ip.trim()})},'حُفظ المكتب.');setDraft(null)}
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog devices-dialog">
  <DialogHeader><DialogTitle>المكاتب والأجهزة</DialogTitle><DialogDescription>الصلاحيات الكاملة لكل موظف على جهازه الرئيسي من شبكة أحد المكاتب فقط؛ وفي غير ذلك صلاحيات «خارج المكتب» التي تحددها له. المالك والمسؤولون يعملون كاملاً من أي مكان.</DialogDescription></DialogHeader>
  <div className="dialog-body">{error&&<p role="alert" className="form-error">{error}</p>}
  {o&&<>
   <section className="devices-block"><h3>الحصر</h3>
    <p className="subtitle">{o.enforce?'مفعّل: من هو خارج المكتب أو على غير جهازه الرئيسي يرى صلاحيات «خارج المكتب» فقط.':'غير مفعّل بعد: الأجهزة تُسجَّل الآن، ولا يُحصر أحد. حدد صلاحيات «خارج المكتب» لمن يحتاجها (من «تعديل الصلاحيات» ثم «خارج المكتب» عند كل موظف) ثم فعّله.'}</p>
    {owner?<button className="btn primary" disabled={busy} onClick={()=>void enforce(!o.enforce)}>{o.enforce?'إيقاف الحصر':'تفعيل الحصر'}</button>:<small className="muted">يفعّله ويوقفه المالك.</small>}</section>
   <section className="devices-block"><h3>المكاتب</h3>
    {o.offices.length?<table className="office-table devices-table"><thead><tr><th>المكتب</th><th>عنوان الإنترنت</th><th>يُتابَع من</th><th/></tr></thead><tbody>{o.offices.map(f=><tr key={f.id}>
     <td><b>{f.name}</b></td><td dir="ltr">{f.ip||'—'}{f.ipSeen&&<small> · {officeTime(f.ipSeen)}</small>}</td><td>{f.bridge?`برنامج ${f.bridge} (يتبع تغيّر العنوان)`:'كُتب يدوياً'}</td>
     <td className="devices-acts"><button className="btn" disabled={busy} onClick={()=>setDraft({id:f.id,name:f.name,ip:f.bridgeId?'':f.ip||'',bridgeId:f.bridgeId||''})}>تعديل</button><button className="btn" disabled={busy} onClick={()=>{if(window.confirm(`حذف ${f.name}؟ يصبح من فيه «خارج المكتب».`))void act('delete_office',{id:f.id},'حُذف المكتب.')}}>حذف</button></td></tr>)}</tbody></table>:<p className="muted">لا مكتب بعد.</p>}
    {!draft&&<button className="btn" disabled={busy} onClick={()=>setDraft({name:'',ip:'',bridgeId:''})}>إضافة مكتب</button>}
    {draft&&<form className="devices-form" onSubmit={e=>void saveOffice(e)}>
     <label className="field"><span>اسم المكتب</span><input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} maxLength={80} required placeholder="مكتب الإسكندرية"/></label>
     <label className="field"><span>يتبع عنوانه برنامج جهاز المكتب</span><select value={draft.bridgeId} onChange={e=>setDraft({...draft,bridgeId:e.target.value})}><option value="">لا (عنوان ثابت أدناه)</option>{o.bridges.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><small>البرنامج الذي يعمل طوال اليوم على جهاز في ذلك المكتب يُبقي عنوانه محدّثاً وحده.</small></label>
     <label className="field"><span>عنوان الإنترنت</span><input dir="ltr" value={draft.ip} onChange={e=>setDraft({...draft,ip:e.target.value})} placeholder={draft.bridgeId?'يُؤخذ من البرنامج':'مثل 94.129.198.224'}/>
      <span className="devices-picks">{o.here&&<button type="button" className="btn" onClick={()=>setDraft({...draft,ip:o.here||''})}>اتصالي الآن ({o.here})</button>}
       {o.addresses.map(a=><button type="button" key={a.ip} className="btn" title={'آخر استعمال '+officeTime(a.lastSeen)} onClick={()=>setDraft({...draft,ip:a.ip})}><span dir="ltr">{a.ip}</span> · {a.people.slice(0,3).join('، ')}{a.people.length>3?'…':''}</button>)}</span>
      <small>اختر اتصال موظف دخل من ذلك المكتب، أو اكتبه.</small></label>
     <div className="actions"><button className="btn primary" disabled={busy}>حفظ المكتب</button><button type="button" className="btn" onClick={()=>setDraft(null)}>إلغاء</button></div></form>}
   </section>
   <section className="devices-block"><h3>طلبات اعتماد جهاز رئيسي {o.requests.length>0&&<span className="nav-count alert">{o.requests.length}</span>}</h3>
    {o.requests.length?<table className="office-table devices-table"><tbody>{o.requests.map(d=><tr key={d.id}><td><b>{d.user}</b></td><td>{deviceName(d)}</td><td>{d.office||<span dir="ltr">{d.ip}</span>}</td><td>{d.requestedAt&&officeTime(d.requestedAt)}</td>
     <td className="devices-acts"><button className="btn primary" disabled={busy} onClick={()=>void act('approve',{id:d.id},`أصبح جهاز ${d.user} الرئيسي.`)}>اعتماده الرئيسي</button><button className="btn" disabled={busy} onClick={()=>void act('demote',{id:d.id},'رُفض الطلب.')}>رفض</button></td></tr>)}</tbody></table>:<p className="muted">لا طلبات.</p>}
   </section></>}
  </div></DialogContent></Dialog>;
}

/** One employee's devices and what he may do outside the office. */
export function StaffDevices({member,onClose}:{member:Member;onClose:()=>void}){
 const name=member.displayName||member.username;
 const [list,setList]=useState<Device[]|null>(null),[full,setFull]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=()=>deviceRequest<{devices:Device[];full:boolean}>('devices',{userId:member.id}).then(v=>{setList(v.devices);setFull(v.full)},e=>setError(err(e)));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(()=>{void load()},[member.id]);
 async function act(action:string,id:string,done:string){setBusy(true);try{await deviceRequest(action,{id});toast.success(done);await load()}catch(e){toast.error(err(e))}finally{setBusy(false)}}
 const status={main:'الجهاز الرئيسي',other:'جهاز آخر',retired:'مُلغى'} as const;
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog devices-dialog">
  <DialogHeader><DialogTitle className="person-title">أجهزته <span className="title-person"><b>{name}</b></span></DialogTitle><DialogDescription>صلاحياته الكاملة على جهازه الرئيسي من شبكة المكتب فقط؛ وفي غير ذلك (الهاتف، البيت، جهاز آخر) صلاحياته خارج المكتب.</DialogDescription></DialogHeader>
  <div className="dialog-body">{error&&<p role="alert" className="form-error">{error}</p>}
   {full&&<p className="subtitle">له صلاحية إدارة: يعمل كاملاً من أي جهاز ومكان.</p>}
   <section className="devices-block"><h3><MonitorSmartphone size={15} aria-hidden/> أجهزته</h3>
    {list&&(list.length?<table className="office-table devices-table"><thead><tr><th>الجهاز</th><th>الحالة</th><th>آخر اتصال</th><th>أول ظهور</th><th/></tr></thead><tbody>{list.map(d=><tr key={d.id}>
     <td><b>{deviceName(d)}</b>{d.requestedAt&&d.status!=='main'&&<small className="devices-asked"> · طلب اعتماده</small>}</td>
     <td><span className={'devices-chip '+d.status}>{status[d.status]}</span>{d.approvedBy&&d.status==='main'&&<small> · اعتمده {d.approvedBy}</small>}</td>
     <td>{d.office||<span dir="ltr">{d.ip||'—'}</span>}<small> · {officeTime(d.lastSeen)}</small></td><td>{officeTime(d.createdAt)}</td>
     <td className="devices-acts">{d.status!=='main'&&<button className="btn primary" disabled={busy} onClick={()=>{if(window.confirm(`جعل ${deviceName(d)} جهاز ${name} الرئيسي؟ يُلغى جهازه الرئيسي الحالي.`))void act('approve',d.id,'أصبح الجهاز الرئيسي.')}}>جعله الرئيسي</button>}
      {d.status==='main'&&<button className="btn" disabled={busy} onClick={()=>void act('demote',d.id,'لم يعد الجهاز الرئيسي.')}>ليس رئيسياً</button>}
      <button className="btn" disabled={busy} onClick={()=>{if(window.confirm(`إلغاء ${deviceName(d)}؟ يبقى عليه بصلاحيات خارج المكتب فقط.`))void act('remove',d.id,'أُلغي الجهاز.')}}>إلغاء</button></td></tr>)}</tbody></table>
     :<p className="muted">لم يدخل من أي جهاز منذ بدء التسجيل. أول جهاز كمبيوتر يدخل منه من شبكة المكتب يصبح جهازه الرئيسي وحده.</p>)}
   </section>
   <p className="subtitle">ما يراه خارج المكتب يُحدد من «تعديل الصلاحيات» ثم «خارج المكتب».</p>
  </div></DialogContent></Dialog>;
}
