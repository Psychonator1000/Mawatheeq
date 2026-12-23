import {useState} from 'react';
import {ArrowRight,Pause,Pencil,Play,Plug,Plus,RefreshCw,Search,Trash2,Users,X} from 'lucide-react';
import {toast} from 'sonner';
import {mailRequest} from '@/lib/local-auth';
import {MAIL_WORKSPACES,PROVIDERS,hostName,isAddress,providerOf,serversFor,mailFunction,mailChanged,type MailAccount,type MailContext,type MailWorkspace,type Provider} from '@/lib/mail';
import {Field} from '../shared';
import {OfficeSelect} from '../office-shared';
import Needs from '../needs';
import {normalizeSearch} from '@/lib/case-browse';
import {formatDate} from '@/lib/domain';

const fail=(e:unknown)=>toast.error((e as Error).message);
const initialOf=(name:string)=>name.replace(/^ا[/.]\s*/,'').slice(0,1);
const ago=(iso:string|null)=>iso?new Date(iso).toLocaleString('ar-KW',{dateStyle:'short',timeStyle:'short'}):'لم يُجلب بعد';
type Edit=Partial<MailAccount>&{workspace:MailWorkspace|'';ownerId:string;provider:Provider;address:string;password:string};

/** The mail's setup inside the mail window itself, never a window over it (owner, 23 December 2026: «the setup menu should be in
 * the chat not a separate window»): the mailboxes down the side (all for the administrator, one's own for others), and the chosen
 * one on the page beside them, with the people added to read it. */
