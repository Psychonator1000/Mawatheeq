import {Eye,EyeOff,Lock,MousePointerClick,UserRound,Briefcase,Scale,BookOpenCheck,LayoutDashboard,FileSearch,MessagesSquare,PauseCircle,FileX,ShieldCheck,Search,ClipboardCheck,TriangleAlert,
 Building2,ChartNoAxesCombined,BarChart3,Mail,FolderOpen,CalendarClock,CalendarCheck,CalendarDays,CheckCheck,ClipboardList,Landmark,FileText,MessageCircle,
 ScanEye,BookOpen,Gavel,Layers,History,Clock3,HandCoins,Wallet,Users,Tag,FileSignature,Copy,BriefcaseBusiness} from 'lucide-react';
import BrandLogo from './brand-logo';
import {ACCOUNT_KINDS,DEFAULT_TEMPLATE,VIEW_ITEMS,VIEW_TEMPLATES,itemGranted,itemMode,mayDownload,nextItemMode,viewMode,withDownloads,withItemMode,type AccountKind,type ViewItem,type ViewMode,type ViewSettings} from '@/lib/view-map';
import type {Permissions} from '@/lib/permissions';
import type {CaseRecord} from '@/lib/domain';
import {useEffect,useMemo,useRef,useState} from 'react';
import {normalizeSearch} from '@/lib/case-browse';

const KIND_ICONS:Record<AccountKind,typeof Eye>={staff:Briefcase,lawyer:Scale,counsel:BookOpenCheck,client:UserRound};
const MODE_LABEL:Record<ViewMode,string>={show:'ظاهر',read:'اطلاع فقط',hide:'مخفي'};
const DAILY_HINT:Record<ViewMode,string>={show:' (يكتب تقريره اليومي)',read:' (يرى يومه دون تقرير)',hide:''};
const cards=VIEW_ITEMS.filter(i=>i.kind==='card'),fieldsOf=(card:string)=>VIEW_ITEMS.filter(i=>i.parent===card);
// The cases workspace's side list as it really is (components/workspace.tsx «Nav»), and the pages opened from inside
// other pages, so the employee's screen is set where it is seen (owner, 30 November 2026: «try to mimic how the actual
// work space looks like so I don't get confused»).
const ICONS:Record<string,typeof Eye>={'page:overview':LayoutDashboard,'page:cases':Scale,'page:study':FileSearch,'page:consultations':MessagesSquare,'page:stayed':PauseCircle,
 'page:noContract':FileX,'page:verification':ShieldCheck,'page:conflicts':Search,'page:daily':ClipboardCheck,'page:postingErrors':TriangleAlert,'page:look':ScanEye,'page:clients':Building2,
 'page:summary':ChartNoAxesCombined,'page:analytics':BarChart3,'ws:mail':Mail,'page:paper':FolderOpen,'page:posting':CalendarClock,'page:followup':CalendarCheck,
 'page:deadlines':CalendarDays,'page:work':CheckCheck,'page:roll':ClipboardList,'page:adminWork':BriefcaseBusiness,'page:judgments':Landmark,'page:statements':FileText,'ws:chat':MessageCircle};
const SIDE:[string,string[]][]=[['',['page:overview']],['القضايا',['page:cases','page:roll','page:adminWork','page:study','page:consultations','page:stayed','page:noContract','page:verification','page:conflicts']],
 ['الجلسات والمواعيد',['page:daily','page:postingErrors','page:look']],['الموكلون والتقارير',['page:clients','page:summary','page:analytics']],['بريدي وملفاتي',['ws:mail','page:paper']]];
const INSIDE:[string,string[]][]=[['من «مهام اليوم والتقرير»',['page:posting','page:followup','page:deadlines','page:work']],['من أزرار «سجل الأحكام»',['page:judgments','page:statements']]];
const byId=(id:string)=>VIEW_ITEMS.find(i=>i.id===id)!;
// The case window's side list as it really is (components/case-detail.tsx), in its groups and with its icons, and the
// icons of the cards of «بيانات القضية» (owner, 8 December 2026: «see this screen? add it in the permission section»).
const RAIL:[string,[string,typeof Eye][]][]=[['الملف',[['tab:case',FileText],['tab:summary',BookOpen],['tab:files',FolderOpen],['tab:discussion',MessagesSquare]]],
 ['سير الدعوى',[['tab:sessions',Gavel],['tab:stages',Layers],['tab:history',History],['tab:timeline',Clock3]]],
 ['بعد الحكم',[['tab:execution',Scale],['tab:collections',HandCoins],['tab:finance',Wallet]]],['المراجعة',[['tab:verification',ShieldCheck]]]];
