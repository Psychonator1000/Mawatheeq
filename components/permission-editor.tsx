'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {Rocket,ShieldCheck,Scale,CalendarClock,HandCoins,Calculator,Users,BookOpenCheck,Gavel,ClipboardList,Headset,Car,Building2,SlidersHorizontal,GraduationCap,Library,Briefcase,Languages,DoorOpen,Keyboard,Truck,Coffee,Code,Network,Monitor,Wrench,type LucideIcon} from 'lucide-react';
import {ArchiveDrawer} from './archive-drawer-icon';
import {WORKSPACE_LABELS,JOB_ROLES,ADMIN_POWERS,GRANTABLE_POWERS,workspacesOf,rolesOf,combinedPreset,fixedFilters,FIXED_FILTER_KEYS,type AdminPower,type FixedFilterKey,type JobRole,type Permissions,type Section} from '@/lib/permissions';
import {type CaseRecord,DEFAULT_RULES} from '@/lib/domain';
import {clientName} from '@/lib/clients';
import {normalizeSearch,matchesCaseFilters,EMPTY_CASE_FILTERS,describeExtraFilters,type CaseFilters} from '@/lib/case-browse';
import CaseFilterFields from './case-filters';
import type {ClientEntity} from '@/lib/clients';
import {lawyerLabels,matchLawyer,visibleCases} from '@/lib/lawyer-match';
import PageNavigation from './page-navigation';
import ViewEditor from './view-editor';
import {VIEW_ITEMS,itemMode,isNewPage,mayDownload,withDownloads} from '@/lib/view-map';
import {KeyRound,PanelsTopLeft,PanelRight,AppWindow,FolderSearch,Settings2,History,Search,Filter,UserCheck,ListChecks as Picked,Globe,type LucideIcon as Ic} from 'lucide-react';


/** Icons of the section kinds that are no job title (lib/team.ts AREA_KINDS). */
export const AREA_ICONS:Record<string,LucideIcon>={development:Rocket};
export const ROLE_ICONS:Record<JobRole,LucideIcon>={manager:ShieldCheck,lawyer:Scale,traineeLawyer:GraduationCap,counsel:BookOpenCheck,legalResearcher:Library,translator:Languages,sessionsClerk:Gavel,executionClerk:ClipboardList,callCenter:Headset,courier:Car,representative:Briefcase,driver:Truck,officeAdmin:Building2,officeBoy:Coffee,secretary:CalendarClock,receptionist:DoorOpen,collections:HandCoins,accountant:Calculator,hr:Users,archivist:ArchiveDrawer,dataEntry:Keyboard,developer:Code,networkEngineer:Network,itSupport:Monitor,engineer:Wrench,custom:SlidersHorizontal};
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

type Part='account'|'role'|'spaces'|'pages'|'window'|'cases'|'ops'|'history';
type Scope='all'|'lawyer'|'picked'|'filter';
const PER_PAGE=8,HITS_PER_PAGE=6;

/**
 * Employee setup (owner, 30 November 2026: «this ui is garbage … reorganize everything. each have their own section. try
 * to mimic how the actual work space looks like so I don't get confused»): one section at a time, chosen from a side
 * list like the app's own, each fitting the screen: the sign-in details (a new account), the job, the workspaces as the
 * cards he sees on signing in, the cases workspace's side list as he will see it, the case window as it opens, the cases
 * he sees (all, his own by name, picked one by one, or a fixed filter made with the register's own filters), and what he
 * may do. A line at the top says what the account will have.
 */
