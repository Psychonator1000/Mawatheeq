'use client';
import {useEffect,useMemo,useState} from 'react';
import {ShieldCheck,Scale,CalendarClock,HandCoins,Calculator,Users,Archive,BookOpenCheck,Gavel,ClipboardList,Headset,Car,Building2,SlidersHorizontal,ChevronDown,GraduationCap,Library,Briefcase,Languages,ConciergeBell,Keyboard,Truck,Coffee,Code,Network,Monitor,Wrench,type LucideIcon} from 'lucide-react';
import {SECTIONS,LEGAL_SECTIONS,PAGE_PRESETS,WORKSPACE_LABELS,JOB_ROLES,ADMIN_POWERS,GRANTABLE_POWERS,workspacesOf,rolesOf,combinedPreset,type AdminPower,type JobRole,type Permissions,type Section} from '@/lib/permissions';
import {type CaseRecord} from '@/lib/domain';
import {clientName} from '@/lib/clients';
import {normalizeSearch} from '@/lib/case-browse';
import {lawyerLabels,matchLawyer,visibleCases} from '@/lib/lawyer-match';
import PageNavigation from './page-navigation';
import ViewEditor from './view-editor';
import {LayoutDashboard,CalendarDays,BarChart3,FileCheck2,ListChecks,Users2,FileText,FolderTree,type LucideIcon as Ic} from 'lucide-react';

/** Each page as a card: an icon and one line on what it holds. */
const SECTION_ICONS:Record<Section,Ic>={overview:LayoutDashboard,cases:Scale,clients:Building2,deadlines:CalendarDays,analytics:BarChart3,verification:FileCheck2,work:ListChecks,conflicts:Users2,documents:FileText,daily:ClipboardList,secretary:ConciergeBell,collections:HandCoins,accounting:Calculator,hr:Users,archive:Archive,files:FolderTree};
const SECTION_HINTS:Record<Section,string>={overview:'أرقام المكتب وأحدث الأحكام',cases:'سجل الأحكام والقضايا بتفاصيلها',clients:'ملفات الموكلين والأشخاص المرتبطين',deadlines:'مواعيد الطعن والمتابعة',daily:'مهام اليوم وتقريره اليومي، دون أي قضية إن كان وحده',analytics:'إحصائيات القضايا ونتائجها',verification:'مطابقة البيانات مع مصادرها',work:'المهام والجلسات اليومية',conflicts:'كشف تعارض المصالح بين الأطراف',documents:'مستندات القضايا وأدلتها',secretary:'الأجندة والمواعيد والمراسلات',collections:'ملفات التحصيل والدفعات',accounting:'الحسابات والفواتير والتقارير',hr:'الموظفون والحضور والرواتب',archive:'الملفات الورقية وأماكنها',files:'ملفات الشبكة: الوارد والمسح اليومي وملفات القضايا وأوامر الأداء'};

export const ROLE_ICONS:Record<JobRole,LucideIcon>={manager:ShieldCheck,lawyer:Scale,traineeLawyer:GraduationCap,counsel:BookOpenCheck,legalResearcher:Library,translator:Languages,sessionsClerk:Gavel,executionClerk:ClipboardList,callCenter:Headset,courier:Car,representative:Briefcase,driver:Truck,officeAdmin:Building2,officeBoy:Coffee,secretary:CalendarClock,receptionist:ConciergeBell,collections:HandCoins,accountant:Calculator,hr:Users,archivist:Archive,dataEntry:Keyboard,developer:Code,networkEngineer:Network,itSupport:Monitor,engineer:Wrench,custom:SlidersHorizontal};
const same=(a:Section[],b:Section[])=>a.length===b.length&&a.every(s=>b.includes(s));
/** The account's jobs; accounts saved before roles existed get the role their settings match exactly. */
export function inferRoles(v:Permissions):JobRole[]{
 const saved=rolesOf(v);if(saved.length)return saved;
 const one=inferRole(v);return one?[one]:[];
}
/** Main job: the saved one, or the role the settings match exactly. */
export function inferRole(v:Permissions):JobRole|undefined{
 if(v.jobRole)return v.jobRole;
 if(v.caseScope==='selected'&&v.lawyerNames?.length)return 'lawyer';
 // Jobs that open no pages (services, technical) are never guessed: a new account with no pages has no job yet.
 return JOB_ROLES.find(r=>r.preset&&r.preset.sections.length>0&&r.id!=='lawyer'&&same(r.preset.sections,v.sections)&&r.preset.caseScope===v.caseScope&&r.preset.canEdit===v.canEdit&&r.preset.canExport===v.canExport)?.id;
}