export default function MailSettings({ctx,onBack,onClose,onChanged}:{ctx:MailContext;onBack:()=>void;onClose:()=>void;onChanged:()=>Promise<unknown>|void}){
 const [picked,setPicked]=useState(''),[editing,setEditing]=useState(false),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState('');
 const mine=ctx.admin?ctx.accounts:ctx.accounts.filter(a=>a.ownerId===ctx.me);
 const box=picked==='new'?undefined:mine.find(a=>a.id===picked)||mine[0],name=ctx.admin?'إعدادات البريد':'بريدي',connect=ctx.admin?'ربط بريد':'ربط بريدي';
 const pick=(id:string)=>{setPicked(id);setEditing(false);setConfirm('')};
 const act=(id:string,fn:()=>Promise<unknown>,done:string)=>{setBusy(id);fn().then(()=>{toast.success(done);mailChanged();return onChanged()},fail).finally(()=>setBusy(''))};
 const whose=(a:MailAccount)=>a.ownerId?a.ownerName:a.workspace?'مشترك لقسم '+MAIL_WORKSPACES[a.workspace]:'مشترك لمن أُضيف إليه';
 return <>
  <aside className="mailroom-side"><header><button type="button" className="asst-icon" aria-label="رجوع إلى البريد" title="رجوع إلى البريد" onClick={onBack}><ArrowRight size={16}/></button><b>{name}</b><span/><button type="button" className="asst-icon" aria-label="إغلاق البريد" title="إغلاق البريد" onClick={onClose}><X size={16}/></button></header>
   <button type="button" className="mailroom-new" onClick={()=>pick('new')}><Plus size={15}/> {connect}</button>
   {mine.length>0&&<div className="mail-list" role="list" aria-label="صناديق البريد">{mine.map(a=><button key={a.id} role="listitem" className={'mail-row'+(box?.id===a.id?' active':'')} onClick={()=>pick(a.id)}>
    <span className="mail-row-top"><b dir="ltr">{a.address}</b></span><span className="mail-snippet">{whose(a)}{a.label&&' · '+a.label}</span>
    <span className="mail-tags">{a.lastError&&<i>تعذر الجلب</i>}{!a.active&&<i>موقوف</i>}{!a.canSend&&<i>عرض فقط</i>}{!!a.members?.length&&<i><Users size={11}/> {a.members.length}</i>}{!!a.handedTo?.length&&<i>مع تسليم العمل</i>}</span></button>)}</div>}
  </aside>
  <main className={'mailroom-canvas'+(picked||editing?' setup-open':'')}>{!box?<BoxEditor key="new" ctx={ctx} title={connect} initial={{workspace:'',ownerId:ctx.me,provider:'custom',address:'',displayName:'',label:'',username:'',password:'',imapHost:'',imapPort:993,imapSecurity:'ssl',smtpHost:'',smtpPort:465,sinceDays:30,markSeen:true}} onClose={mine.length?()=>pick(''):onBack} onSaved={a=>{mailChanged();void Promise.resolve(onChanged()).then(()=>pick(a.id))}}/>
   :editing?<BoxEditor key={box.id} ctx={ctx} title="تعديل البريد" initial={{...box,password:''}} onClose={()=>setEditing(false)} onSaved={()=>{mailChanged();void Promise.resolve(onChanged()).then(()=>setEditing(false))}}/>
   :<section className="mail-message mail-setup" aria-label={box.address}>
    <div className="mail-message-head"><p className="asst-eyebrow">{whose(box)}</p>{picked&&<button type="button" className="mail-close setup-back" aria-label="رجوع إلى الصناديق" onClick={()=>pick('')}><X size={18}/></button>}</div>
    <h3 className="asst-title" dir="ltr">{box.address}</h3>
    <p className="asst-note">{box.lastError?<span className="setup-error">تعذر الجلب: {box.lastError}</span>:box.active?'آخر جلب: '+ago(box.lastSyncAt):'الجلب موقوف'}</p>
    <div className="mail-actions">
     <button type="button" className="asst-open" onClick={()=>setEditing(true)}><Pencil size={14}/> تعديل</button>
     <button type="button" className="asst-open" disabled={!!busy||!box.active} onClick={()=>act(box.id,()=>mailFunction('sync',{force:true,accountId:box.id}),'جُلب البريد')}><RefreshCw size={14} className={busy===box.id?'spin':''}/> جلب الآن</button>
     <button type="button" className="asst-open" disabled={!!busy} onClick={()=>act(box.id,()=>mailRequest('set_active',{id:box.id,active:!box.active}),box.active?'أُوقف الجلب':'استؤنف الجلب')}>{box.active?<><Pause size={14}/> إيقاف</>:<><Play size={14}/> تفعيل</>}</button>
     {confirm===box.id?<button type="button" className="asst-open danger" disabled={!!busy} onClick={()=>act(box.id,()=>mailRequest('delete_account',{id:box.id}),'حُذف البريد ورسائله من التطبيق')}>تأكيد الحذف</button>
      :<button type="button" className="asst-open" title="يحذف الرسائل المحفوظة في التطبيق فقط؛ لا يمس البريد على الخادم" onClick={()=>setConfirm(box.id)}><Trash2 size={14}/> حذف</button>}</div>
    <Readers key={box.id+box.revision+(box.members||[]).join()} box={box} ctx={ctx} onSaved={()=>{mailChanged();void onChanged()}}/>
    <p className="asst-note">{ctx.admin?'':'يستطيع مسؤول المكتب قراءة بريدك أيضاً. '}لا يحذف التطبيق شيئاً من البريد الأصلي. كلمات المرور محفوظة مشفّرة في الخادم ولا تُعرض مرة أخرى.</p>
   </section>}</main>
 </>;
}