export default function PermissionEditor({value,onChange,records,suggestLawyer='',grantable=[],account,spaces,history}:{value:Permissions;onChange:(v:Permissions)=>void;records:CaseRecord[];suggestLawyer?:string;grantable?:AdminPower[];
 /** A new account's sign-in details. */ account?:ReactNode; /** The workspaces he sees on signing in, as cards. */ spaces?:ReactNode; /** The account's changes. */ history?:ReactNode}) {
 const [part,setPart]=useState<Part>(account?'account':'role');
 const [search,setSearch]=useState(''),[page,setPage]=useState(1),[lawyerSearch,setLawyerSearch]=useState(''),[hitPage,setHitPage]=useState(1);
 const lawyers=useMemo(()=>lawyerLabels(records),[records]);
 const names=value.lawyerNames||[];
 const fixed=fixedFilters(value),hasFixed=Object.keys(fixed).length>0;
 const [mode,setMode]=useState<Scope>(()=>hasFixed?'filter':value.caseScope==='all'?'all':names.length?'lawyer':'picked');
 const scope:Scope=hasFixed?'filter':mode==='filter'?'filter':value.caseScope==='all'?'all':mode==='lawyer'?'lawyer':'picked';
 const suggested=matchLawyer(suggestLawyer,lawyers.map(([l])=>l));
 const ownCount=visibleCases({...value,caseIds:[]},records);
 const patch=(next:Partial<Permissions>)=>onChange({...value,...next});
 const opens=workspacesOf(value),powers=value.adminPowers||[];
 const roles=inferRoles(value);
 useEffect(()=>{if(scope==='lawyer'&&!names.length&&suggested)onChange({...value,lawyerNames:[suggested]})},[suggested]);// eslint-disable-line react-hooks/exhaustive-deps
 function pickRole(id:JobRole){
  const alone=(r:JobRole)=>r==='custom';
  const next=alone(id)?(roles.includes(id)?[]:[id]):roles.includes(id)?roles.filter(r=>r!==id):[...roles.filter(r=>!alone(r)),id];
  if(!next.length){onChange({...value,jobRole:undefined,jobRoles:[]});return}
  if(next[0]==='custom'){onChange({...value,jobRole:'custom',jobRoles:['custom']});return}
  const preset=combinedPreset(next)!;
  const lawyer=next.includes('lawyer')&&preset.caseScope==='selected';setMode(lawyer?'lawyer':preset.caseScope==='all'?'all':'picked');
  // A workspace the job opens that came after 13 November 2026 is shown to it even with a narrowed menu.
  const shown={...(value.view||{}),...Object.fromEntries(preset.sections.map(s=>VIEW_ITEMS.find(i=>i.id==='ws:'+s)).filter(i=>isNewPage(i)).map(i=>[i!.id,'show' as const]))};
  onChange({...value,...preset,view:shown,caseFilters:undefined,caseFilter:undefined,caseIds:[],jobRole:next[0],jobRoles:next,lawyerNames:lawyer?(names.length?names:suggested?[suggested]:[]):[],...(id==='manager'&&next.includes('manager')?{adminPowers:[...grantable]}:{})});
 }
 function setScope(next:Scope){
  setMode(next);const noDocs=value.sections.filter(s=>s!=='documents');
  if(next==='all')patch({caseFilters:undefined,caseFilter:undefined,caseScope:'all',lawyerNames:[]});
  else if(next==='lawyer')patch({caseFilters:undefined,caseFilter:undefined,caseScope:'selected',lawyerNames:names.length?names:suggested?[suggested]:[],sections:noDocs});
  else if(next==='picked')patch({caseFilters:undefined,caseFilter:undefined,caseScope:'selected',lawyerNames:[],sections:noDocs});
  else patch({caseFilters:hasFixed?fixed:{},caseFilter:undefined,caseScope:'selected',caseIds:[],lawyerNames:[],sections:noDocs});
 }
 // The fixed filter as the register's filters, and the cases it leaves, counted here as the server will.
 const filters:CaseFilters={...EMPTY_CASE_FILTERS,...fixed};
 const setFilter=(key:keyof CaseFilters,v:string)=>{if(!(FIXED_FILTER_KEYS as readonly string[]).includes(key))return;const next={...fixed,[key]:v} as Record<string,string>;
  patch({caseFilters:Object.fromEntries(Object.entries(next).filter(([,x])=>String(x||'').trim())) as Partial<Record<FixedFilterKey,string>>,caseFilter:undefined});setHitPage(1)};
 const active=scope==='filter'&&hasFixed;
 const hits=active?records.filter(c=>matchesCaseFilters(c,filters,undefined,DEFAULT_RULES)):[];
 const clients=useMemo(()=>{const m=new Map<string,string>();for(const c of records){const id=String(c.clientEntityId||'');if(id&&!m.has(id))m.set(id,String(c.clientEntityName||c.client||''))}
  return [...m].map(([id,name])=>({id,name}) as ClientEntity)},[records]);
 const picked=records.filter(c=>normalizeSearch([c.code,c.autoNumber,clientName(c),c.opponent].join(' ')).includes(normalizeSearch(search)));
 const pages=Math.max(1,Math.ceil(picked.length/PER_PAGE)),current=Math.min(page,pages),rows=picked.slice((current-1)*PER_PAGE,current*PER_PAGE);
 const hitPages=Math.max(1,Math.ceil(hits.length/HITS_PER_PAGE)),hitCurrent=Math.min(hitPage,hitPages),hitRows=hits.slice((hitCurrent-1)*HITS_PER_PAGE,hitCurrent*HITS_PER_PAGE);
 const scopeText=scope==='filter'?(hasFixed?`تصفية ثابتة (${hits.length})`:'تصفية ثابتة: اختر عاملاً'):scope==='all'?`جميع القضايا (${records.length})`:scope==='lawyer'?`قضاياه فقط (${ownCount})`:value.caseIds.length?`${value.caseIds.length} قضية مختارة`:'بلا قضايا';
 const view=value.view||{},hidden=Object.entries(view).filter(([k,m])=>/^(tab|card|field):/.test(k)&&m==='hide').length,readOnly=Object.entries(view).filter(([k,m])=>/^(tab|card|field):/.test(k)&&m==='read').length;
 const pageItems=VIEW_ITEMS.filter(i=>i.kind==='page'),shownPages=pageItems.filter(i=>itemMode(value,i)!=='hide').length;
 const NAV:[Part,string,Ic,string][]=[
  ...(account?[['account','بيانات الدخول',KeyRound,'اسم المستخدم وكلمة المرور'] as [Part,string,Ic,string]]:[]),
  ['role','الدور الوظيفي',UserCheck,roles.length?roles.map(r=>JOB_ROLES.find(x=>x.id===r)?.label.split(' — ')[0]).join(' · '):'لم يُحدد بعد'],
  ['spaces','مساحات العمل',PanelsTopLeft,opens.length?`${opens.length} ${opens.length===1?'مساحة':'مساحات'}`:'لا شيء بعد'],
  ['pages','صفحات القضايا',PanelRight,`${shownPages} من ${pageItems.length} صفحة`],
  ['window','نافذة القضية',AppWindow,hidden||readOnly?[hidden&&`${hidden} مخفي`,readOnly&&`${readOnly} اطلاع`].filter(Boolean).join(' · '):'كل الحقول ظاهرة'],
  ['cases','القضايا التي يراها',FolderSearch,scopeText],
  ['ops','العمليات والإدارة',Settings2,`${value.canEdit?'تعديل':'قراءة فقط'}${value.canExport?' · تصدير':''}${powers.length?` · ${powers.length} إدارة`:''}`],
  ...(history?[['history','سجل التغييرات',History,'من غيّر ماذا ومتى'] as [Part,string,Ic,string]]:[]),
 ];
 const TITLES:Record<Part,string>={account:'بيانات الدخول',role:'الدور الوظيفي ونوع الحساب',spaces:'مساحات العمل التي يدخلها',pages:'صفحات مساحة القضايا كما يراها',window:'نافذة القضية كما تفتح له',cases:'القضايا التي يراها',ops:'ما يستطيع فعله',history:'سجل تغييرات الصلاحيات'};
 const HINTS:Record<Part,string>={account:'يدخل بها أول مرة، ويُطلب منه تغيير كلمة المرور إن اخترت ذلك.',role:'اختر عملاً أو أكثر؛ تُقترح الصفحات والصلاحيات لكل عمل، وتستطيع تعديلها في الأقسام التالية.',
  spaces:'هذه البطاقات كما تظهر له عند الدخول: المظللة يراها. اضغط بطاقة لإضافتها أو إزالتها.',pages:'القائمة الجانبية كما ستظهر له. اضغط أي صفحة لتغييرها.',
  window:'اضغط أي تبويب أو بطاقة أو حقل لتغييره. ما تخفيه لا يُرسل إلى جهازه أصلاً.',cases:'تنطبق على كل الصفحات وعلى الخادم نفسه؛ لا يستطيع الخروج منها.',
  ops:'التعديل والتصدير في الأقسام المتاحة له، وما ينوب فيه عن المالك.',history:'كل حفظ لصلاحيات هذا الحساب.'};
 const choice=(id:Scope,Icon:Ic,title:string,hint:string)=><button type="button" role="radio" aria-checked={scope===id} key={id} className={'scope-card'+(scope===id?' on':'')} onClick={()=>setScope(id)}><Icon size={18} aria-hidden/><b>{title}</b><small>{hint}</small></button>;
 const docs=value.sections.includes('documents'),docsOff=value.caseScope!=='all';
 return <div className="pstudio">
  <nav className="pstudio-side" aria-label="أقسام الإعداد"><div className="pstudio-brand"><b>إعداد الحساب</b><small>اختر قسماً</small></div>
   {NAV.map(([id,label,Icon,status])=><button type="button" key={id} className={'pstudio-nav'+(part===id?' on':'')} aria-current={part===id?'page':undefined} onClick={()=>setPart(id)}><Icon size={17} aria-hidden/><span><b>{label}</b><small>{status}</small></span></button>)}</nav>
  <div className="pstudio-main">
   <header className="pstudio-head"><div><h3>{TITLES[part]}</h3><p className="subtitle">{HINTS[part]}</p></div>
    <div className="role-summary" role="status"><span><small>الصفحات</small><b>{opens.length?opens.map(p=>WORKSPACE_LABELS[p]).join('، '):'لا شيء بعد'}</b></span><span><small>القضايا</small><b>{scopeText}</b></span><span><small>العمليات</small><b>{value.canEdit?'قراءة وتعديل':'قراءة فقط'} · {value.canExport?'تصدير وطباعة':'دون تصدير'}</b></span></div></header>
   <div className="pstudio-body">
   {part==='account'&&account}
   {part==='role'&&<>
    <ViewEditor value={value} onChange={onChange} records={records} part="kind"/>
    <div className="role-grid" role="group" aria-label="الدور الوظيفي">{JOB_ROLES.map(r=>{const Icon=ROLE_ICONS[r.id];const on=roles.includes(r.id);return <button type="button" role="checkbox" aria-checked={on} key={r.id} className={'role-card'+(on?' on':'')} onClick={()=>pickRole(r.id)} title={r.hint}><Icon size={18} aria-hidden/><b>{r.label}</b>{on&&roles.length>1&&roles[0]===r.id&&<small>الأساسي</small>}</button>})}</div>
    {roles.map(id=><p className="role-hint" key={id}><b>{JOB_ROLES.find(r=>r.id===id)?.label.split(' — ')[0]}:</b> {JOB_ROLES.find(r=>r.id===id)?.hint}</p>)}
   </>}
   {part==='spaces'&&spaces}
   {part==='pages'&&<><ViewEditor value={value} onChange={onChange} records={records} part="pages"/>
    <label className={'checkbox-line'+(docsOff?' locked':'')} title={docsOff?'المستندات والأدلة تتطلب جميع القضايا':undefined}><input type="checkbox" checked={docs} disabled={docsOff} onChange={e=>patch({sections:e.target.checked?[...value.sections,'documents' as Section]:value.sections.filter(s=>s!=='documents')})}/>«المستندات والأدلة» (مستندات القضايا وأدلتها؛ تتطلب جميع القضايا)</label></>}
   {part==='window'&&<ViewEditor value={value} onChange={onChange} records={records} part="window"/>}
   {part==='cases'&&<>
    <div className="scope-grid" role="radiogroup" aria-label="نطاق القضايا">
     {choice('all',Globe,'جميع القضايا','الحالية والمستقبلية')}
     {choice('lawyer',Scale,'قضاياه فقط','حسب اسم المحامي في القضية')}
     {choice('picked',Picked,'قضايا تختارها','تحددها واحدة واحدة')}
     {choice('filter',Filter,'تصفية ثابتة','كما تصفّي في سجل الأحكام، ولا يغيّرها')}</div>
    {scope==='all'&&<p className="permission-summary" role="status">يرى كل قضايا المكتب (<b>{records.length}</b> الآن) وكل قضية جديدة.</p>}
    {scope==='lawyer'&&<div className="permission-lawyers">
     {!names.length&&<p className="notice" role="alert">{suggestLawyer?`لم يُعثر على «${suggestLawyer}» في خانة «المحامي» بالقضايا. `:''}اختر اسمه كما هو مكتوب في القضايا.</p>}
     <p className="permission-summary" role="status">يرى <b>{ownCount}</b> قضية الآن، وكل قضية جديدة أو منقولة باسم {names.length>1?'هؤلاء المحامين':'هذا المحامي'} تظهر له تلقائياً.{value.caseIds.length?` وأيضاً ${value.caseIds.length} قضية مختارة يدوياً.`:''}</p>
     <label className="field"><span>البحث عن اسم المحامي كما في القضايا</span><input value={lawyerSearch} onChange={e=>setLawyerSearch(e.target.value)} placeholder="اكتب جزءاً من الاسم"/></label>
     <div className="permission-cases">{lawyers.filter(([l])=>names.includes(l)||normalizeSearch(l).includes(normalizeSearch(lawyerSearch))).slice(0,12).map(([l,n])=><label key={l} className="permission-case"><input type="checkbox" checked={names.includes(l)} onChange={e=>patch({lawyerNames:e.target.checked?[...names,l]:names.filter(x=>x!==l)})} aria-label={'قضايا '+l}/><span><b>{l}</b><small>{n} قضية{l===suggested?' · اسم هذا الحساب':''}</small></span></label>)}</div>
     <p className="subtitle">إذا كُتب اسمه بأكثر من صيغة في القضايا، حدد كل الصيغ.</p></div>}
    {scope==='picked'&&<>
     <label className="field searchbox-field"><span>البحث لاختيار القضايا</span><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1)}} placeholder="الكود أو الرقم الآلي أو الموكل أو الخصم"/></label>
     <p className="subtitle" role="status">{value.caseIds.length} قضية محددة · {picked.length} نتيجة بحث</p>
     <div className="permission-cases">{rows.map(c=><label key={c.id} className="permission-case"><input type="checkbox" checked={value.caseIds.includes(c.id)} onChange={e=>patch({caseIds:e.target.checked?[...value.caseIds,c.id]:value.caseIds.filter(x=>x!==c.id)})} aria-label={`إتاحة القضية ${c.code||c.autoNumber||c.id}`}/><span><b>{c.code||'بلا كود'} · {c.autoNumber||'بلا رقم آلي'}{c.archived?' · مؤرشفة':''}</b><small>{clientName(c)} / {c.opponent||'خصم غير مسجل'}</small></span></label>)}</div>
     {!rows.length&&<p>لا توجد قضايا مطابقة.</p>}<PageNavigation page={current} pages={pages} total={picked.length} onChange={setPage}/>
     {!value.caseIds.length&&<p className="notice">لن تظهر له أي قضية حتى تختار له قضايا.</p>}</>}
    {scope==='filter'&&<div className="fixed-filter">
     <div className="fixed-filter-bar"><label className="searchbox"><Search size={16} aria-hidden/><input aria-label="بحث ثابت" value={filters.search} placeholder="ابحث بالكود، الرقم الآلي، الموكل… (اختياري)" onChange={e=>setFilter('search',e.target.value)}/></label>
      <p className="permission-summary" role="status">{hasFixed?<>يرى <b>{hits.length}</b> قضية من {records.length} الآن، وكل قضية تطابق لاحقاً. {describeExtraFilters(fixed)}</>:'اختر عاملاً واحداً على الأقل؛ دون عامل لا يرى أي قضية.'}</p></div>
     <CaseFilterFields records={records} clients={clients} filters={filters} onChange={setFilter} onClear={()=>patch({caseFilters:{}})} hasFilters={hasFixed} total={hits.length} alwaysOpen hide={['sessions','deadline']} extraHide={[]}/>
     {hasFixed&&<div className="fixed-hits" aria-label="القضايا المطابقة">{hitRows.map(c=><div key={c.id} className="fixed-hit"><b>{c.code||'بلا كود'}</b><span>{clientName(c)} / {c.opponent||'—'}</span><small>{[c.court,c.type,c.date].filter(Boolean).join(' · ')}</small></div>)}
      <PageNavigation page={hitCurrent} pages={hitPages} total={hits.length} onChange={setHitPage}/></div>}
     <p className="subtitle">مواعيد الطعن والجلسات القادمة تتغير كل يوم، فلا تُستعمل تصفية ثابتة.</p></div>}
   </>}
   {part==='ops'&&<>
    <div className="ops-grid">
     <label className={'power-option'+(value.canEdit?' on':'')}><input type="checkbox" aria-label="السماح بالتعديل في الأقسام المتاحة" checked={value.canEdit} onChange={e=>patch({canEdit:e.target.checked})}/><span><b>السماح بالتعديل في الأقسام المتاحة</b><small>دونه يصبح الحساب للقراءة فقط.</small></span></label>
     <label className={'power-option'+(value.canExport?' on':'')}><input type="checkbox" aria-label="السماح بتصدير التقارير وطباعتها" checked={value.canExport} onChange={e=>patch({canExport:e.target.checked})}/><span><b>السماح بتصدير التقارير وطباعتها</b><small>التصدير إلى Excel والطباعة من الصفحات المتاحة.</small></span></label>
     <label className={'power-option'+(mayDownload(value)?' on':'')}><input type="checkbox" aria-label="السماح بتنزيل ملفات المكتب" checked={mayDownload(value)} onChange={e=>patch({view:withDownloads(value.view,e.target.checked)})}/><span><b>السماح بتنزيل ملفات المكتب</b><small>مستندات القضايا وصفحة «الملفات». دونه يعرضها داخل مواثيق بلا تنزيل ولا طباعة.</small></span></label></div>
    {(grantable.length>0||!!powers.length)&&<><h4 className="ops-title">صلاحيات الإدارة</h4><p className="subtitle">ينوب عن المالك فيما تختاره. تمنح فقط ما تملكه، ولا يعدّل أحد حساب المالك.</p>
     <div className="power-grid">{GRANTABLE_POWERS.map(p=>{const on=powers.includes(p),can=grantable.includes(p);return <label key={p} className={'power-option'+(on?' on':'')+(can?'':' locked')} title={can?undefined:'لا تملك هذه الصلاحية لتمنحها'}><input type="checkbox" checked={on} disabled={!can} onChange={e=>patch({adminPowers:e.target.checked?[...powers,p]:powers.filter(x=>x!==p)})}/><span><b>{ADMIN_POWERS[p].label}</b><small>{ADMIN_POWERS[p].hint}</small></span></label>})}</div></>}
   </>}
   {part==='history'&&history}
   </div>
  </div>
 </div>;
}