for(const [,ids] of RAIL)for(const [id,Icon] of ids)ICONS[id]=Icon;
const CARD_ICONS:Record<string,typeof Eye>={'card:parties':Users,'card:judgment':Gavel,'card:classify':Tag,'card:contract':FileSignature,'card:stay':PauseCircle};
const WIDE=new Set(['field:ruling','field:subject','field:notes']);

/**
 * «ما يراه في البرنامج»: the account's screen as it will look, live. Each page, tab, card and field is a button: a
 * click turns it from shown to read-only to hidden and back. Hidden items stay in place, greyed, so they can be turned
 * back on. A page whose section is not granted is shown off; a click grants it (see `toggle`).
 */
/** `part` splits the editor so the dialog can keep the preview still beside the scrolling controls. */
export default function ViewEditor({value,onChange,records=[],part}:{value:Permissions;onChange:(v:Permissions)=>void;records?:CaseRecord[];part:'kind'|'pages'|'window'}){
 // The client files on the cases, with how many cases each has: a client account sees the cases of the files ticked here.
 const files=useMemo(()=>{const m=new Map<string,{name:string;n:number}>();for(const c of records){const id=String(c.clientEntityId||'');if(!id)continue;const f=m.get(id)||{name:String(c.clientEntityName||c.client||''),n:0};f.n++;m.set(id,f)}
  return [...m].map(([id,f])=>({id,...f})).sort((a,b)=>b.n-a.n)},[records]);
 const [fileSearch,setFileSearch]=useState('');
 const view:ViewSettings=value.view||{},kind:AccountKind=value.accountKind||'staff';
 const set=(next:ViewSettings)=>onChange({...value,view:next});
 const granted=(i:ViewItem)=>itemGranted(value,i);
 // A click on an item that is not granted grants its section and shows that item alone (the section's other pages in
 // the side list stay hidden until clicked); hiding the last shown page of a section takes the section away, so the
 // server refuses it too, not only the menu. Pressing and dragging gives every item passed over the same setting.
 const latest=useRef(value);useEffect(()=>{latest.current=value});
 const commit=(v:Permissions)=>{latest.current=v;onChange(v)};
 const modeOf=(v:Permissions,i:ViewItem):ViewMode=>itemMode(v,i);
 const withMode=(v:Permissions,i:ViewItem,mode:ViewMode):Permissions=>withItemMode(v,i,mode);
 const nextMode=(v:Permissions,i:ViewItem,readable:boolean):ViewMode=>nextItemMode(v,i,readable);
 const paint=useRef<{mode:ViewMode;seen:Set<string>}|null>(null);
 const startPaint=(e:React.PointerEvent,i:ViewItem,readable:boolean)=>{
  if(e.button!==0)return;e.preventDefault();
  const mode=nextMode(latest.current,i,readable);commit(withMode(latest.current,i,mode));
  paint.current={mode,seen:new Set([i.id])};
  const move=(ev:PointerEvent)=>{const el=(document.elementFromPoint(ev.clientX,ev.clientY) as HTMLElement|null)?.closest<HTMLElement>('[data-ve]'),p=paint.current;
   if(!el||!p||p.seen.has(el.dataset.ve!))return;p.seen.add(el.dataset.ve!);const it=VIEW_ITEMS.find(x=>x.id===el.dataset.ve);if(!it)return;
   const m=p.mode==='read'&&el.dataset.readable!=='1'?'show':p.mode;if(modeOf(latest.current,it)!==m)commit(withMode(latest.current,it,m))};
  const up=()=>{paint.current=null;removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up)};
  addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up);
 };
 const item=(i:ViewItem,cls='',readable=true,withIcon=false)=>{
  const own=view[i.id]||'show',mode=itemMode(value,i),off=!granted(i);
  const inherited=mode!==own&&!off&&i.id!=='page:daily';
  return <button type="button" key={i.id} data-ve={i.id} data-readable={readable?'1':undefined} className={'ve-item ve-'+mode+(inherited?' ve-inherited':'')+(off?' ve-off':'')+' '+cls}
   title={off?`${i.label}: غير ممنوح. اضغط لمنحه`:`${i.label}: ${MODE_LABEL[mode]}${i.id==='page:daily'?DAILY_HINT[mode]:''}${inherited?' (من الأعلى)':''}. اضغط للتغيير، أو اضغط واسحب لتغيير عدة عناصر معاً`}
   aria-label={`${i.label}: ${off?'غير ممنوح':MODE_LABEL[mode]}`} onPointerDown={e=>startPaint(e,i,readable)}
   // A press with the mouse or a finger is handled above; Enter or Space on the keyboard arrives here alone.
   onClick={e=>{if(e.detail===0)commit(withMode(latest.current,i,nextMode(latest.current,i,readable)))}}>
   {withIcon&&ICONS[i.id]&&(()=>{const I=ICONS[i.id];return <I aria-hidden size={15} className="ve-icon"/>})()}<span>{i.label}</span>{mode==='read'?<Lock aria-hidden size={12}/>:mode==='hide'?<EyeOff aria-hidden size={12}/>:null}</button>};
 // A quick template changes what is seen, never whether the office's files may be saved.
 const keep=(v:ViewSettings)=>withDownloads(v,mayDownload(value));
 const applyKind=(k:AccountKind)=>{const t=VIEW_TEMPLATES.find(x=>x.id===DEFAULT_TEMPLATE[k]);onChange({...value,accountKind:k,view:t?keep(t.view):view,...(k==='client'?{canEdit:false,canExport:false,caseScope:'selected' as const}:{})})};
 const same=(a:ViewSettings,b:ViewSettings)=>{const ka=Object.keys(a),kb=Object.keys(b);return ka.length===kb.length&&ka.every(k=>a[k]===b[k])};
 const clientPart=kind==='client'&&<div className="ve-client">
   <p className="notice">حساب الموكل للاطلاع فقط، ويرى قضايا ملفات الموكل المختارة هنا فقط، وتنضم إليه قضاياها الجديدة تلقائياً. ما تخفيه أعلاه لا يُرسل إلى جهازه أصلاً.</p>
   <label className="field"><span>ملف الموكل الذي يرى قضاياه</span><input value={fileSearch} onChange={e=>setFileSearch(e.target.value)} placeholder="ابحث باسم الموكل"/></label>
   <div className="ve-files">{files.filter(f=>!fileSearch||normalizeSearch(f.name).includes(normalizeSearch(fileSearch))||(value.clientEntityIds||[]).includes(f.id)).slice(0,40).map(f=>{const on=(value.clientEntityIds||[]).includes(f.id);
    return <label key={f.id} className={'checkbox-line'+(on?' on':'')}><input type="checkbox" checked={on} onChange={e=>onChange({...value,clientEntityIds:e.target.checked?[...(value.clientEntityIds||[]),f.id]:(value.clientEntityIds||[]).filter(x=>x!==f.id)})}/> {f.name} <small>({f.n} قضية)</small></label>})}</div>
   {!(value.clientEntityIds||[]).length&&<p className="notice">اختر ملف موكل واحداً على الأقل قبل الحفظ.</p>}
  </div>;
 const legend=<div className="ve-legend"><span className="ve-item ve-show">ظاهر</span><span className="ve-item ve-read">اطلاع فقط <Lock size={12}/></span><span className="ve-item ve-hide">مخفي <EyeOff size={12}/></span></div>;
 const kindPart=<section className="view-editor-controls" aria-label="نوع الحساب">
  <div className="ve-row" role="group" aria-label="نوع الحساب">{(Object.keys(ACCOUNT_KINDS) as AccountKind[]).map(k=>{const Icon=KIND_ICONS[k];return <button type="button" key={k} title={ACCOUNT_KINDS[k].hint} className={'btn ve-choice'+(kind===k?' primary':'')} aria-pressed={kind===k} onClick={()=>applyKind(k)}><Icon size={14}/> {ACCOUNT_KINDS[k].label}</button>})}</div>
  {clientPart}</section>;
 // The side list as the employee will see it, the pages opened from inside pages, and the chat button of the top bar.
 const pagesPart=<section className="view-editor ve-pages" aria-label="ما يراه في البرنامج">
  <div className="ve-pages-grid">
   <aside className="ve-side ve-side-real" aria-label="القائمة الجانبية"><div className="ve-brand"><BrandLogo/><div><b>MAWATHEEQ</b><small>كما يراها في القائمة الجانبية</small></div></div>
    <div className="ve-side-scroll">{SIDE.map(([g,ids])=><div key={g||'top'} className="ve-group">{g&&<small>{g}</small>}{ids.map(id=>item(byId(id),'ve-page',id!=='page:paper'&&id!=='ws:mail',true))}</div>)}</div></aside>
   <div className="ve-pages-side">
    <div className="ve-topbar" aria-label="أعلى الصفحة"><small>أعلى الصفحة</small>{item(byId('ws:chat'),'ve-page ve-top',false,true)}</div>
    {INSIDE.map(([g,ids])=><div key={g} className="ve-inside"><small>{g}</small><div className="ve-inside-items">{ids.map(id=>item(byId(id),'ve-page ve-in',true,true))}</div></div>)}
    <div className="ve-row" role="group" aria-label="قوالب العرض"><small>قوالب سريعة:</small>{VIEW_TEMPLATES.filter(t=>t.id!=='client').map(t=><button type="button" key={t.id} title={t.hint} className={'btn ve-choice'+(same(view,keep(t.view))?' primary':'')} onClick={()=>set(keep(t.view))}>{t.label}</button>)}</div>
    {legend}
    <p className="subtitle"><MousePointerClick size={14} aria-hidden/> اضغط صفحة لتغييرها: ظاهر ← اطلاع فقط ← مخفي، أو اضغط واسحب فوق عدة صفحات. «مهام اليوم والتقرير» ظاهرة: يكتب تقريره؛ اطلاع فقط: يرى يومه دون تقرير.</p>
   </div></div></section>;
 // The case window as it opens, laid out as the real one: the case's summary column, the side list of tabs in its groups,
 // and the cards of «بيانات القضية» with their fields where they sit in the form. Every tab, card and field is a button.
 const windowPart=<section className="view-editor ve-window" aria-label="نافذة القضية كما يراها">
  <div className="ve-window-bar"><small className="ve-cw-hint"><MousePointerClick size={14} aria-hidden/> اضغط للتغيير، أو اضغط واسحب فوق عدة عناصر معاً.</small>{legend}</div>
  <div className="ve-cw">
   <aside className="ve-cw-pin" aria-hidden><b>اسم الموكل</b><small>ضد الخصم</small><span className="ve-cw-status">حالة الملف</span>
    <div className="ve-cw-ids">{['رقم القضية','الرقم الآلي','كود المكتب'].map(l=><span key={l}><Copy size={11}/><small>{l}</small><i/></span>)}</div>
    <div className="ve-cw-facts">{['صفة الموكل','النتيجة','تاريخ الحكم','المحامي','التصنيف'].map(l=><span key={l}><small>{l}</small><i/></span>)}</div>
    <div className="ve-cw-steps"><i/><i/><i/></div><small className="ve-cw-note">الملخص الجانبي يتبع الحقول التي يراها</small></aside>
   <nav className="ve-cw-rail" aria-label="تبويبات نافذة القضية">{RAIL.map(([g,ids])=><div key={g} className="ve-cw-group"><small>{g}</small>
    {ids.map(([id])=>item(byId(id),'ve-tab ve-cw-tab',true,true))}</div>)}</nav>
   <div className="ve-cw-body">{cards.map(c=>{const mode=viewMode(view,c.id),Icon=CARD_ICONS[c.id]||FileText;return <div key={c.id} className={'ve-cw-card ve-'+mode}>
    <div className="ve-cw-card-head"><span className="ve-cw-card-icon"><Icon aria-hidden size={15}/></span>{item(c,'ve-card-title')}</div>
    <div className="ve-cw-fields">{fieldsOf(c.id).map(f=>item(f,'ve-field'+(WIDE.has(f.id)?' ve-wide':'')))}</div></div>})}</div>
  </div>
 </section>;
 if(part==='kind')return kindPart;
 if(part==='pages')return pagesPart;
 return windowPart;
}