function BoxEditor({ctx,title,initial,onClose,onSaved}:{ctx:MailContext;title:string;initial:Edit;onClose:()=>void;onSaved:(a:MailAccount)=>void}){
 const [e,setE]=useState<Edit>(initial),[busy,setBusy]=useState(false),[tested,setTested]=useState(''),[picked,setPicked]=useState(!!initial.id);
 const set=(p:Partial<Edit>)=>{setE(x=>({...x,...p}));setTested('')};
 const preset=(p:Provider,address=e.address):Partial<Edit>=>({provider:p,...serversFor(p,address),imapPort:PROVIDERS[p].imapPort,smtpPort:PROVIDERS[p].smtpPort,imapSecurity:'ssl'});
 const SHARED:MailWorkspace[]=['legal','secretary','collections','accounting','hr','archive'];
 const typeAddress=(address:string)=>{const same=!e.username||e.username===e.address,username=same?address:e.username;
  // The provider follows the address until it is chosen by hand; a server typed by hand is left alone.
  if(!picked)return set({address,username,...preset(providerOf(address),address)});
  const was=serversFor('custom',e.address);
  set({address,username,...(e.provider==='custom'&&!e.id&&(!e.imapHost||e.imapHost===was.imapHost)?serversFor('custom',address):{})})};
 const fail=(x:unknown)=>toast.error(e.provider==='custom'?(x as Error).message.replace(/ في Gmail وYahoo[\s\S]*$/,' تأكد أنها الكلمة التي تفتح بها صفحة Webmail.'):(x as Error).message);
 const host=(h?:string)=>!h||/^[A-Za-z0-9.-]{3,200}$/.test(h);
 const needs=[isAddress(e.address)?'':'اكتب عنوان البريد',e.imapHost?'':'اكتب خادم الوارد (IMAP)',host(e.imapHost)&&host(e.smtpHost)?'':'اسم الخادم غير صحيح',e.id||e.password?'':'اكتب كلمة المرور',
  e.smtpHost&&(e.smtpPort===587||e.smtpPort===25)?'الإرسال من الخادم يعمل بالمنفذ 465 (SSL) فقط':''];
 const account=()=>({id:e.id||'',revision:e.revision||0,workspace:e.workspace,ownerId:e.ownerId,label:e.label||'',address:e.address.trim(),displayName:e.displayName||'',provider:e.provider,
  imapHost:(e.imapHost||'').trim(),imapPort:Number(e.imapPort)||993,imapSecurity:e.imapSecurity||'ssl',smtpHost:(e.smtpHost||'').trim(),smtpPort:Number(e.smtpPort)||465,username:(e.username||e.address).trim().replace(/^.*@.*$/,x=>e.provider==='custom'?x.toLowerCase():x),sentFolder:e.sentFolder||'',sinceDays:Number(e.sinceDays)||30,markSeen:e.markSeen!==false});
 const test=()=>{setBusy(true);mailFunction<{sentFolder:string}>('test',{account:account(),password:e.password}).then(r=>{setTested(r.sentFolder||'—');toast.success('نجح الاتصال')},fail).finally(()=>setBusy(false))};
 const save=()=>{setBusy(true);mailFunction<MailAccount>('save',{account:account(),password:e.password}).then(a=>{toast.success('حُفظ البريد؛ يبدأ جلب رسائل آخر '+(a.sinceDays||30)+' يوماً');void mailFunction('sync',{force:true,accountId:a.id}).then(()=>mailChanged()).catch(()=>{});onSaved(a)},fail).finally(()=>setBusy(false))};
 const num=(label:string,value:number|undefined,on:(n:number)=>void)=><label className="field"><span>{label}</span><input dir="ltr" inputMode="numeric" value={value??''} onChange={x=>on(Number(x.target.value.replace(/\D/g,''))||0)}/></label>;
 return <section className="mail-message mail-setup" aria-label={title}>
  <div><p className="asst-eyebrow">{title}</p><h3 className="asst-title">{e.address||'عنوان البريد وكلمة مروره'}</h3><p className="asst-note">يُختبر الاتصال بالخادم قبل الحفظ.</p></div>
  <div className="asst-answer setup-card">
  <div className="form-grid">
   {ctx.admin&&<OfficeSelect label="لمن هذا البريد" value={e.ownerId} onChange={v=>set({ownerId:v})} empty="بريد مشترك" options={ctx.members.map(m=>[m.id,'بريد '+m.name])}/>}
   {ctx.admin&&!e.ownerId&&<OfficeSelect label="لمن يُفتح" value={e.workspace} onChange={v=>set({workspace:v as MailWorkspace|''})} empty="من تضيفهم بعد الحفظ فقط" options={SHARED.map(w=>[w,'كل من في قسم '+MAIL_WORKSPACES[w]])}/>}
   <label className="field"><span>عنوان البريد</span><input dir="ltr" aria-label="عنوان البريد" value={e.address} onChange={x=>typeAddress(x.target.value)} placeholder="secretary@example.com"/></label>
   <OfficeSelect label="مزود البريد" value={e.provider} onChange={v=>{setPicked(true);set(preset(v as Provider))}} options={(['custom',...(Object.keys(PROVIDERS) as Provider[]).filter(p=>p!=='custom')] as Provider[]).map(p=>[p,PROVIDERS[p].label])}/>
   <Field label="الاسم الظاهر للمستلم" value={e.displayName||''} onChange={v=>set({displayName:v})} placeholder="مثل: مكتب مواثيق — السكرتارية"/>
   <Field label="وصف داخلي" value={e.label||''} onChange={v=>set({label:v})} placeholder="اختياري"/>
   <label className="field"><span>اسم مستخدم البريد</span><input dir="ltr" aria-label="اسم مستخدم البريد" value={e.username||''} placeholder={e.address||'secretary@example.com'} onChange={x=>set({username:x.target.value})}/><small className="muted">ما تكتبه عند الدخول إلى هذا البريد، وهو غالباً عنوان البريد نفسه. ليس حسابك في مواثيق.</small></label>
   <label className="field"><span>{e.id?'كلمة مرور البريد الجديدة (اتركها فارغة للإبقاء)':'كلمة مرور البريد'}</span><input dir="ltr" aria-label={e.id?'كلمة مرور البريد الجديدة':'كلمة مرور البريد'} type="password" autoComplete="new-password" value={e.password} onChange={x=>set({password:x.target.value})}/><small className="muted">{e.provider==='gmail'||e.provider==='yahoo'||e.provider==='icloud'?'«كلمة مرور التطبيقات» من إعدادات أمان الحساب، لا كلمة مرور الحساب العادية.':'كلمة مرور صندوق البريد نفسه. ليست كلمة مرورك في مواثيق.'}</small></label></div>
  <label className="check mail-seen"><input type="checkbox" checked={e.markSeen!==false} onChange={x=>set({markSeen:x.target.checked})}/> ما يُقرأ في التطبيق يظهر مقروءاً في البريد الأصلي أيضاً (Gmail وOutlook والهاتف)، وما يُعلَّم غير مقروء يعود كذلك</label>
  <p className="notice mail-provider-note">{PROVIDERS[e.provider].note}</p>
  <details className="mail-servers" open={e.provider==='custom'}><summary>إعدادات الخادم</summary><div className="form-grid">
   <label className="field"><span>خادم الوارد (IMAP)</span><input dir="ltr" value={e.imapHost||''} onChange={x=>{const h=/[/:]|^webmail\./i.test(x.target.value)?hostName(x.target.value):x.target.value;set({imapHost:h,...(e.provider==='custom'&&e.smtpHost===e.imapHost?{smtpHost:h}:{})})}}/></label>{num('منفذ الوارد',e.imapPort,n=>set({imapPort:n}))}
   <OfficeSelect label="تشفير الوارد" value={e.imapSecurity||'ssl'} onChange={v=>set({imapSecurity:v as 'ssl'|'starttls'})} options={[['ssl','SSL/TLS'],['starttls','STARTTLS']]}/>
   <label className="field"><span>خادم الإرسال (SMTP)، اتركه فارغاً للعرض فقط</span><input dir="ltr" value={e.smtpHost||''} onChange={x=>set({smtpHost:/[/:]|^webmail\./i.test(x.target.value)?hostName(x.target.value):x.target.value})}/></label>{num('منفذ الإرسال',e.smtpPort,n=>set({smtpPort:n}))}
   {num('جلب رسائل آخر (يوماً) عند الربط',e.sinceDays,n=>set({sinceDays:Math.min(365,Math.max(1,n))}))}</div></details>
  {tested&&<p className="notice ok" role="status">نجح الاتصال{tested!=='—'?` · مجلد الصادر: ${tested}`:' · لم يُعثر على مجلد الصادر، فيظهر الوارد فقط'}</p>}
  <Needs items={needs}/>
  <div className="mail-actions"><button type="button" className="asst-open solid" disabled={busy||needs.some(Boolean)} onClick={save}>{busy?'جارٍ الاتصال…':'حفظ'}</button><button type="button" className="asst-open" disabled={busy||needs.some(Boolean)} onClick={test}><Plug size={14}/> اختبار الاتصال</button><button type="button" className="asst-open" disabled={busy} onClick={onClose}>إلغاء</button></div></div>
 </section>;
}

