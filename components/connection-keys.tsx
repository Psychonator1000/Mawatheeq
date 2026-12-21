// «مفاتيح الربط» (owner, 21 December 2026: tools outside the app read the office folders and make collection files with no
// one signed in): the office's owners make a key with only the permissions ticked, see its secret once, and switch it off.
// Each key acts as its own limited account. Server: supabase/migrations/20270204000000_connection_keys.sql.
import {useEffect,useState} from 'react';
import {Copy,KeyRound,LoaderCircle,Plus,Power} from 'lucide-react';
import {toast} from 'sonner';
import {connectionRequest} from '@/lib/local-auth';
import {officeTime} from './office-shared';

type Key={id:string;name:string;scopes:string[];createdAt:string;lastUsedAt:string|null;revokedAt:string|null;by:string};
const SCOPES:[string,string,string][]=[
 ['files.read','قراءة مجلدات الملفات','يقرأ الوارد والمسح اليومي وملفات القضايا وأوامر الأداء عبر جهاز المكتب، ولا يغيّر فيها شيئاً'],
 ['collections.write','إنشاء ملفات التحصيل وإكمالها','ينشئ ملفات تحصيل جديدة ويكمل بياناتها، ولا يحذف ولا يؤرشف'],
];

export default function ConnectionKeys(){
 const [keys,setKeys]=useState<Key[]|null>(null),[name,setName]=useState(''),[scopes,setScopes]=useState<string[]>(['files.read','collections.write']);
 const [busy,setBusy]=useState(''),[fresh,setFresh]=useState<{name:string;key:string}|null>(null);
 const load=()=>connectionRequest<Key[]>('list').then(setKeys,e=>{setKeys([]);toast.error((e as Error).message)});
 useEffect(()=>{void load()},[]);
 async function create(){setBusy('new');
  try{const r=await connectionRequest<{id:string;key:string}>('create',{name,scopes});setFresh({name:name.trim(),key:r.key});setName('');await load()}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 async function revoke(k:Key){if(!confirm(`إيقاف المفتاح «${k.name}»؟ يتوقف عن العمل فوراً ولا يعود.`))return;setBusy(k.id);
  try{await connectionRequest('revoke',{id:k.id});toast.success('أُوقف المفتاح.');await load()}catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 return <div className="connection-keys">
  <section className="panel"><div className="panel-head"><h2><KeyRound size={17}/> مفتاح ربط جديد</h2></div>
   <p className="panel-note">يتيح المفتاح لأداة خارج التطبيق أن تعمل دون أن يسجل أحد الدخول، بما تختاره هنا فقط. يعمل كحساب خاص به يظهر في قائمة الفريق، ويُسجل ما يفعله باسمه.</p>
   <form className="key-form" onSubmit={e=>{e.preventDefault();void create()}}>
    <label className="field"><span>اسم المفتاح</span><input value={name} onChange={e=>setName(e.target.value)} maxLength={60} placeholder="مثال: مساعد المكتب"/></label>
    <fieldset className="key-scopes"><legend>المسموح به</legend>{SCOPES.map(([id,label,hint])=><label key={id} className="checkbox-line"><input type="checkbox" checked={scopes.includes(id)} onChange={e=>setScopes(s=>e.target.checked?[...s,id]:s.filter(x=>x!==id))}/> <span><b>{label}</b><small className="muted">{hint}</small></span></label>)}</fieldset>
    <button type="submit" className="btn primary" disabled={!!busy||name.trim().length<2||!scopes.length}>{busy==='new'?<LoaderCircle className="spin" size={15}/>:<Plus size={15}/>} إنشاء المفتاح</button>
   </form>
   {fresh&&<div className="key-fresh" role="status"><p><b>مفتاح «{fresh.name}»:</b> انسخه الآن واحفظه في المكان الذي سيُستعمل فيه. لن يظهر مرة أخرى.</p>
    <div className="key-value"><code dir="ltr">{fresh.key}</code><button type="button" className="btn" onClick={()=>{void navigator.clipboard.writeText(fresh.key).then(()=>toast.success('نُسخ المفتاح.'))}}><Copy size={14}/> نسخ</button></div>
    <p className="muted">لا ترسله في المحادثات ولا البريد؛ ضعه في خانة الإعدادات الآمنة للأداة. إن ضاع، أوقفه وأنشئ غيره.</p>
    <button type="button" className="btn" onClick={()=>setFresh(null)}>تم</button></div>}
  </section>
  <section className="panel"><div className="panel-head"><h2>المفاتيح</h2></div>
   {!keys?<p role="status">جارٍ التحميل…</p>:!keys.length?<p className="muted">لا مفاتيح بعد.</p>:<div className="table-wrap"><table className="office-table"><thead><tr><th>الاسم</th><th>المسموح به</th><th>أنشأه</th><th>آخر استعمال</th><th>الحالة</th><th/></tr></thead><tbody>
    {keys.map(k=><tr key={k.id}><td><b>{k.name}</b></td><td>{k.scopes.map(s=>SCOPES.find(x=>x[0]===s)?.[1]||s).join('، ')}</td><td>{k.by} · {officeTime(k.createdAt)}</td><td>{k.lastUsedAt?officeTime(k.lastUsedAt):'—'}</td>
     <td>{k.revokedAt?<small className="muted">أُوقف {officeTime(k.revokedAt)}</small>:<span className="tag">يعمل</span>}</td>
     <td>{!k.revokedAt&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void revoke(k)}>{busy===k.id?<LoaderCircle className="spin" size={14}/>:<Power size={14}/>} إيقاف</button>}</td></tr>)}
   </tbody></table></div>}
  </section>
 </div>;
}