export default function PermissionEditor({value,onChange,records,suggestLawyer='',grantable=[]}:{value:Permissions;onChange:(v:Permissions)=>void;records:CaseRecord[];suggestLawyer?:string;grantable?:AdminPower[]}) {
 const [search,setSearch]=useState(''),[page,setPage]=useState(1),[lawyerSearch,setLawyerSearch]=useState('');
 // Lawyer names as written on the cases, with how many cases carry each.
 const lawyers=useMemo(()=>lawyerLabels(records),[records]);
 const names=value.lawyerNames||[];
 // «قضاياه فقط» stays chosen while the owner picks the name, even before any name is ticked.
 const [lawyerMode,setLawyerMode]=useState(value.caseScope==='selected'&&names.length>0);
 const experts=value.caseFilter==='experts',byLawyer=value.caseScope==='selected'&&lawyerMode&&!experts;
 const suggested=matchLawyer(suggestLawyer,lawyers.map(([l])=>l));
 const ownCount=visibleCases({...value,caseIds:[]},records);
 const filtered=records.filter(c=>normalizeSearch([c.code,c.autoNumber,clientName(c),c.opponent].join(' ')).includes(normalizeSearch(search)));
 const pages=Math.max(1,Math.ceil(filtered.length/10)),current=Math.min(page,pages),rows=filtered.slice((current-1)*10,current*10);
 const patch=(next:Partial<Permissions>)=>onChange({...value,...next});
 const toggle=(id:string,checked:boolean)=>patch({caseIds:checked?[...value.caseIds,id]:value.caseIds.filter(x=>x!==id)});
 const opens=workspacesOf(value),powers=value.adminPowers||[];
 const roles=inferRoles(value),role=roles[0];
 // New accounts start folded until a role is chosen; older accounts that match no role open the details.
 const [details,setDetails]=useState(role==='custom'||(!role&&value.revision>0));
 // A lawyer's name typed for a new account ticks the matching name on the cases.
 useEffect(()=>{if(byLawyer&&!names.length&&suggested)onChange({...value,lawyerNames:[suggested]})},[suggested]);// eslint-disable-line react-hooks/exhaustive-deps
 /** A person may do several jobs (a manager may also be a lawyer). «مخصص» stands alone; the other jobs combine, and their suggested pages add up. */
 function pickRole(id:JobRole){
  const alone=(r:JobRole)=>r==='custom';
  const next=alone(id)?(roles.includes(id)?[]:[id]):roles.includes(id)?roles.filter(r=>r!==id):[...roles.filter(r=>!alone(r)),id];
  if(!next.length){setLawyerMode(false);onChange({...value,jobRole:undefined,jobRoles:[]});return}
  if(next[0]==='custom'){setLawyerMode(false);setDetails(true);onChange({...value,jobRole:'custom',jobRoles:['custom']});return}
  const preset=combinedPreset(next)!;
  const lawyer=next.includes('lawyer')&&preset.caseScope==='selected';setLawyerMode(lawyer);
  // «مدير» also receives every admin power the person granting it holds; other roles keep the powers already chosen.
  onChange({...value,...preset,caseIds:[],jobRole:next[0],jobRoles:next,lawyerNames:lawyer?(names.length?names:suggested?[suggested]:[]):[],...(id==='manager'&&next.includes('manager')?{adminPowers:[...grantable]}:{})});
 }
 function lawyerPicker(){return <div className="permission-lawyers">
    {!names.length&&<p className="notice" role="alert">{suggestLawyer?`لم يُعثر على «${suggestLawyer}» في خانة «المحامي» بالقضايا. `:''}اختر اسمه كما هو مكتوب في القضايا من القائمة أدناه.</p>}
    <p className="permission-summary" role="status">يرى <b>{ownCount}</b> قضية الآن، وكل قضية جديدة أو منقولة باسم {names.length>1?'هؤلاء المحامين':'هذا المحامي'} تظهر له تلقائياً.{value.caseIds.length?` وأيضاً ${value.caseIds.length} قضية مختارة يدوياً.`:''}</p>
    <label className="field"><span>البحث عن اسم المحامي كما في القضايا</span><input value={lawyerSearch} onChange={e=>setLawyerSearch(e.target.value)} placeholder="اكتب جزءاً من الاسم"/></label>
    <div className="permission-cases">{lawyers.filter(([l])=>names.includes(l)||normalizeSearch(l).includes(normalizeSearch(lawyerSearch))).slice(0,30).map(([l,n])=><label key={l} className="permission-case"><input type="checkbox" checked={names.includes(l)} onChange={e=>patch({lawyerNames:e.target.checked?[...names,l]:names.filter(x=>x!==l)})} aria-label={'قضايا '+l}/><span><b>{l}</b><small>{n} قضية{l===suggested?' · اسم هذا الحساب':''}</small></span></label>)}</div>
    <p className="subtitle">إذا كُتب اسم المحامي بأكثر من صيغة في القضايا، حدد كل الصيغ. القضايا تُتاح حسب خانة «المحامي» في كل قضية.</p>
   </div>;}
 const scopeText=experts?'قضايا الخبراء فقط':value.caseScope==='all'?`جميع القضايا (${records.length})`:byLawyer?`قضاياه فقط (${ownCount})`:value.caseIds.length?`${value.caseIds.length} قضية مختارة`:'بلا قضايا';
 return <div className="permission-layout">
 <aside className="permission-preview"><ViewEditor value={value} onChange={onChange} records={records} part="preview"/></aside>
 <div className="permission-editor">
  <fieldset className="permission-group role-step"><legend>الدور الوظيفي</legend>
   <p className="subtitle">اختر عملاً واحداً أو أكثر (مثلاً مدير ومحامٍ)؛ تُجمع الصفحات المقترحة لكل الأعمال المختارة. «مخصص» يُختار وحده.</p>
   <div className="role-grid" role="group" aria-label="الدور الوظيفي">{JOB_ROLES.map(r=>{const Icon=ROLE_ICONS[r.id];const on=roles.includes(r.id);return <button type="button" role="checkbox" aria-checked={on} key={r.id} className={'role-card'+(on?' on':'')} onClick={()=>pickRole(r.id)} title={r.hint}><Icon size={18} aria-hidden/><b>{r.label}</b>{on&&roles.length>1&&roles[0]===r.id&&<small>الأساسي</small>}</button>})}</div>
   {roles.map(id=><p className="role-hint" key={id}><b>{JOB_ROLES.find(r=>r.id===id)?.label.split(' — ')[0]}:</b> {JOB_ROLES.find(r=>r.id===id)?.hint}</p>)}
   {roles.includes('manager')&&<p className="subtitle">يحصل المدير أيضاً على صلاحيات الإدارة المحددة أدناه. حساب المالك لا يُعدَّل من أي حساب آخر.</p>}
   <div className="role-summary" role="status">
    <span><small>الصفحات</small><b>{opens.length?opens.map(p=>WORKSPACE_LABELS[p]).join('، '):'لا شيء بعد'}</b></span>
    <span><small>القضايا</small><b>{scopeText}</b></span>
    <span><small>العمليات</small><b>{value.canEdit?'قراءة وتعديل':'قراءة فقط'} · {value.canExport?'تصدير وطباعة':'دون تصدير'}</b></span>
   </div>
   {byLawyer&&lawyerPicker()}
  </fieldset>
  {(grantable.length>0||!!powers.length)&&<fieldset className="permission-group admin-step"><legend>صلاحيات الإدارة</legend>
   <p className="subtitle">ينوب صاحب الحساب عن المالك فيما تختاره هنا. تمنح فقط الصلاحيات التي تملكها، ولا يستطيع أحد تعديل حساب المالك.</p>
   <div className="power-grid">{GRANTABLE_POWERS.map(p=>{const on=powers.includes(p),can=grantable.includes(p);return <label key={p} className={'power-option'+(on?' on':'')+(can?'':' locked')} title={can?undefined:'لا تملك هذه الصلاحية لتمنحها'}><input type="checkbox" checked={on} disabled={!can} onChange={e=>patch({adminPowers:e.target.checked?[...powers,p]:powers.filter(x=>x!==p)})}/><span><b>{ADMIN_POWERS[p].label}</b><small>{ADMIN_POWERS[p].hint}</small></span></label>})}</div>
  </fieldset>}
  <button type="button" className="permission-toggle" aria-expanded={details} onClick={()=>setDetails(v=>!v)}><SlidersHorizontal size={16} aria-hidden/>{details?'إخفاء التفاصيل':'تعديل التفاصيل: الصفحات والقضايا والعمليات'}<ChevronDown size={16} aria-hidden className="chev"/></button>
  {details&&<div className="permission-details">
  <fieldset className="permission-group"><legend>الصفحات التي يراها</legend>
   <div className="permission-presets" role="group" aria-label="قوالب الصفحات">{PAGE_PRESETS.map(([label,sections])=>{const on=sections.length===value.sections.length&&sections.every(s=>value.sections.includes(s));return <button type="button" key={label} className={'btn '+(on?'primary':'')} aria-pressed={on} onClick={()=>patch({sections})}>{label}</button>})}</div>
   <p className="permission-summary" role="status">{opens.length?<>سيرى هذا الحساب: <b>{opens.map(p=>WORKSPACE_LABELS[p]).join('، ')}</b>{opens.length===1?' — ويفتحها مباشرة عند الدخول.':'.'}</>:'لن يرى هذا الحساب أي صفحة حتى تختار له صفحات.'}</p>
   <p className="subtitle">اختر قالباً أو حدد الصفحات بالتفصيل أدناه. يمكنك الجمع بين أكثر من صفحة.</p>
  </fieldset>
  <fieldset className="permission-group"><legend>نطاق القضايا</legend>
   <label className="checkbox-line"><input type="radio" name="caseScope" checked={byLawyer} onChange={()=>{setLawyerMode(true);patch({caseFilter:undefined,caseScope:'selected',lawyerNames:names.length?names:suggested?[suggested]:[],sections:value.sections.filter(s=>s!=='documents')})}}/>قضاياه فقط (حسب اسم المحامي في القضية)</label>
   <label className="checkbox-line"><input type="radio" name="caseScope" checked={value.caseScope==='selected'&&!byLawyer&&!experts} onChange={()=>{setLawyerMode(false);patch({caseFilter:undefined,caseScope:'selected',lawyerNames:[],sections:value.sections.filter(s=>s!=='documents')})}}/>قضايا أختارها فقط</label>
   <label className="checkbox-line"><input type="radio" name="caseScope" checked={value.caseScope==='all'&&!experts} onChange={()=>{setLawyerMode(false);patch({caseFilter:undefined,caseScope:'all',lawyerNames:[]})}}/>جميع القضايا الحالية والمستقبلية</label>
   {/* A filter fixed for the account (owner, 30 November 2026, for the boss: «رؤية قضايا الخبراء فقط»): the server keeps
       its cases to those ever with the experts, and it has nothing to change it with. */}
   <label className="checkbox-line"><input type="radio" name="caseScope" checked={experts} onChange={()=>{setLawyerMode(false);patch({caseFilter:'experts',caseScope:'selected',caseIds:[],lawyerNames:[],sections:value.sections.filter(s=>s!=='documents')})}}/>قضايا الخبراء فقط (تصفية ثابتة لا يغيّرها)</label>
   {experts&&<p className="permission-summary" role="status">يرى كل قضية عُرضت على الخبراء (جلسة خبراء أو قرار بالإحالة أو أمانة الخبير)، الآن ولاحقاً، ولا شيء غيرها.</p>}
   {value.caseScope==='selected'&&!byLawyer&&!experts&&<><label className="field"><span>البحث لاختيار القضايا</span><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="الكود أو الرقم الآلي أو الموكل أو الخصم"/></label>
    <p className="subtitle" role="status">{value.caseIds.length} قضية محددة · {filtered.length} نتيجة بحث</p>
    <div className="permission-cases">{rows.map(c=><label key={c.id} className="permission-case"><input type="checkbox" checked={value.caseIds.includes(c.id)} onChange={e=>toggle(c.id,e.target.checked)} aria-label={`إتاحة القضية ${c.code||c.autoNumber||c.id}`}/><span><b>{c.code||'بلا كود'} · {c.autoNumber||'بلا رقم آلي'}{c.archived?' · مؤرشفة':''}</b><small>{clientName(c)} / {c.opponent||'خصم غير مسجل'}</small></span></label>)}</div>
    {!rows.length&&<p>لا توجد قضايا مطابقة.</p>}<PageNavigation page={current} pages={pages} total={filtered.length} onChange={setPage}/>
    {!value.caseIds.length&&<p className="notice">لن تظهر لهذا المستخدم أي قضية حتى تختار له قضايا.</p>}
   </>}
  </fieldset>
  {[false,true].map(legal=><fieldset className="permission-group" key={String(legal)}><legend>{legal?'أقسام صفحة القضايا (الرئيسية)':'صفحات الأقسام الأخرى'}</legend><div className="permission-sections">{Object.entries(SECTIONS).filter(([id])=>LEGAL_SECTIONS.includes(id as Section)===legal).map(([id,label])=>{const on=value.sections.includes(id as Section),off=id==='documents'&&value.caseScope!=='all',Icon=SECTION_ICONS[id as Section];return <label className={'section-card'+(on?' on':'')+(off?' locked':'')} key={id} title={off?'المستندات تتطلب جميع القضايا':SECTION_HINTS[id as Section]}><input type="checkbox" aria-label={label} checked={on} disabled={off} onChange={e=>patch({sections:e.target.checked?[...value.sections,id as Section]:value.sections.filter(s=>s!==id)})}/><span className="section-icon" aria-hidden><Icon size={16}/></span><span className="section-text"><b>{label}</b><small aria-hidden>{SECTION_HINTS[id as Section]}</small></span></label>})}</div>
   <p className="subtitle">صفحات الأقسام الأخرى تتيح ملخص القضية وأدوات القسم فقط، وكل صفحة تعرض القضايا المسموحة فقط. إخفاء قسم لا يحجب حقول القضية المتاحة من قسم آخر. مرفقات القضايا ضمن «التحقق»، و«المستندات والأدلة» تتطلب جميع القضايا.</p>
  </fieldset>)}
  <fieldset className="permission-group"><legend>العمليات المسموحة</legend>
   <label className="checkbox-line"><input type="checkbox" checked={value.canEdit} onChange={e=>patch({canEdit:e.target.checked})}/>السماح بالتعديل في الأقسام المتاحة</label>
   <label className="checkbox-line"><input type="checkbox" checked={value.canExport} onChange={e=>patch({canExport:e.target.checked})}/>السماح بتصدير التقارير وطباعتها</label>
   <p className="subtitle">بدون التعديل يصبح الحساب للقراءة فقط. إضافة القضايا وتعديل ملفات الموكلين المشتركة تتطلب جميع القضايا والقسم المختص. إدارة المستخدمين والاعتماد والإعدادات والاستيراد والنسخة الكاملة تُمنح من «صلاحيات الإدارة».</p>
  </fieldset>
  </div>}
 <ViewEditor value={value} onChange={onChange} records={records} part="controls"/>
 </div>
 </div>;
}