/** Who reads a mailbox's incoming mail besides its owner (owner, 23 December 2026: «add people into the same email to read the
 * incoming ones»). They read it in their own mail window; they do not answer from it, see what it sent, or mark it read. */
function Readers({box,ctx,onSaved}:{box:MailAccount;ctx:MailContext;onSaved:()=>void}){
 const [picked,setPicked]=useState<string[]>(box.members||[]),[q,setQ]=useState(''),[busy,setBusy]=useState(false);
 const term=normalizeSearch(q.trim()),people=ctx.members.filter(m=>m.id!==box.ownerId),shown=people.filter(m=>!term||normalizeSearch(m.name+' '+m.username).includes(term));
 const was=box.members||[],changed=was.length!==picked.length||was.some(x=>!picked.includes(x));
 const save=()=>{setBusy(true);mailRequest('set_members',{id:box.id,users:picked}).then(()=>{toast.success(picked.length?'حُفظ. يظهر الوارد في نافذة البريد عند من اخترتهم.':'حُفظ. لا يقرأ هذا البريد أحد غير صاحبه.');onSaved()},fail).finally(()=>setBusy(false))};
 return <section className="asst-answer setup-card" aria-label="من يقرأ وارد هذا البريد">
  <h4>من يقرأ وارد هذا البريد</h4><p className="asst-note">يظهر الوارد في نافذة البريد عند من تختارهم. لا يرون الصادر ولا يرسلون منه، وقراءتهم لا تجعل الرسالة مقروءة عند صاحبها.</p>
  {!!box.handedTo?.length&&<p className="asst-note">مفتوح الآن مع تسليم العمل: {box.handedTo.map(h=>h.name+(h.ends?' حتى '+formatDate(h.ends):'')).join('، ')}.</p>}
  <label className="setup-find"><Search size={14} aria-hidden/><input value={q} onChange={e=>setQ(e.target.value)} aria-label="بحث عن موظف" placeholder="ابحث باسم الموظف"/></label>
  <div className="people-pick" role="group" aria-label="الموظفون">{shown.map(p=><label key={p.id}><input type="checkbox" checked={picked.includes(p.id)} onChange={e=>setPicked(x=>e.target.checked?[...x,p.id]:x.filter(y=>y!==p.id))}/><span className="chat-avatar" aria-hidden>{initialOf(p.name)}</span><b>{p.name}</b></label>)}{!shown.length&&<p className="asst-note">لا يوجد موظف بهذا الاسم.</p>}</div>
  <div className="mail-actions"><button type="button" className="asst-open solid" disabled={busy||!changed} onClick={save}>{busy?'جارٍ الحفظ…':picked.length?`حفظ (${picked.length})`:'حفظ'}</button></div>
 </section>;
}
