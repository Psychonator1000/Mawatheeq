'use client';
import {PortalButton} from './moj-portal';
import {track} from '@/lib/activity-log';
import CopyChip from './copy-chip';
import {normalizeSearch} from '@/lib/case-browse';
import {LIVE_EVENT,pollEvery,startLive,userIdle} from '@/lib/live';
import React,{useState,useEffect,useLayoutEffect,useMemo,useRef,useContext,useImperativeHandle,lazy,Suspense,Activity} from 'react';
import {ChevronDown,ScanEye,Trash2,LayoutDashboard,Scale,Gavel,ShieldCheck,CalendarDays,ChartNoAxesCombined,Settings,Search,Plus,Download,Upload,ArrowLeft,ArrowRight,ChevronLeft,ArrowUpLeft,ArrowUp,ArrowDown,ArrowUpDown,RefreshCw,Printer,LoaderCircle,AlertCircle,Building2,CheckCheck,Save,CalendarClock,TriangleAlert,ClipboardList,Users,CalendarCheck,FileText,MessagesSquare,Landmark,FileX,FileSearch,PauseCircle,ClipboardCheck,CircleHelp,ListChecks} from 'lucide-react';
import {ArchiveDrawer} from './archive-drawer-icon';
import {SidebarProvider,Sidebar,SidebarHeader,SidebarContent,SidebarMenu,SidebarMenuItem,SidebarMenuButton,SidebarGroup,SidebarTrigger,useSidebar} from '@/components/ui/sidebar';
import {Table,TableHeader,TableRow,TableHead,TableBody,TableCell} from '@/components/ui/table';
import {Tabs,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {Toaster} from '@/components/ui/sonner';
import {toast} from 'sonner';
import PageNavigation from './page-navigation';
import CaseFilterFields,{baseOptions} from './case-filters';
// The monthly chart (and its charting library) loads only when the overview shows it.
const MonthlyCases=lazy(()=>import('./monthly-cases'));
import CasePulse from './case-pulse';
import {Meter,Steps} from './pulse';
import {CASE_STEPS,caseLine} from '@/lib/case-line';
import ClientDirectory from './client-directory';
import {clientName,enrichCase,type ClientEntity} from '@/lib/clients';
import {fileStatusOf,EMPTY_CASE_FILTERS,NO_EXTRA_FILTERS,matchesCaseFilters,bookedHearings,caseFiltersHash,caseLinkFilters,caseMonthFilters,needsAutoNumber,DEFAULT_CASE_SORT,type CaseFilters,type CaseSort,type CaseSortKey} from '@/lib/case-browse';
import {clampPage} from '@/lib/pagination';
import {CaseRecord,Rules,DEFAULT_RULES,caseState,emptyCase,formatDate,todayISO,remainingDaysLabel,TYPES,inCaseCategory,newCategoryCase,type CaseCategory,caseCode} from '@/lib/domain';
import {Choice,Field,DateField,Badge,Empty,Count,api,saveBlob} from './shared';
import CaseDetail from './case-detail';
import {openRow} from './desk/frame';
import DeskBar,{type BarSection} from './desk/bar';
import DeskCases,{type Row as DeskRow} from './desk/cases';
import {glide,opening} from '@/lib/glide';
import {useBack} from '@/lib/back';
import {deskCase,leaveDeskCase,setDeskCase,showDeskTab,useDeskCase} from '@/lib/desk-case';
import {useLook} from '@/lib/use-look';
import {DeskWaiting} from './desk/waiting';
import {DeskDress} from './desk/dress';
import {casePulse} from '@/lib/case-line';
import {fullCaseRows,isTrimmed,storedCases} from '@/lib/shared-backend';
import {sharedBackend} from '@/lib/client-api';
import OfficeWork from './office-work';
import OfficeVerification,{OfficeSummary,type ReviewSelection} from './office-verification';
import OfficeConflicts from './office-conflicts';
import {ReviewDot} from './office-shared';
import WorkbookImport from './workbook-import';
import JudgmentRoll from './judgment-roll';
import {COURTS,PERSON_ROLES,suggestions} from '@/lib/choices';
import type {RollCase} from '@/lib/judgment-roll';
import {LEVEL_TITLE,currentLevel} from '@/lib/case-stages';
import {loadOffice as fetchOffice,exportOfficeData} from '@/lib/office-api';
import {type FileReviewState,type OfficeData,type Review,type WorkItem,ANALYSIS_LABELS,FILE_REVIEW_LABELS,fileReviews,fileReviewState,reviewStatus,workClosed} from '@/lib/office';
import FileReview,{FileMark} from './file-review';
import {SelectList} from './filter-select';
import AdminWorkFilter from './admin-work-filter';
import MoreActions from './more-actions';
import {ALL_POWERS,canOpen,canReadCases,readsAllReports,canManageStaff,canDistribute,canCheck,canManageRecords,canCreateCases,canEditClients,NO_ACCESS,FULL_ACCESS,fixedFilters,type Permissions} from '@/lib/permissions';
import {canSee,effectiveView} from '@/lib/view-map';
import {localRequest,commentRequest,officeRequest} from '@/lib/local-auth';
import NotificationBell from './notification-bell';
import {Mail as MailIcon,FolderOpen as PaperIcon,UserRoundSearch,BriefcaseBusiness} from 'lucide-react';
import MailBell from './mail/mail-bell';
import {openMail,useMailAvailable,useMailCounts} from '@/lib/mail';
const PaperFilesPage=lazy(()=>import('./paper-files-page'));
const StaffActivity=lazy(()=>import('./staff-activity'));
import {DeletedCases} from './case-delete';
import TopbarClock from './topbar-clock';
import AccountMenu,{AccountContext} from './account-menu';
import {AssistantSlot,ChatSlot,PaperSlot,PrepSlot,TicketSlot} from './chat-slot';
import PageHelp,{pageHelp} from './page-help';
import ShortcutsDialog from './shortcuts-dialog';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from './ui/dialog';
import {setCaseOrigin} from '@/lib/case-origin';
import {readSnapshot,writeSnapshot} from '@/lib/boot-cache';
import {MorningCard} from './night';
import {OPEN_EVENT,emptyWorkspace,openWorkspace,paperFocus,pendingOpen,requestOpen,takeOpen} from '@/lib/open-record';
import {useOfficeAway} from '@/lib/office-watch';
import {lawyerLabels,lawyerKey} from '@/lib/lawyer-match';
import {recentCaseIds,rememberCase} from '@/lib/recent';
import QuickSearch from './quick-search';
import {buildNotices,type Notice} from '@/lib/notifications';
import {deskCount,setReportDesk,useReportDesk} from '@/lib/report-waiting';
import type {Mistake} from '@/lib/sitting-checks';
import {commentsAvailable,fetchMentions,type MentionFeed} from '@/lib/comments';
import BrandLogo from './brand-logo';
import {arCompare,code2Parts} from '@/lib/domain';
import RollImport from './roll-import';
import RegisterImport from './register-import';
import {EXCEL_ACCEPT} from '@/lib/excel-files';
import {DESK_PAGES,hearingsByCase,postingErrors,withoutContract,workflowOf,type DeskPage} from '@/lib/case-desk';
import {listCases} from '@/lib/case-list';
const CaseDesk=lazy(()=>import('./case-desk'));
const RollDistribute=lazy(()=>import('./roll-distribute'));
const SittingChecks=lazy(()=>import('./sitting-checks'));
const SittingsRegister=lazy(()=>import('./register-pages').then(m=>({default:m.SittingsRegister})));
const AdminRegister=lazy(()=>import('./register-pages').then(m=>({default:m.AdminRegister})));
const DayDesk=lazy(()=>import('./day-desk'));
const DESK_ICONS:Record<DeskPage,React.ElementType>={adminWork:BriefcaseBusiness,posting:CalendarClock,postingErrors:TriangleAlert,look:ScanEye,roll:ClipboardList,followup:CalendarCheck,statements:FileText,consultations:MessagesSquare,judgments:Landmark,noContract:FileX,study:FileSearch,stayed:PauseCircle,summary:ChartNoAxesCombined};
/** Desk pages opened from the judgments register's own buttons rather than the sidebar. */
// The sittings' roll and the administrative works sit in the sidebar under the register (owner, 10 December 2026: «add
// here sittings and one for edary. so that it becomes organized»), and stay among the register's buttons too.
const FROM_REGISTER:DeskPage[]=['judgments','statements'];
const isDesk=(v:string):v is DeskPage=>DESK_PAGES.some(d=>d[0]===v);
// Pages laid out on one screen: the page itself never scrolls, the lists inside it do.
const onDesk=(v:string)=>isDesk(v)||['distribute','check','overview','cases','deadlines','daily','analytics','work','verification','activity','clients'].includes(v);
/** Pages opened from «مهام اليوم والتقرير» rather than the sidebar: they belong to it, and lead back to it. */
const DAY_CHILDREN=['work','deadlines','posting','followup'];
const dayChild=(v:string)=>sharedBackend&&DAY_CHILDREN.includes(v);
const NAV=[{id:'overview',label:'نظرة عامة',icon:LayoutDashboard},{id:'cases',label:'سجل الأحكام',icon:Scale},...(sharedBackend?[{id:'daily',label:'مهام اليوم والتقرير',icon:ClipboardCheck}]:[]),{id:'clients',label:'الموكلون',icon:Building2},{id:'deadlines',label:'المواعيد والمتابعة',icon:CalendarDays},{id:'analytics',label:'التحليل والإحصائيات',icon:ChartNoAxesCombined},...(sharedBackend?[{id:'verification',label:'التحقق من القضايا',icon:ShieldCheck},{id:'work',label:'المهام والجلسات',icon:CheckCheck},{id:'conflicts',label:'فحص الأطراف',icon:Search},{id:'activity',label:'نشاط الموظفين',icon:UserRoundSearch}]:[])];
/** The side menu's folded sections, by title, remembered in this browser. */
const NAV_CLOSED='mawatheeq.nav-closed';
const readNavClosed=():string[]=>{try{const v=JSON.parse(localStorage.getItem(NAV_CLOSED)||'[]');return Array.isArray(v)?v:[]}catch{return []}};
type MenuItem={id:string;label:string;icon:React.ElementType;count?:number;alert?:boolean};
type MenuFacts={total:number;errors:number;/** Daily reports to confirm, and one's own that came back. */reports:number;access:Permissions;owner:boolean;deletes?:boolean;/** «مطابقة الجلسات», for whoever holds the right. */checks?:boolean;/** «توزيع الرول» as a page of the menu: for a lead who does not have the register it is a button of. */hands?:boolean;mail:number|null};
/** The pages this account may open, by id: the side menu and the new page's bar pick theirs from the same list. */
function menuPages({total,errors,reports,access,owner,mail,deletes=false,checks=false,hands=false}:MenuFacts){
 const page=new Map<string,MenuItem>([...NAV.filter(n=>canOpen(access,n.id,owner)).map(n=>[n.id,{...n,...(n.id==='daily'?{count:reports||undefined,alert:true}:{count:n.id==='cases'?total:undefined})}] as [string,MenuItem]),
  ...(canOpen(access,'cases',owner)?DESK_PAGES.filter(([id])=>!FROM_REGISTER.includes(id)&&(id!=='look'||sharedBackend)&&(id!=='summary'||canOpen(access,'clients',owner))).map(([id,label])=>[id,{id,label,icon:DESK_ICONS[id],count:id==='postingErrors'&&errors>0?errors:undefined,alert:true}] as [string,MenuItem]):[]),
  ...(mail!==null?[['mail',{id:'mail',label:'البريد',icon:MailIcon,count:mail||undefined,alert:true}] as [string,MenuItem]]:[]),
  ...(sharedBackend?[['paper',{id:'paper',label:'ملفاتي الورقية',icon:PaperIcon}] as [string,MenuItem]]:[]),
  ...(checks?[['check',{id:'check',label:'مطابقة الجلسات',icon:ListChecks}] as [string,MenuItem]]:[]),
  ...(hands?[['distribute',{id:'distribute',label:'توزيع الرول',icon:Users}] as [string,MenuItem]]:[]),
  // «القضايا المحذوفة» for the office's owners (owner, 20 December 2026: «add it as a section only for admins here»).
  ...(deletes?[['deleted',{id:'deleted',label:'القضايا المحذوفة',icon:Trash2}] as [string,MenuItem]]:[]),
  ...(canOpen(access,'settings',owner)?[['settings',{id:'settings',label:'الإعدادات والبيانات',icon:Settings}] as [string,MenuItem]]:[])]);
 return (ids:string[])=>ids.map(id=>page.get(id)).filter((x):x is MenuItem=>!!x&&(x.id==='check'||x.id==='distribute'||canSee(effectiveView(access),'page:'+x.id)));
}
/** The new bar's sections: the same pages as the side menu's, each under the icon of its subject; the mail is with the icons at the top (owner, 28 December 2026: «move it to the top»). */
const BAR:{key:string;label:string;icon:React.ElementType;ids:string[]}[]=[
 {key:'today',label:'اليوم',icon:LayoutDashboard,ids:['overview',...(sharedBackend?['daily']:[])]},
 {key:'cases',label:'القضايا',icon:Scale,ids:['cases','adminWork','study','consultations','stayed','noContract','verification','conflicts','deleted']},
 {key:'sittings',label:'الجلسات',icon:CalendarDays,ids:['roll','distribute',...(sharedBackend?['check','postingErrors','look']:['posting','postingErrors','followup','deadlines'])]},
 {key:'clients',label:'الموكلون',icon:Building2,ids:['clients']},
 {key:'reports',label:'التقارير',icon:ChartNoAxesCombined,ids:['summary','analytics']},
 {key:'paper',label:'ملفاتي',icon:PaperIcon,ids:['paper']}];
function barSections(facts:MenuFacts):BarSection[]{const pick=menuPages(facts);
 return BAR.map(({ids,...b})=>({...b,items:pick(ids)})).filter(b=>b.items.length).map(b=>({...b,home:b.items[0].id}))}
function Nav({view,go,total,errors,reports,access,owner,mail,deletes=false,checks=false,hands=false}:{view:string;go:(s:string)=>void}&MenuFacts){
 const {setOpenMobile}=useSidebar(),[closed,setClosed]=useState<string[]>(readNavClosed),[q,setQ]=useState(''),[active,setActive]=useState(0),box=useRef<HTMLInputElement>(null);
 type Item=MenuItem;
 // Every page in two short groups, small enough to fit the screen; the box filters them and «/» puts the cursor in it.
 // Pages grouped by what they are about, so related pages sit together: the cases, the hearings and dates, the clients and
 // reports, then your own mail and paper files. Pages you cannot open drop out, and empty groups with them.
 const pick=menuPages({total,errors,reports,access,owner,mail,deletes,checks,hands});
 const groups:{title:string;items:Item[]}[]=[
  {title:'',items:pick(['overview'])},
  {title:'القضايا',items:pick(['cases','roll','adminWork','study','consultations','stayed','noContract','verification','conflicts','deleted'])},
  // Online, the day's missions and report replace the separate hearing pages (still reachable from it and by search).
  {title:'الجلسات والمواعيد',items:pick(sharedBackend?['daily','distribute','check','postingErrors','look']:['posting','postingErrors','followup','deadlines'])},
  // «نشاط الموظفين» lives in «فريق المكتب» (owner, 16 December 2026: «move this to employee setup»).
  {title:'الموكلون والتقارير',items:pick(['clients','summary','analytics'])},
  {title:'بريدي وملفاتي',items:pick(['mail','paper'])},
  {title:'',items:pick(['settings'])}];
 const term=normalizeSearch(q.trim()),hits=term?groups.flatMap(g=>g.items).filter(n=>normalizeSearch(n.label).includes(term)):[];
 // A section folds at its heading (owner, 25 December 2026: «let's make these expandable»); all open until folded. Going to
 // a page from the box opens its section, and a folded one still shows its alerts and that the page shown is in it.
 const fold=(title:string,shut:boolean)=>setClosed(c=>{const next=[...c.filter(x=>x!==title),...(shut?[title]:[])];try{localStorage.setItem(NAV_CLOSED,JSON.stringify(next))}catch{/* this visit only */}return next});
 const open=(id:string)=>{const home=groups.find(g=>g.items.some(n=>n.id===id))?.title;if(home&&closed.includes(home))fold(home,false);go(id);setOpenMobile(false);setQ('')};
 const here=(id:string)=>view===id||(id==='roll'&&view==='distribute'&&!hands)||(id==='daily'&&dayChild(view));
 useEffect(()=>{const key=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!t?.closest('input,textarea,select,[contenteditable=true]')&&!document.querySelector('[role=dialog]')){e.preventDefault();box.current?.focus()}};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[]);
 const row=(n:Item,i?:number)=><SidebarMenuItem key={n.id}><SidebarMenuButton className={'nav-button'+(i===active&&term?' nav-hit':'')} isActive={here(n.id)} onClick={()=>open(n.id)}><n.icon/><span>{n.label}</span>{!!n.count&&<span className={'nav-count'+(n.alert?' alert':'')}>{n.count}</span>}</SidebarMenuButton></SidebarMenuItem>;
 return <><div className="sidebar-rail" aria-hidden="true"><i/></div><SidebarHeader className="p-0"><div className="sidebar-brand"><BrandLogo/><div><div className="brand-en">MAWATHEEQ</div><div className="brand-ar">للاستشارات القانونية<br/>وأعمال المحاماة</div></div></div>
  <label className="nav-go"><Search size={14} aria-hidden/><input ref={box} value={q} onChange={e=>{setQ(e.target.value);setActive(0)}} aria-label="انتقل إلى صفحة" placeholder="انتقل إلى…" autoComplete="off"
   onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setActive(a=>Math.min(a+1,hits.length-1))}else if(e.key==='ArrowUp'){e.preventDefault();setActive(a=>Math.max(a-1,0))}else if(e.key==='Enter'&&hits[active]){e.preventDefault();open(hits[active].id);box.current?.blur()}else if(e.key==='Escape'){setQ('');box.current?.blur()}}}/><kbd>/</kbd></label></SidebarHeader>
  <SidebarContent className={term?undefined:'nav-fill'} style={term?undefined:{'--nav-n':groups.reduce((t,g)=>t+g.items.length,0),'--nav-g':groups.filter(g=>g.items.length&&g.title).length} as React.CSSProperties}>{term?<SidebarGroup className="px-3 py-0"><SidebarMenu>{hits.length?hits.map((n,i)=>row(n,i)):<p className="nav-none">لا توجد صفحة بهذا الاسم</p>}</SidebarMenu></SidebarGroup>
   :groups.filter(g=>g.items.length).map((g,k)=>{const shut=!!g.title&&closed.includes(g.title),alerts=g.items.reduce((t,n)=>t+(n.alert&&n.count||0),0);
    return <div key={k} className="nav-block" data-shut={shut||undefined}>{g.title&&<button type="button" className={'nav-section'+(shut&&g.items.some(n=>here(n.id))?' here':'')} aria-label={'قسم '+g.title} aria-expanded={!shut} title={shut?'فتح القسم':'طي القسم'} onClick={()=>fold(g.title,!shut)}><span>{g.title}</span>{shut&&alerts>0&&<i className="nav-count alert">{alerts}</i>}<ChevronDown size={14} aria-hidden/></button>}
     <div className="nav-drawer" inert={shut}><SidebarGroup className="px-3 py-0"><SidebarMenu>{g.items.map(n=>row(n))}</SidebarMenu></SidebarGroup></div></div>})}</SidebarContent></>}
/** A failed refresh tries again after 8–15 seconds, at random so open copies do not all ask at once. */
const retryDelay=()=>8000+Math.random()*7000;
/** Accounts without admin powers (kept stable between renders). */
const NONE:never[]=[];
const Stat=({label,value,icon:Icon,foot,featured=false,onClick}:{label:string;value:number;icon:React.ElementType;foot:string;featured?:boolean;onClick:()=>void})=><button type="button" data-tilt className={'stat '+(featured?'featured':'')} onClick={onClick}><div className="stat-label"><span>{label}</span><Icon/></div><div className="stat-num"><Count value={value}/></div><div className="stat-foot">{foot}</div></button>;
const Heading=({title,sub,children}:{title:string;sub:string;children?:React.ReactNode})=><div className="page-head"><div><div className="eyebrow">MAWATHEEQ / WORKSPACE</div><h1>{title}</h1><p className="subtitle">{sub}</p></div><div className="actions">{children}</div></div>;

/** A page that stays built after its first visit: leaving it only hides it, and coming back shows it again without
 * rebuilding it from nothing. While hidden it keeps what it last showed, so changes elsewhere cost it nothing. */
function KeepAlive({on,render}:{on:boolean;render:()=>React.ReactNode}){
 const last=useRef<React.ReactNode>(null);
 /* eslint-disable react-hooks/refs -- the last shown page is kept on purpose, so a hidden page is not rebuilt */
 // The page is drawn only while it is shown; hidden, it keeps what it last showed and costs nothing.
 if(on)last.current=render();
 if(!on&&last.current===null)return null;
 return <Activity mode={on?'visible':'hidden'}>{last.current}</Activity>;
 /* eslint-enable react-hooks/refs */
}
type CaseHostApi={open:(c:CaseRecord|null,o:{tab:string;enter:'origin'|'prev'|'next';browse:string[]|null})=>void};
type CaseHostState={c:CaseRecord|null;tab:string;enter:'origin'|'prev'|'next';browse:string[]};
/** Holds the open case apart from the workspace, so a case opening or closing redraws the window alone. */
function CaseHost({ref,userId,desk,onBack,render}:{ref:React.Ref<CaseHostApi>;userId:string;desk:boolean;/** The browser's Back and Forward: the case to show, or '' for the page under it. */onBack:(id:string)=>void|false;render:(c:CaseRecord,tab:string,enter:'origin'|'prev'|'next',browse:string[])=>React.ReactNode}){
 const [st,setSt]=useState<CaseHostState>({c:null,tab:'case',enter:'origin',browse:[]});
 useImperativeHandle(ref,()=>({open:(c,o)=>setSt(p=>({c,tab:o.tab,enter:o.enter,browse:o.browse??p.browse}))}),[]);
 useEffect(()=>{if(userId&&st.c?.revision)rememberCase(userId,st.c.id)},[userId,st.c?.id,st.c?.revision]);
 const id=desk?st.c?.id||'':'';
 useBack('case',desk?id:null,onBack,true);
 useLayoutEffect(()=>{setDeskCase({id,...(id?{}:{wide:false})})},[id]);
 return st.c?render(st.c,st.tab,st.enter,st.browse):null;
}
/** Where a case opened from another page of the workspace shows in the new look: over that page, the bar still beside it. */
const setOver=(over:HTMLElement|null)=>setDeskCase({over});
function DeskOver(){const open=useDeskCase();return <div className="dk-over" hidden={!open.id||!!open.page} ref={setOver}/>}
export default function Workspace({access=sharedBackend?NO_ACCESS:FULL_ACCESS,owner=!sharedBackend}:{access?:Permissions;owner?:boolean}){
 const powers=owner?ALL_POWERS:access.adminPowers||NONE,admin=owner||powers.some(p=>p==="settings");
 // «البريد» shows once its migration is applied, for anyone who can open this workspace.
 const mailOk=useMailAvailable(),mailCounts=useMailCounts(mailOk);
 // A page opens when its section is granted and the account's view map does not hide it.
 // «ملخص الموكلين» is a page of the clients' section, as employee setup shows it (owner, 30 November 2026: «I did not
 // permit "client summary"»: it opened for an account with the cases alone).
 // «توزيع الرول» is a page of the sittings' register, for management and whoever holds its permission; a lead has it for
 // the people under them, in the menu itself when the register is not one of their pages.
 const listed=(section:string)=>section==='deleted'?owner&&sharedBackend:canSee(effectiveView(access),'page:'+section)&&(section==='paper'?sharedBackend:section==='mail'?mailOk:canOpen(access,section==='summary'?'clients':isDesk(section)?'cases':section,admin));
 const allowed=(section:string)=>section==='distribute'||section==='check'?sharedBackend&&(section==='check'?canCheck(powers)&&listed('roll'):canDistribute(powers,access.leadsRoll)&&(!!access.leadsRoll||listed('roll'))):listed(section);
 const hands=allowed('distribute')&&!listed('roll');
 const canAdd=canCreateCases(access),canChangeClient=canEditClients(access),canChangeCase=access.canEdit&&allowed('cases');
 const [office,setOffice]=useState<OfficeData|null>(null),[officeError,setOfficeError]=useState(''),[reviewSelection,setReviewSelection]=useState<ReviewSelection>({scope:'judgment',status:''}),pendingTab=useRef('');const officeGeneration=useRef(0),lastOffice=useRef('');
 const pendingEnter=useRef<'origin'|'prev'|'next'>('origin'),pendingBrowse=useRef<string[]|null>(null);
 const caseHost=useRef<CaseHostApi>(null),desk=useLook()==='desk';
 const setSelectedTab=(t:string)=>{pendingTab.current=t};
 const setEnter=(e:'origin'|'prev'|'next')=>{pendingEnter.current=e};
 const setBrowseIds=(ids:string[])=>{pendingBrowse.current=ids};
 const setSelected=(c:CaseRecord|null)=>{const o={tab:pendingTab.current||'case',enter:pendingEnter.current,browse:pendingBrowse.current};pendingTab.current='';pendingEnter.current='origin';pendingBrowse.current=null;
  // In the new look a case is part of the page: another one takes its place, after asking when edits are unsaved.
  const open=()=>caseHost.current?.open(c,o),show=()=>c?opening(open,o.enter==='origin'?undefined:o.enter):glide(open,'record');
  if(!desk||!c||!deskCase().id){show();return}
  if(deskCase().id===c.id){if(o.tab!=='case')showDeskTab(o.tab);return}
  leaveDeskCase(show)};
 const [mentions,setMentions]=useState<MentionFeed|null>(null);
 // Unchanged office data or mentions keep the very same object (the time they were read aside): everything worked out
 // from them across every case (alerts, suggestions, lists) is not redone on each timed refresh.
 const loadMentions=async()=>{if(!await commentsAvailable())return;const next=await fetchMentions().catch(()=>null);setMentions(m=>JSON.stringify(m)===JSON.stringify(next)?m:next)};
 // A mention reaches the bell at once over the live channel.
 useEffect(()=>{const on=()=>void loadMentions();addEventListener(LIVE_EVENT.comments,on);return()=>removeEventListener(LIVE_EVENT.comments,on)},[]);
 const refreshOffice=async()=>{if(!sharedBackend)return;const generation=++officeGeneration.current;try{const next=await fetchOffice();if(generation===officeGeneration.current){const text=JSON.stringify({...next,loadedAt:''});setOfficeError('');void loadMentions();if(text===lastOffice.current)return;lastOffice.current=text;setOffice(next);void writeSnapshot('office',next)}}catch(e){if(generation===officeGeneration.current){setOffice(null);setOfficeError((e as Error).message)}}};
 // Open with the last copy at once; the server's copy replaces it as soon as it arrives.
 // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps -- runs once when the workspace opens
 useEffect(()=>{const first=officeGeneration.current;if(sharedBackend)void readSnapshot<OfficeData>('office').then(d=>{if(d&&officeGeneration.current===first+1&&!lastOffice.current){lastOffice.current=JSON.stringify({...d,loadedAt:''});setOffice(o=>o||d)}});void refreshOffice();const refresh=()=>{if(document.visibilityState==='visible')void refreshOffice()};let timer=0;const tick=()=>{if(!userIdle())refresh();timer=window.setTimeout(tick,pollEvery(30000,180000))};timer=window.setTimeout(tick,pollEvery(30000,180000));window.addEventListener('focus',refresh);addEventListener(LIVE_EVENT.office,refresh);return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);removeEventListener(LIVE_EVENT.office,refresh);officeGeneration.current++}},[]);
 const [clients,setClients]=useState<ClientEntity[]>([]),[canMerge,setCanMerge]=useState(false);
 // An account's fixed filter (owner, 30 November 2026): its fields are not offered; the server keeps its cases to it.
 const locked=fixedFilters(access) as Partial<CaseFilters>;
 const [filterSlot,setFilterSlot]=useState<HTMLSpanElement|null>(null);
 const [view,setView]=useState(NAV.find(n=>allowed(n.id))?.id||'overview'),[allRecords,setRecords]=useState<CaseRecord[]>([]),[rules,setRules]=useState<Rules>(DEFAULT_RULES),[draftRules,setDraftRules]=useState<Rules>(DEFAULT_RULES),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filters,setFilters]=useState<CaseFilters>({...EMPTY_CASE_FILTERS}),[outcome,setOutcome]=useState(''),[type,setType]=useState(''),[lawyer,setLawyer]=useState(''),[page,setPage]=useState(1),[archive,setArchive]=useState(false),[reportDate,setReportDate]=useState(todayISO()),[deadlineFilter,setDeadlineFilter]=useState('overdue'),[busy,setBusy]=useState(false),[importRows,setImportRows]=useState<{rows:(CaseRecord&{_row?:number;_issues?:string[]})[];file:string}|null>(null);const fileRef=useRef<HTMLInputElement>(null),searchRef=useRef<HTMLInputElement>(null),clientListRef=useRef<HTMLElement>(null);
 // The new page's own picks from its head, on top of the filters: appeals ending soon, and cases with no fee contract.
 const [quick,setQuick]=useState<''|'week'|'month'|'soon'|'ended'|'noContract'|'logged'>('');
 // «مراجعة المستشار»: the cases he marked «مراجعة واعتماد», those he has not, and those changed since.
 const [reviewed,setReviewed]=useState<''|FileReviewState>('');
 // «سجل النشاط»: each section opened.
 useEffect(()=>{track({kind:'section',section:NAV.find(n=>n.id===view)?.label||view})},[view]);
 // Consultations and cases under study live on the cases desk; the judgments register and its counts hold filed cases only.
 const records=useMemo(()=>allRecords.filter(c=>!workflowOf(c)),[allRecords]);
 // The filter bar's own list, kept between redraws so its options are not rebuilt from every case on each click.
 const filterRecords=useMemo(()=>records.filter(c=>Boolean(c.archived)===archive),[records,archive]);
 // Its option lists are worked out while the page is idle, so the first visit to the register does not wait for them.
 const [listSeen,setListSeen]=useState(false);if(!listSeen&&(view==='cases'||view==='deadlines'))setListSeen(true);
 // The register's filter lists are prepared in idle time once the register has been opened, not during the opening.
 useEffect(()=>{if(!listSeen)return;const idle=window.requestIdleCallback||((f:()=>void)=>window.setTimeout(f,200)),cancel=window.cancelIdleCallback||clearTimeout;const id=idle(()=>{baseOptions(filterRecords)});return()=>cancel(id)},[filterRecords,listSeen]);
 const scrollMemory=useRef<Record<string,number>>({});
 // Each section reopens where you left it; a new section starts at the top.
 // Back to where the page was left; nothing to do (and no layout to force) when it is the top on both sides.
 // The first page shown is left where the browser put it; switching pages scrolls back to where each was left.
 const firstView=useRef(true);
 useEffect(()=>{if(firstView.current){firstView.current=false;return}const y=scrollMemory.current[view]||0;if(!y&&!scrollY)return;requestAnimationFrame(()=>scrollTo({top:y,behavior:'auto'}))},[view]);
 const search=filters.search;
 const changeFilter=(key:keyof CaseFilters,value:string)=>{setFilters(current=>({...current,[key]:value}));setPage(1);if((key==='year'||key==='month'||key==='numberStatus'||key==='category'||key==='clientEntityId'||key==='analysisField'||key==='analysisValue')&&view==='cases')history.replaceState(history.state,'',caseFiltersHash({...filters,[key]:value}))};
 const setSearch=(value:string)=>changeFilter('search',value);
 const clearFilters=()=>{setFilters({...EMPTY_CASE_FILTERS,category:filters.category});setOutcome('');setType('');setLawyer('');setQuick('');setReviewed('');setPage(1);if(view==='cases')history.replaceState(history.state,'',caseFiltersHash({category:filters.category}))};
 // Lawyer names as written on the cases, plus names given to lawyer accounts, for the case form.
 const lawyerOptions=useMemo(()=>{const names=lawyerLabels(records).map(([l])=>l);for(const m of office?.context.members||[])for(const n of m.permissions?.lawyerNames||[])if(!names.some(x=>lawyerKey(x)===lawyerKey(n)))names.push(n);return names.sort((a,b)=>arCompare(a,b))},[records,office]);
 // Typing suggestions in the case file: values already used across the office's cases.
 // Worked out the first time a case window is drawn (and kept while the cases stay the same), not on every opening.
 const caseSuggestOf=useMemo(()=>{let v:{court:string[];opponent:string[];casePersonRole:string[];responsible:string[]}|null=null;
  return ()=>v??=({court:suggestions(records,c=>c.court,COURTS),opponent:suggestions(records,c=>c.opponent),casePersonRole:suggestions(records,c=>c.casePersonRole,PERSON_ROLES),responsible:suggestions(records.flatMap(c=>c.procedures||[]),p=>p.lawyer,lawyerOptions)})},[records,lawyerOptions]);
 const fresh=useRef(false);
 const apply=(d:{cases:CaseRecord[];clients?:ClientEntity[];canMerge?:boolean;rules?:Rules})=>{setRecords(d.cases);setClients(d.clients||[]);setCanMerge(Boolean(d.canMerge));if(d.rules){setRules(d.rules);setDraftRules(d.rules)}};
 const lastCases=useRef<unknown>(null),onScreen=useRef('');
 // A refresh that fails while cases are already on screen (a slow or busy database) keeps them and tries again
 // shortly; the error page is only for a first load with nothing to show.
 const shown=useRef(false),retry=useRef(0),/** The address this page wrote itself, its page shown already. */turned=useRef('');
 const load=async()=>{setError('');try{const d=await api('/api/cases');fresh.current=true;shown.current=true;if(d===lastCases.current)return;lastCases.current=d;
  // What is on screen (the copy the page opened with, or the last answer) already holds the same cases, clients and
  // rules: nothing to redraw or save again.
  if(d.stamp&&d.stamp===onScreen.current)return;onScreen.current=d.stamp||'';apply(d);if(sharedBackend)void writeSnapshot('cases',{...d,cases:undefined})}catch(e){if(shown.current){clearTimeout(retry.current);retry.current=window.setTimeout(()=>void load(),retryDelay())}else setError((e as Error).message)}finally{setLoading(false)}};useEffect(()=>{if(sharedBackend)void readSnapshot<Omit<Parameters<typeof apply>[0],'cases'>&{cases?:CaseRecord[];stamp?:string}>('cases').then(async d=>{if(!d||fresh.current)return;
   // The cases themselves come from the copy the refreshes keep (an older stored copy may still hold them here).
   let cases=d.cases,stamp=d.stamp||'';if(!cases){const kept=await storedCases(d.clients||[]);if(!kept||fresh.current)return;cases=kept.cases;if(!kept.print||!stamp.startsWith(kept.print+':'))stamp=''}
   // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the workspace opens
   shown.current=true;onScreen.current=stamp;apply({...d,cases});setLoading(false)});load();// No page in the address is the page the workspace opens on (the last step of Back in it).
   const first=view;const hash=()=>{const v=location.hash.slice(1).split('?')[0]||first;if([...NAV.map(x=>x.id),...DESK_PAGES.map(d=>d[0]),'settings','paper','distribute','check','execution','insurance','telecom'].includes(v)){const show=()=>{setView(['execution','insurance','telecom'].includes(v)?'cases':v);setFilters({...EMPTY_CASE_FILTERS,...caseLinkFilters(location.hash)});setOutcome('');setType('');setLawyer('');setPage(1)};if(turned.current===location.hash)show();else glide(show);turned.current=''}};turned.current=location.hash;hash();addEventListener('hashchange',hash);return()=>removeEventListener('hashchange',hash)},[]);
 // A colleague's change arrives over the live channel; the timed refresh is the safety net (every 2.5–3 minutes with the channel, 25–40 seconds without), at random so open copies do not ask at the same moment. Returning to the window refreshes at most every two minutes (half a minute without the channel).
 useEffect(()=>{if(!sharedBackend)return;void startLive();let timer=0,last=Date.now(),soon=0;const refresh=(gap=10000)=>{if(document.visibilityState==='visible'&&Date.now()-last>gap){last=Date.now();void load()}};
  // Coming back to the window (remote desktop switches it all day) refreshes only after two minutes with the live channel, half a minute without: colleagues' changes arrive by ping anyway (owner, 16 November 2026: every page slow).
  const back=()=>refresh(pollEvery(30000,120000));const wait=()=>pollEvery(25000,150000)+Math.random()*15000;const tick=()=>{if(!userIdle())refresh();timer=window.setTimeout(tick,wait())};timer=window.setTimeout(tick,wait());
  // A colleague's saved case arrives by ping; a burst of saves becomes one refresh a moment later.
  const changed=()=>{clearTimeout(soon);soon=window.setTimeout(()=>{last=0;refresh()},1500)};
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once when the workspace opens
  window.addEventListener('focus',back);addEventListener(LIVE_EVENT.cases,changed);return()=>{clearTimeout(timer);clearTimeout(soon);window.removeEventListener('focus',back);removeEventListener(LIVE_EVENT.cases,changed)}},[]);
 // A page this account cannot open (an old link, a page hidden since, or the owner's page after opening an account) is
 // never shown as an error: the first page of its menu opens instead. Mail waits for the server's answer unless it is switched off.
 const firstPage=['overview','cases','study','consultations','stayed','noContract','verification','conflicts','daily','postingErrors','look','clients','summary','analytics','deadlines','work','paper','settings'].find(allowed);
 if(!loading&&!error&&firstPage&&!allowed(view)){setView(firstPage);history.replaceState(history.state,'',location.pathname+location.search+'#'+firstPage)}
 // No page here for this account at all (every one hidden in its page settings): the workspace steps aside for one the
 // account uses, rather than showing «هذا القسم غير متاح لحسابك» with an empty list (owner, 18 November 2026).
 const nothingHere=!loading&&!error&&!firstPage&&!allowed(view);
 useEffect(()=>{if(nothingHere)emptyWorkspace('legal')},[nothingHere]);
 const closeCase=()=>glide(()=>caseHost.current?.open(null,{tab:'case',enter:'origin',browse:null}),'record');
 // Back from an open case is the whole list as it was left (owner, 28 December 2026); unsaved edits are asked about first.
 const backTo=(id:string)=>{if(id){const c=allRecords.find(r=>r.id===id);if(c)setSelected(c);return}let left=false;leaveDeskCase(()=>{left=true;closeCase()},'إغلاق دون حفظ');return left?undefined:false as const};
 const go=(v:string,initialFilters:Partial<CaseFilters>={})=>{if(v==='mail'){openMail();return}if(desk&&deskCase().id){leaveDeskCase(()=>glide(()=>{closeCase();turnTo(v,initialFilters)}));return}turnTo(v,initialFilters)};
 const turnTo=(v:string,initialFilters:Partial<CaseFilters>)=>{if(['execution','insurance','telecom'].includes(v)){initialFilters={...initialFilters,category:v};v='cases'}if(!allowed(v)){toast.error('لا تملك صلاحية هذا القسم.');return}scrollMemory.current[view]=scrollY;glide(()=>{setView(v);location.hash=v==='cases'?caseFiltersHash(initialFilters):v;turned.current=location.hash;setFilters({...EMPTY_CASE_FILTERS,...initialFilters});setOutcome('');setType('');setLawyer('');setQuick('');setReviewed('');setPage(1);setArchive(false)})};
 const active=useMemo(()=>records.filter(c=>!c.archived),[records]),computed=useMemo(()=>new Map(records.map(c=>[c.id,caseState(c,rules)])),[records,rules]);const state=(c:CaseRecord)=>computed.get(c.id)!;
 // Counts over every open case, worked out once per change of the cases or rules, not on every redraw.
 const {eligible,insurances,favorable,bad,missing,recent}=useMemo(()=>{const st=(c:CaseRecord)=>computed.get(c.id)!;let favorable=0,bad=0,missing=0;for(const c of active){const o=st(c).outcome;if(o==='لصالحنا')favorable++;else if(o==='غير صالحنا')bad++;if(needsAutoNumber(c))missing++}
  return {eligible:active.filter(c=>inCaseCategory(c,'execution',rules)),insurances:active.filter(c=>inCaseCategory(c,'insurance',rules)),favorable,bad,missing,recent:[...active].sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0).slice(0,5)}},[active,computed,rules]);const groups=useMemo(()=>{const counts=new Map<string,number>();active.forEach(c=>{const id=c.clientEntityId||'';counts.set(id,(counts.get(id)||0)+1)});return clients.filter(c=>counts.has(c.id)).map(c=>[c.name,counts.get(c.id)!,c.id] as [string,number,string]).sort((a,b)=>b[1]-a[1])},[active,clients]);
 const onClientSaved=(client:ClientEntity)=>{const next=clients.some(c=>c.id===client.id)?clients.map(c=>c.id===client.id?client:c):[...clients,client];setClients(next);setRecords(rs=>rs.map(c=>enrichCase(c,next)))};
 const [deskDialog,setDeskDialog]=useState<DeskPage|null>(null);
 const [sort,setSort]=useState<CaseSort>(DEFAULT_CASE_SORT),[picked,setPicked]=useState<Set<string>>(()=>new Set()),[rollOpen,setRollOpen]=useState(false);
 // Cases with an open hearing or task due on the report date, for «متابعات اليوم».
 // The court roll's hearings in the office calendar count as the cases' next sessions too (owner, 24 November 2026).
 const booked=useMemo(()=>bookedHearings(office?.work||[]),[office]);
 // What the lawyer and status choices count: the cases the other choices leave, the section picked on a tile included.
 const filterInView=useMemo(()=>filterRecords.filter(c=>(!filters.category||inCaseCategory(c,filters.category as CaseCategory,rules))&&matchesCaseFilters(c,{...filters,fileStatus:'',lawyerSet:''},booked,rules)),[filterRecords,filters,rules,booked]);
 // What the finer filters count: the cases every other choice leaves.
 const extraBase=useMemo(()=>filterRecords.filter(c=>(!filters.category||inCaseCategory(c,filters.category as CaseCategory,rules))&&matchesCaseFilters(c,{...filters,...NO_EXTRA_FILTERS} as CaseFilters,booked,rules)),[filterRecords,filters,rules,booked]);
 const dueWork=useMemo(()=>new Set((office?.work||[]).filter(w=>w.caseId&&w.dueDate===reportDate&&!workClosed(w.status)).map(w=>w.caseId)),[office,reportDate]);
 // The register's list: the same rules as the server's «cases_list» (lib/case-list.ts), so a page read from either agrees.
 // The register's list is worked out once the register (or the deadlines) has been opened, not on an opening that
 // shows another page; from then on it is kept up to date as before, so going back to it is instant.

 const sorted=useMemo(()=>listSeen||view==='cases'||view==='deadlines'?listCases(records,rules,{view:view==='deadlines'?'deadlines':'cases',archive,filters,outcome,type,lawyer,deadlineFilter,reportDate,sort},todayISO(),dueWork,booked):[],[listSeen,records,rules,view,archive,filters,outcome,type,lawyer,deadlineFilter,reportDate,sort,dueWork,booked]);
 const marks=useMemo(()=>fileReviews(office?.reviews||[]),[office?.reviews]);
 const filtered=useMemo(()=>{const listed=view==='cases'&&reviewed?sorted.filter(c=>fileReviewState(marks.get(c.id))===reviewed):sorted;
  if(!desk||view!=='cases'||!quick)return listed;if(quick==='noContract')return withoutContract(listed);if(quick==='logged')return listed.filter(c=>computed.get(c.id)!.logged);
  return listed.filter(c=>{const s=computed.get(c.id)!,left=s.remaining;if(s.appeal==='تم'||s.days===0||left===null)return false;return quick==='ended'?left<0:quick==='week'?left>=0&&left<=7:quick==='month'?left>7&&left<=30:left>=0&&left<=30})},[desk,view,quick,sorted,computed,reviewed,marks]);
 // Next scheduled hearing per case, from open hearings dated today or later.
 const nextHearing=useMemo(()=>{const m=new Map<string,WorkItem>(),today=todayISO();for(const w of office?.work||[])if(w.kind==='hearing'&&w.status!=='done'&&w.status!=='cancelled'&&w.caseId&&w.dueDate>=today&&(!m.has(w.caseId)||w.dueDate<m.get(w.caseId)!.dueDate))m.set(w.caseId,w);return m},[office]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- back to the first page when the filters change
 useEffect(()=>setPage(1),[filters,outcome,type,lawyer,view,archive,deadlineFilter,reportDate,sort,quick]);const pageSize=20,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),currentPage=clampPage(page,pageCount);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- keeps the page within the pages there are
 useEffect(()=>setPage(current=>clampPage(current,pageCount)),[pageCount]);
 const [searchOpen,setSearchOpen]=useState(false),[workFocus,setWorkFocus]=useState<{id:string;at:number}|null>(null);
 const showDeadlines=allowed('deadlines'),showWork=!!office&&allowed('work');
 const reportDesk=useReportDesk(),officeAway=useOfficeAway();
 const notices=useMemo(()=>buildNotices({cases:records,stateOf:c=>computed.get(c.id)!,work:office?.work||[],userId:office?.context.user.id||'',today:todayISO(),showDeadlines,showWork,mentions,reports:reportDesk,office:officeAway}),[records,computed,office,showDeadlines,showWork,mentions,reportDesk,officeAway]);
 const openWork=(id:string)=>{setWorkFocus({id,at:Date.now()});go('work')};
 const openNotice=(n:Notice)=>{if(n.view==='files'){openWorkspace('files');return}
  // The words stay in sight while the case opens: from here on they are read.
  if(n.checkId){toast.warning(n.title,{description:n.detail,duration:15000});void officeRequest<{checks:Mistake[]}>('check_seen',{id:n.checkId}).then(setReportDesk,()=>undefined);if(records.some(r=>r.id===n.caseId))setSelectedTab('sessions')}
  const record=n.caseId?records.find(r=>r.id===n.caseId):undefined;
  if(n.mentionId){void commentRequest<{lastRead:number}>('mark_mentions_read',{lastId:n.mentionId}).then(r=>setMentions(m=>m&&{...m,lastRead:r.lastRead})).catch(()=>undefined);if(record)setSelectedTab('discussion')}
  if(n.workId&&allowed('work'))openWork(n.workId);else if(record)setSelected(record);else go(n.view)};
 const quickSections=[...NAV,...DESK_PAGES.map(([id,label])=>({id,label,icon:DESK_ICONS[id]})),{id:'check',label:'مطابقة الجلسات',icon:ListChecks},{id:'settings',label:'الإعدادات والبيانات',icon:Settings}].filter(n=>allowed(n.id));
 const deskErrors=useMemo(()=>{const today=todayISO(),booked=hearingsByCase(office?.work||[]);return records.filter(c=>postingErrors(c,today,booked.get(c.id)).length).length},[records,office?.work]);
 const userId=office?.context.user.id||'',[shortcutsOpen,setShortcutsOpen]=useState(false);
 const recentIds=useMemo(()=>searchOpen&&userId?recentCaseIds(userId):[],[searchOpen,userId]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;if(e.ctrlKey||e.metaKey||t?.closest('input,textarea,select,[contenteditable=true],[role=dialog]'))return;
  if(e.key==='?'){e.preventDefault();setShortcutsOpen(true);return}
  const n=e.altKey&&/^Digit[1-9]$/.test(e.code)?Number(e.code.slice(5)):0;if(n&&quickSections[n-1]){e.preventDefault();go(quickSections[n-1].id)}};
  addEventListener('keydown',key);return()=>removeEventListener('keydown',key)});
 const recentCases=recentIds.map(id=>records.find(r=>r.id===id)).filter((c):c is CaseRecord=>!!c);
 // Opening from a list remembers it, so the case window can step to the previous/next case without closing.
 // Records opened from chat: wait for the records, then open the case, the client's cases or the task.
 const [openTick,setOpenTick]=useState(0);
 useEffect(()=>{const on=()=>setOpenTick(t=>t+1);addEventListener(OPEN_EVENT,on);return()=>removeEventListener(OPEN_EVENT,on)},[]);
 useEffect(()=>{const r=pendingOpen();if(!r||loading)return;takeOpen();
  if(r.type==='case'){const c=allRecords.find(x=>x.id===r.id);if(c){if(r.tab)setSelectedTab(r.tab);if(r.paperId)paperFocus.id=r.paperId;setEnter('origin');setBrowseIds([]);setSelected(c)}else toast.error('لا يمكنك فتح هذه القضية.')}
  else if(r.type==='client'){if(allowed('cases'))go('cases',{clientEntityId:r.id})}
  // eslint-disable-next-line react-hooks/set-state-in-effect -- opens a record asked for from elsewhere
  else if(r.type==='work'){if(allowed('work'))openWork(r.id);else toast.error('لا تملك صلاحية صفحة المهام.')}
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[openTick,loading,allRecords]);
 function openFromList(c:CaseRecord,list:CaseRecord[],e:React.MouseEvent){setCaseOrigin(e.clientX,e.clientY);setBrowseIds(list.map(x=>x.id));setEnter('origin');setSelected(c)}
// The open case lives in its own small holder (CaseHost): opening, closing or stepping through cases redraws only the
 // window, not the whole workspace behind it. These keep the old call sites working.
 const caseNavFor=(selected:CaseRecord,browseIds:string[])=>(()=>{const ids=browseIds,i=ids.indexOf(selected.id);if(i<0)return undefined;const find=(id?:string)=>id?records.find(r=>r.id===id):undefined;return {index:i,total:ids.length,prev:find(ids[i-1]),next:find(ids[i+1])}})();
 // A backup or an export carries every session: cases from the light list are read whole first.
 async function wholeCases(list:CaseRecord[]):Promise<CaseRecord[]>{if(!sharedBackend||!list.some(isTrimmed))return list;const whole=new Map((await fullCaseRows()).map(r=>[r.id,r]));
  return list.map(c=>{const r=whole.get(c.id);return r?enrichCase({...r.payload,id:r.id,revision:r.revision,archived:r.archived} as CaseRecord,clients):c})}
 async function exportXlsx(){if(!access.canExport)return;setBusy(true);try{if(sharedBackend)await localRequest('check_export');const {exportWorkbook}=await import('@/lib/excel');await exportWorkbook(await wholeCases(records),rules,clients,view==='deadlines'?reportDate:todayISO());toast.success('تم تنزيل ملف Excel')}catch{toast.error('تعذر تصدير الملف. حاول مرة أخرى.')}finally{setBusy(false)}}
 // The full copy of the office's data is the owner's alone (owner, 12 November 2026: «limit to my account»); the server
 // refuses it to any other account as well.
 async function backup(){if(!owner)return;setBusy(true);try{const extra=sharedBackend?await exportOfficeData():{};const documents=sharedBackend?(await api('/api/documents')).documents:[];const cases=await wholeCases(allRecords);saveBlob(new Blob([JSON.stringify({version:3,exportedAt:new Date().toISOString(),rules,cases,clients,documents,office:extra,staff:office?.context.members||[]},null,2)],{type:'application/json'}),'Mawatheeq-backup.json');toast.success('تم تنزيل البيانات. ملفات PDF تُنزّل منفصلة من مرفقات القضايا.')}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function importFile(file:File){if(!powers.includes('settings'))return;setBusy(true);try{const {readWorkbook}=await import('@/lib/excel');const data=await readWorkbook(file,true);if(!data.length)throw new Error('لم يُعثر على صفوف أحكام في الملف.');setImportRows({rows:data,file:file.name})}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}

 function renderCaseTable(data:CaseRecord[],compact=false,sortable=false,empty?:{title:string;text:string}){if(!data.length)return <Empty {...empty}/>;const exec=view==='cases'&&filters.category==='execution';
  // The whole row opens the case; the number is the keyboard and screen-reader entry point.
  const rowOpen=(c:CaseRecord)=>(e:React.MouseEvent)=>{if((e.target as HTMLElement).closest('button,a,input,select,textarea,label'))return;if(window.getSelection()?.toString())return;openFromList(c,data,e)};
  const sorter=(label:string,key:CaseSortKey)=>{const on=sort.key===key,Icon=!on?ArrowUpDown:sort.dir===1?ArrowUp:ArrowDown;
   return <button key={key} type="button" className={'sort-head'+(on?' on':'')} onClick={()=>setSort(on?{key,dir:sort.dir===1?-1:1}:{key,dir:key==='date'?-1:1})}>{label}<Icon aria-hidden size={13}/></button>};
  // `second`: what the cell carries on its second line, sorted on its own (the case's code under its number).
  const head=(label:string,key?:CaseSortKey,second?:[string,CaseSortKey])=>{if(!sortable||!key)return <TableHead>{label}</TableHead>;const on=sort.key===key||sort.key===second?.[1];
   return <TableHead aria-sort={on?(sort.dir===1?'ascending':'descending'):'none'}>{second?<span className="sort-pair">{sorter(label,key)}{sorter(...second)}</span>:sorter(label,key)}</TableHead>};
  const today=todayISO(),allPicked=data.every(c=>picked.has(c.id));
  const pick=(ids:string[],on:boolean)=>setPicked(old=>{const next=new Set(old);for(const id of ids){if(on)next.add(id);else next.delete(id)}return next});
  return <div className="table-wrap">{sortable&&picked.size>0&&<div className="pick-bar" role="status"><b>تم تحديد {picked.size} قضية</b><button className="btn primary" onClick={()=>setRollOpen(true)}><Printer/> رول الأحكام للمحدد</button><button className="btn" onClick={()=>setPicked(new Set())}>إلغاء التحديد</button></div>}<Table className={'case-table case-table-rows'+(compact?'':' with-steps')}><TableHeader><TableRow>{sortable&&<TableHead className="pick-cell"><input type="checkbox" aria-label="تحديد كل قضايا هذه الصفحة" checked={allPicked} onChange={e=>pick(data.map(c=>c.id),e.target.checked)}/></TableHead>}{head('القضية','number',['الكود','code'])}{head('الموكل / الخصم','client')}{!compact&&<TableHead>المرحلة</TableHead>}{head(exec?'موعد التنفيذ':'الحكم',exec?undefined:'date')}{!compact&&head(exec?'وقت التنفيذ':'ميعاد الطعن','remaining')}<TableHead>الحالة</TableHead>{!compact&&head('المحامي','lawyer')}{!compact&&<TableHead>باختصار</TableHead>}</TableRow></TableHeader><TableBody>{data.map(c=>{const s=view==='deadlines'?caseState(c,rules,reportDate):state(c);const level=currentLevel(c),hearing=nextHearing.get(c.id)?.dueDate,line=compact?null:caseLine(c,s,rules,{exec,hearing,today});return <TableRow key={c.id} className={'case-row'+(picked.has(c.id)?' picked':'')+(line?' edge-'+line.edge:'')} onClick={rowOpen(c)}>{sortable&&<TableCell className="pick-cell"><input type="checkbox" aria-label={'تحديد القضية '+(caseCode(c)||c.autoNumber||'')} checked={picked.has(c.id)} onChange={e=>pick([c.id],e.target.checked)}/></TableCell>}
   <TableCell className="case-id" data-label="القضية"><button className="number-link" aria-label={'فتح القضية '+(caseCode(c)||c.autoNumber||'')} title="فتح ملف القضية" onClick={e=>openFromList(c,data,e)}>{c.autoNumber||'استكمال الرقم'}</button><small className="mono">{caseCode(c)||'بلا كود'}</small>{(()=>{const k=code2Parts(c);return k.num?<small className="mono case-code2" dir="rtl" title="ترقيم 2">{k.letter}{k.num}</small>:null})()}{c.autoNumber&&<span className="portal-pair"><PortalButton autoNumber={c.autoNumber}/><CopyChip label="الرقم الآلي" value={c.autoNumber} iconOnly/></span>}{compact&&level!=='ابتدائي'&&<span className={'level-tag '+(level==='تمييز'?'top':'')}>{LEVEL_TITLE[level]}</span>}</TableCell>
   <TableCell className="party"><strong>{office&&allowed('verification')&&<><FileMark review={marks.get(c.id)} members={office.context.members}/><ReviewDot status={reviewStatus(c,office.reviews,'judgment')}/></>}{clientName(c)}{c.clientContactName&&<small className="case-contact-name">{c.clientContactName}</small>}</strong><small>{c.opponent}{!compact&&c.role?' · صفة الموكل: '+c.role:''}</small>{compact&&c.role&&<span className="role-chip-case" title="صفة الموكل">{c.role}</span>}{compact&&hearing&&<span className={'hearing-chip'+(hearing===today?' today':'')}><CalendarDays aria-hidden size={12}/>{hearing===today?'جلسة اليوم':'الجلسة القادمة '+formatDate(hearing)}</span>}</TableCell>
   {line&&<TableCell className="case-step" data-label="المرحلة"><span className="cell-tile"><Steps steps={CASE_STEPS} at={line.step} done={line.stepDone}/></span></TableCell>}
   <TableCell className="case-when" data-label={exec?'موعد التنفيذ':'الحكم'}><span className="cell-tile"><span className="mono">{formatDate(exec?s.executionDue:c.date)}</span>{line?<Badge value={s.outcome}/>:!exec&&c.type&&<small className="case-type">{c.type}</small>}</span></TableCell>
   {line&&<TableCell className="case-remaining" data-label={exec?'وقت التنفيذ':'ميعاد الطعن'}><span className="cell-tile"><Meter pct={line.meter.pct} tone={line.meter.tone} label={line.meter.label} title={line.meter.title}/></span></TableCell>}
   <TableCell className="case-status" data-label="الحالة"><div className={'case-badges'+(line?' cell-tile':'')}>{!line&&<Badge value={s.outcome}/>}<Badge value={exec?s.appeal:s.status}/></div></TableCell>
   {!compact&&<TableCell className="case-lawyer" data-label="المحامي">{[c.lawyer,c.lawyer2].filter(Boolean).join(' · ')||<span className="muted" aria-label="غير مسجل">—</span>}</TableCell>}
   {line&&<TableCell className="case-story" data-label="باختصار"><span className="line-story" title={line.story}>{line.story}</span></TableCell>}
  </TableRow>})}</TableBody></Table></div>}
 const deskProps={records:allRecords,clients,rules,work:office?.work||[],members:office?.context.members||[],canEdit:canChangeCase,canCreate:canAdd,canExport:access.canExport,printedBy:office?.context.user.username||'',
  onOpen:(c:CaseRecord)=>{setDeskDialog(null);setEnter('origin');setBrowseIds([]);setSelected(c)},onSaved:(c:CaseRecord)=>setRecords(rs=>rs.some(r=>r.id===c.id)?rs.map(r=>r.id===c.id?c:r):[...rs,c]),onNew:setSelected};
 const unknown=active.length-favorable-bad,lawyerChoices=useMemo(()=>[...new Set(active.map(c=>c.lawyer))].filter(Boolean).sort(),[active]);
 function renderDistribution(){const f=active.length?favorable/active.length*100:0,b=active.length?bad/active.length*100:0;return <div className="doughnut-area"><div className="doughnut" style={{background:`conic-gradient(var(--brand) 0 ${f}%,#b99973 ${f}% ${f+b}%,#dcd0bf ${f+b}% 100%)`}}><div className="donut-center"><b>{active.length?Math.round(f):0}%</b><span>أحكام لصالحنا</span></div></div><div className="legend">{([['لصالحنا',favorable,'var(--brand)'],['غير صالحنا',bad,'#b99973'],['غير محدد',unknown,'#cdbfab']] as const).map(([label,count,color])=>{const pct=active.length?Math.round(count/active.length*100):0;return <button className="legend-row" key={label} onClick={()=>go('cases',{analysisField:'outcome',analysisValue:label})}><i style={{background:color}}/><span>{label}</span><em className="legend-bar" aria-hidden><s style={{width:pct+'%',background:color}}/></em><b className="mono">{count}</b><small className="mono">{pct}%</small></button>})}</div></div>}
 // One roll row: the court and hall from the last session, the last procedure and the next hearing with its time and place.
 const rollRow=(c:CaseRecord):RollCase=>{const s=view==='deadlines'?caseState(c,rules,reportDate):state(c),today=todayISO();
  const procs=[...c.procedures].sort((a,b)=>(a.date||'').localeCompare(b.date||'')),last=procs.at(-1),hall=[...procs].reverse().find(p=>p.court)?.court||'';
  const w=nextHearing.get(c.id),follow=procs.filter(p=>p.followup&&p.followup>=today).map(p=>p.followup!).sort()[0]||'';
  const hearingDate=w?.dueDate||follow;
  return {id:c.id,autoNumber:c.autoNumber||'',code:caseCode(c)||'',caseNumber:String(c.caseNumber||''),level:LEVEL_TITLE[currentLevel(c)],client:clientName(c),role:c.role||'',opponent:c.opponent||'',
   court:String(c.court||''),hall:hall&&hall!==c.court?hall:'',subject:String(c.subject||''),date:c.date||'',type:c.type||'',outcome:s.outcome,remaining:remainingDaysLabel(s.remaining,s.days===0),status:s.status,appeal:s.appeal,
   lawyer:c.lawyer||'',lastAction:last?`${formatDate(last.date)} — ${last.decision||last.text}`:'',nextHearing:hearingDate?`${formatDate(hearingDate)}${w?.dueTime?' '+w.dueTime:''}${w?.location?' · '+w.location:''}`:'',nextHearingDate:hearingDate,
   executionStage:String(c.executionStage||''),notes:String(c.notes||''),categories:(['execution','insurance','telecom'] as CaseCategory[]).filter(k=>inCaseCategory(c,k,rules))}};
 // «سجل الأحكام», «سجل الجلسات» and «سجل الأعمال الإدارية» carry the same buttons (owner, 12 December 2026: «same layout, buttons everything»).
 const registerView=view==='cases'||view==='roll'||view==='adminWork';
 const addCase=()=>setSelected(newCategoryCase((view==='cases'?filters.category:'') as CaseCategory,filters.clientEntityId)),addLabel=filters.category==='execution'?'إضافة ملف تنفيذ':filters.category==='insurance'?'إضافة قضية تأمين':filters.category==='telecom'?'إضافة قضية اتصالات':'إضافة قضية';
 const moreActions=(access.canExport||(sharedBackend&&(owner||powers.includes('settings'))&&registerView)||(powers.includes('settings')&&registerView))?<>{access.canExport&&<button className="btn" onClick={exportXlsx} disabled={busy}><Download/> تصدير</button>}{sharedBackend&&(owner||powers.includes('settings'))&&registerView&&<RollImport onImported={()=>{void load();void refreshOffice()}}/>}{sharedBackend&&owner&&registerView&&<RegisterImport clients={clients} onImported={()=>{void load();void refreshOffice()}}/>}{powers.includes('settings')&&registerView&&<button className="btn" onClick={()=>fileRef.current?.click()} disabled={busy} title="ملف Excel بقائمة القضايا والأحكام: يضيف القضايا الجديدة ويكمل البيانات الناقصة"><Upload/> استيراد القضايا من Excel</button>}</>:null;
 const registerActions=<><button className="btn" onClick={()=>setRollOpen(true)}><Printer/> رول الأحكام{picked.size?` (${picked.size})`:''}</button><button className="btn" onClick={()=>setDeskDialog('roll')}><ClipboardList/> رول الجلسات</button><button className="btn" onClick={()=>setDeskDialog('adminWork')}><ClipboardCheck/> رول الأعمال الإدارية</button><button className="btn" onClick={()=>setDeskDialog('judgments')}><Landmark/> الأحكام الصادرة</button><button className="btn" onClick={()=>setDeskDialog('statements')}><FileText/> كشوف القضايا</button>{moreActions&&<MoreActions>{moreActions}</MoreActions>}{view==='roll'&&allowed('distribute')&&<button className="btn to-distribute" onClick={()=>go('distribute')}><Users/> توزيع الرول</button>}{canAdd&&<button className="btn primary" onClick={addCase}><Plus/> {addLabel}</button>}</>;
 const scoped=!owner&&canReadCases(access)&&(access.caseScope==='selected'||!access.canEdit||!access.sections.length);
 const deskList=desk&&view==='cases';
 /** «القضايا» in the new look: the same list, filters, sums, rolls and buttons as the register above, in its own shape. */
 const pulse=useMemo(()=>deskList?casePulse(filterRecords,rules,undefined,booked):null,[deskList,filterRecords,rules,booked]);
 const statuses=useMemo(()=>{if(!deskList)return [];const m=new Map<string,number>();for(const c of filterRecords){const k=fileStatusOf(c);if(k)m.set(k,(m.get(k)||0)+1)}return [...m.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6)},[deskList,filterRecords]);
 /** Shown once the office uses it: where there is an advisor's account to press it, or a case already marked. */
 const mayReview=access.accountKind==='counsel'&&access.canEdit&&allowed('verification')&&sharedBackend;
 const reviewFilter=office&&allowed('verification')&&(mayReview||marks.size>0)?<SelectList className="filter" aria-label="مراجعة المستشار" value={reviewed} onChange={e=>{setReviewed(e.target.value as typeof reviewed);setPage(1)}}><option value="">كل المراجعات</option>{(['none','done','changed'] as FileReviewState[]).map(k=><option key={k} value={k}>{FILE_REVIEW_LABELS[k]}</option>)}</SelectList>:null;
 /** The mark shows at once; the office's data follows behind it. */
 const onReviewed=(r:Review)=>{setOffice(o=>o&&{...o,reviews:[...o.reviews.filter(x=>x.caseId!==r.caseId||x.scope!==r.scope),r]});void refreshOffice()};
 function renderDeskCases(){const exec=filters.category==='execution',today=todayISO(),p=pulse!;
  const rows:DeskRow[]=filtered.slice((currentPage-1)*pageSize,currentPage*pageSize).map(c=>{const s=state(c),hearing=nextHearing.get(c.id)?.dueDate||'';
   return {c,line:caseLine(c,s,rules,{exec,hearing,today}),when:exec?s.executionDue:c.date,outcome:s.outcome,status:exec?s.appeal:s.status,hearing,dot:office&&allowed('verification')?<><FileMark review={marks.get(c.id)} members={office.context.members}/><ReviewDot status={reviewStatus(c,office.reviews,'judgment')}/></>:undefined}});
  const pick=(key:'fileStatus'|'sessions',value:string)=>()=>{setFilters(f=>({...f,fileStatus:'',sessions:'',[key]:f[key]===value?'':value}));setPage(1)};
  const part=(q:typeof quick,category:CaseCategory|'')=>()=>{setQuick(q);changeFilter('category',category)};
  const result=(k:string,label:string)=>({label,count:p.outcome[k]||0,on:outcome===k,onPick:()=>{setOutcome(outcome===k?'':k);setPage(1)}});
  const time=(q:typeof quick,label:string,count:number,late=false)=>({label,count,late,on:quick===q,onPick:()=>setQuick(quick===q?'':q)});
  const filtering=!!quick||!!reviewed||Boolean(Object.entries(filters).some(([key,value])=>key!=='category'&&value.trim())||outcome||type||lawyer);
  return <DeskCases title={archive?'أرشيف القضايا':'القضايا'} total={filtered.length} search={search} onSearch={setSearch} searchRef={searchRef} exec={exec} rows={rows} sort={sort} onSort={setSort} page={currentPage} pages={pageCount} onPage={setPage} filtering={filtering||archive}
   segments={[{key:'all',label:'الكل',on:!filters.category&&!quick,onPick:part('','')},{key:'soon',label:'مهلة طعن',count:p.deadline.week+p.deadline.month,on:quick==='soon',onPick:part('soon','')},{key:'execution',label:'التنفيذ',on:exec&&!quick,onPick:part('','execution')},{key:'noContract',label:'بلا عقد',on:quick==='noContract',onPick:part('noContract','')}]}
   counts={[{title:'القسم',items:([['','كل القضايا',p.all],['execution','التنفيذ',p.execution.total],['insurance','التأمين',p.insurance.total],['telecom','الاتصالات',p.telecom.total]] as [CaseCategory|'',string,number][]).map(([k,label,count])=>({label,count,on:filters.category===k,onPick:()=>changeFilter('category',k)}))},
    ...(statuses.length&&!locked.fileStatus?[{title:'حالة الملف',items:statuses.map(([k,count])=>({label:k,count,on:filters.fileStatus===k,onPick:pick('fileStatus',k)}))}]:[]),
    ...(locked.result?[]:[{title:'النتائج',items:[result('لصالحنا','لصالحنا'),result('غير صالحنا','ضدنا'),result('غير محدد','غير محدد')]}]),
    {title:'الجلسات القادمة',items:([['week','خلال أسبوع',p.sessions.week],['month','خلال شهر',p.sessions.week+p.sessions.month],['upcoming','كلها',p.sessions.week+p.sessions.month+p.sessions.later]] as const).map(([k,label,count])=>({label,count,on:filters.sessions===k,onPick:pick('sessions',k)}))},
    {title:'مواعيد الطعن',items:[time('week','تنتهي خلال أسبوع',p.deadline.week,true),time('month','خلال شهر',p.deadline.month),time('ended','انتهت',p.deadline.ended),...(p.deadline.logged||quick==='logged'?[time('logged','لم يُثبت',p.deadline.logged,true)]:[])]}]}
   rolls={[{label:'رول الأحكام'+(picked.size?` (${picked.size})`:''),icon:Printer,onClick:()=>setRollOpen(true)},{label:'رول الجلسات',icon:ClipboardList,onClick:()=>setDeskDialog('roll')},{label:'رول الأعمال الإدارية',icon:ClipboardCheck,onClick:()=>setDeskDialog('adminWork')},{label:'الأحكام الصادرة',icon:Landmark,onClick:()=>setDeskDialog('judgments')},{label:'كشوف القضايا',icon:FileText,onClick:()=>setDeskDialog('statements')}]}
   more={moreActions} add={canAdd?{label:addLabel,onClick:addCase}:null}
   filters={<>{!locked.result&&<label className="field"><span>النتيجة</span><Choice label="كل النتائج" empty="كل النتائج" value={outcome} onChange={setOutcome} options={['لصالحنا','غير صالحنا','غير محدد']}/></label>}{!locked.judgmentType&&<label className="field"><span>نوع الحكم</span><Choice label="كل الأنواع" empty="كل الأنواع" value={type} onChange={setType} options={TYPES}/></label>}{!locked.lawyerName&&<label className="field"><span>المحامي</span><Choice label="كل المحامين" empty="كل المحامين" value={lawyer} onChange={setLawyer} options={lawyerChoices}/></label>}{reviewFilter&&<label className="field"><span>مراجعة المستشار</span>{reviewFilter}</label>}
    <div className="dk-more-filters"><AdminWorkFilter filters={filters} onChange={changeFilter}/><span className="filter-slot" ref={setFilterSlot}/><button type="button" className={'btn'+(archive?' on':'')} aria-pressed={archive} onClick={()=>{setArchive(!archive);setPage(1)}}><ArchiveDrawer/> الأرشيف</button>{filtering&&<button type="button" className="text-link" onClick={clearFilters}>مسح الكل</button>}</div></>}
   loadingNote={<>{scoped&&access.caseScope==='selected'&&<span className="dk-note">الأعداد والبحث تخص القضايا المسموحة لك فقط.</span>}{officeError&&<span className="dk-note" role="alert">تعذر تحديث أعمال المكتب: {officeError} <button className="text-link" onClick={()=>void refreshOffice()}>إعادة المحاولة</button></span>}{filters.analysisField&&<span className="dk-note">من التحليل: {ANALYSIS_LABELS[filters.analysisField]} = <b>{filters.analysisValue}</b> <button className="text-link" onClick={()=>{setFilters(f=>({...f,analysisField:'',analysisValue:''}));history.replaceState(history.state,'',caseFiltersHash({...filters,analysisField:'',analysisValue:''}))}}>إزالة</button></span>}</>}
   chips={<CaseFilterFields records={filterRecords} inView={filterInView} extraBase={extraBase} rules={rules} clients={clients} filters={filters} locked={locked} onChange={changeFilter} onClear={clearFilters} hasFilters={filtering} total={filtered.length} triggerIn={filterSlot}/>}
   picked={picked} onPick={(ids,on)=>setPicked(old=>{const next=new Set(old);for(const id of ids){if(on)next.add(id);else next.delete(id)}return next})} onPrintPicked={()=>setRollOpen(true)} onClearPicked={()=>setPicked(new Set())}
   onOpen={(c,e)=>openFromList(c,filtered,e)} onTable={()=>leaveDeskCase(closeCase)}/>}
 // The pages themselves, set in either frame: the new red bar, or the side menu and top bar before it.
 const pages=<div className={'workspace'+(desk&&view!=='cases'?' dk-work dk-body w-cases v-'+view:'')} onClick={desk&&view!=='cases'?openRow:undefined}><input ref={fileRef} className="upload-input" type="file" accept={EXCEL_ACCEPT} onChange={e=>{if(e.target.files?.[0])importFile(e.target.files[0]);e.target.value=''}}/>
 {!loading&&dayChild(view)&&allowed('daily')&&<button type="button" className="btn back-to-day" onClick={()=>go('daily')}><ArrowRight size={15}/> العودة إلى مهام اليوم</button>}
 {loading?desk?<div className="fade-in" data-loading=""><DeskWaiting label="جارٍ تحميل سجلاتك…"/></div>:<div className="fade-in" data-loading=""><Heading title="مرحباً بك في مواثيق" sub="جارٍ تحميل سجلاتك…"/><div className="stats">{[1,2,3,4].map(x=><div className="stat skeleton" key={x} style={{height:162}}/>)}</div><div className="panel">{[1,2,3,4,5].map(x=><div className="table-skeleton skeleton" key={x}/>)}</div></div>:error?<div className="app-error"><AlertCircle size={38}/><h2>تعذر تحميل مساحة العمل</h2><p>{error}</p><button className="btn primary" onClick={load}><RefreshCw/> إعادة المحاولة</button></div>:!allowed(view)?<section className="panel panel-body"><h1>هذا القسم غير متاح لحسابك</h1><p>اختر قسماً من القائمة أو اطلب الصلاحية من مسؤول المكتب.</p></section>:<div className="fade-in">
 {scoped&&!deskList&&view!=='distribute'&&<p className="access-scope">{access.caseScope==='selected'?'الأعداد والبحث والتقارير تخص القضايا المسموحة لك فقط.':'نطاق الحساب: جميع القضايا.'} {access.canEdit?'التعديل حسب الأقسام المتاحة.':'الحساب للقراءة فقط.'}{!access.sections.length&&' لم يمنحك المسؤول أقساماً بعد.'}</p>}
 {sharedBackend&&!deskList&&(officeError?<div className="notice" role="alert">تعذر تحديث بيانات التحقق وأعمال المكتب: {officeError} <button className="text-link" onClick={()=>void refreshOffice()}>إعادة المحاولة</button></div>:!office&&<p role="status">جارٍ تحميل التحقق وأعمال المكتب…</p>)}
 {/* One screen: the totals on top, then the work and the office's follow-up beside the charts, each column scrolling by itself. */}
 <KeepAlive on={view==='overview'} render={()=><div className="overview-desk"><div className="ov-head"><Greeting name={office?.context.members.find(m=>m.id===office.context.user.id)?.displayName||''}/><Heading title="كل قضاياك، في مكان واحد" sub="نظرة على الأحكام والتنفيذ وأعمال المكتب.">{access.canExport&&<button className="btn" onClick={exportXlsx} disabled={busy}><Download/> تصدير البيانات</button>}{canAdd&&<button className="btn primary" onClick={()=>setSelected(emptyCase())}><Plus/> إضافة حكم</button>}</Heading></div><div className="stats stagger ov-stats"><Stat label="سجلات الأحكام" value={active.length} icon={Scale} foot="جميع الأحكام والتأمين" featured onClick={()=>go('cases')}/><Stat label="أحكام لصالحنا" value={favorable} icon={CheckCheck} foot={`${Math.round(favorable/Math.max(1,active.length)*100)}% من إجمالي السجلات`} onClick={()=>go('cases',{analysisField:'outcome',analysisValue:'لصالحنا'})}/><Stat label="في قائمة التنفيذ" value={eligible.length} icon={Gavel} foot="بناءً على تأكيد إجراء الخصم" onClick={()=>go('execution')}/><Stat label="الموكلون" value={groups.length} icon={Building2} foot="ملفات الجهات والأفراد" onClick={()=>go('clients')}/></div>
 <div className="ov-grid"><div className="ov-col">{sharedBackend&&access.accountKind!=='client'&&<MorningCard onOpen={id=>requestOpen({type:'case',id})} onLook={allowed('look')?()=>go('look'):undefined}/>}{office&&<OfficeSummary records={records} data={office} onReview={selection=>{setReviewSelection(selection);go('verification')}} onWork={()=>go('work')}/>}<section className="panel"><div className="panel-head"><h2>أحدث الأحكام</h2><button className="text-link" onClick={()=>go('cases')}>عرض جميع الأحكام <ArrowLeft size={15}/></button></div>{renderCaseTable(recent,true)}</section></div><div className="ov-col ov-charts"><Suspense fallback={<div className="panel skeleton" style={{height:320}}/>}><MonthlyCases records={records} onSelectMonth={month=>go('cases',caseMonthFilters(month))}/></Suspense><section className="panel"><div className="panel-head"><div><h2>نتائج الأحكام</h2><p className="panel-note">توزيع نتائج السجلات الحالية</p></div><button className="text-link" aria-label="فتح التحليل والإحصائيات" onClick={()=>go('analytics')}><ArrowUpLeft size={18}/></button></div>{renderDistribution()}</section></div></div></div>}/>
 {/* The register on one screen: the list scrolls inside its panel under a fixed header. */}
 <KeepAlive on={view==='cases'||view==='deadlines'} render={()=>deskList?renderDeskCases():<div className="list-desk"><Heading title={archive?'أرشيف الأحكام':NAV.find(n=>n.id===view)!.label} sub={(view==='cases'&&filters.category==='execution')?'ملفات التنفيذ والأحكام المستوفية لشروط الإدراج، داخل سجل القضايا الرئيسي.':(view==='cases'&&filters.category==='insurance')?'ملفات التأمين مرتبطة بالسجل الرئيسي؛ التعديل ينعكس في جميع القوائم.':view==='deadlines'?'مواعيد الطعن والمتابعة وفق مدد العمل المعتمدة.':`${filtered.length} سجل • ابحث بالكود أو الرقم الآلي أو أسماء الأطراف.`}>{registerActions}</Heading>{view==='cases'&&<CasePulse records={filterRecords} rules={rules} booked={booked} category={filters.category} onCategory={value=>changeFilter('category',value)} outcome={outcome} onOutcome={v=>{setOutcome(v);setPage(1)}} onDeadlines={()=>go('deadlines')}
  fileStatus={filters.fileStatus} sessions={filters.sessions} onPick={(category,key,value)=>{setFilters(current=>({...current,category,fileStatus:'',sessions:'',[key]:value}));setPage(1)}}/>} {(view==='cases'&&filters.category==='execution')&&<div className="notice"><Gavel/><span>يجمع هذا القسم ملفات التنفيذ المضافة يدوياً والأحكام المستوفية لشروط الإدراج. إضافة ملف هنا لا تؤكد نتيجة الحكم أو عدم وجود طعن؛ الجاهزية والمواعيد تُحسب من البيانات المؤكدة.</span></div>}{view==='deadlines'&&<div className="actions deadline-bar" style={{marginBottom:20}}><Tabs value={deadlineFilter} onValueChange={setDeadlineFilter} dir="rtl"><TabsList><TabsTrigger value="overdue">المهل المنتهية</TabsTrigger><TabsTrigger value="soon">خلال خمسة أيام</TabsTrigger><TabsTrigger value="followup">متابعات اليوم</TabsTrigger></TabsList></Tabs><DateField label="تاريخ التقرير" value={reportDate} onChange={setReportDate}/>{access.canExport&&<button className="btn" onClick={()=>window.print()}><Printer/> طباعة</button>}</div>}<section className="panel list-desk-panel body-boxes"><i className="body-title" data-title="البحث والتصفية" aria-hidden/><div className="toolbar"><div className="searchbox"><Search/><input ref={searchRef} placeholder="ابحث بالكود، الرقم الآلي، الرقم المدني، الموكل…" value={search} onChange={e=>setSearch(e.target.value)} aria-label="بحث في الأحكام"/></div>{!locked.result&&<Choice className="filter" label="كل النتائج" empty="كل النتائج" value={outcome} onChange={setOutcome} options={['لصالحنا','غير صالحنا','غير محدد']}/>}{!locked.judgmentType&&<Choice className="filter" label="كل الأنواع" empty="كل الأنواع" value={type} onChange={setType} options={TYPES}/>}{!locked.lawyerName&&<Choice className="filter" label="كل المحامين" empty="كل المحامين" value={lawyer} onChange={setLawyer} options={lawyerChoices}/>}{view==='cases'&&reviewFilter}{view==='cases'&&<AdminWorkFilter filters={filters} onChange={changeFilter}/>}<span className="filter-slot" ref={setFilterSlot}/>{view==='cases'&&<button className={'icon-btn '+(archive?'bg-secondary':'')} aria-label="عرض الأرشيف" title="الأرشيف" onClick={()=>{setArchive(!archive);setPage(1)}}><ArchiveDrawer/></button>}</div>{filters.analysisField&&<div className="analysis-filter"><span>من التحليل: {ANALYSIS_LABELS[filters.analysisField]} = <strong>{filters.analysisValue}</strong> · {filtered.length} سجل مطابق</span><button className="text-link" onClick={()=>{setFilters(f=>({...f,analysisField:'',analysisValue:''}));history.replaceState(history.state,'',caseFiltersHash({...filters,analysisField:'',analysisValue:''}))}}>إزالة تصفية التحليل</button></div>}<CaseFilterFields records={filterRecords} inView={filterInView} extraBase={extraBase} rules={rules} clients={clients} filters={filters} locked={locked} onChange={changeFilter} onClear={clearFilters} hasFilters={Boolean(Object.entries(filters).some(([key,value])=>key!=='category'&&value.trim())||outcome||type||lawyer||reviewed)} total={filtered.length} triggerIn={filterSlot}/><i className="body-title" data-title={view==='deadlines'?'المواعيد':archive?'القضايا المؤرشفة':'القضايا'} aria-hidden/>{renderCaseTable(filtered.slice((currentPage-1)*pageSize,currentPage*pageSize),false,true,view==='deadlines'&&deadlineFilter==='followup'?{title:'لا متابعات في هذا اليوم',text:'تظهر هنا القضايا التي لها «موعد متابعة» في سجل إجراءاتها أو جلسة تالية من ترحيل الجلسات، أو جلسة أو مهمة في «المهام والجلسات» بهذا التاريخ.'}:undefined)}<i className="body-title" data-title="الصفحات" aria-hidden/><PageNavigation page={currentPage} pages={pageCount} total={filtered.length} onChange={setPage}/></section></div>}/>
 <React.Fragment key={view}>
 {view==='daily'&&(office?<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><DayDesk records={allRecords} rules={rules} clients={clients} work={office.work} members={office.context.members} user={office.context.user}
  missionsOn={canReadCases(access)||access.sections.includes('work')} canPost={canChangeCase} canWork={access.canEdit&&access.sections.includes('work')} canReport={owner||access.sections.includes('daily')} reviewer={owner||readsAllReports(powers)} canManageTeam={owner||canManageStaff(powers)}
  ownCasesOnly={access.caseScope==='selected'} printedBy={office.context.user.username} onOpen={deskProps.onOpen} onSaved={deskProps.onSaved} onWorkChanged={()=>void refreshOffice()}/></Suspense>
  :<p role="status">{officeError||'جارٍ التحميل…'}</p>)}
 {view==='paper'&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><PaperFilesPage/></Suspense>}
 {view==='analytics'&&<div className="list-desk"><Heading title="التحليل والإحصائيات" sub="تُحدَّث الأعداد مباشرة من سجلات الأحكام، وتشمل التأمين.">{access.canExport&&<button className="btn" onClick={()=>window.print()}><Printer/> طباعة التقرير</button>}{access.canExport&&<button className="btn" onClick={exportXlsx} disabled={busy}>{busy?<LoaderCircle className="spin"/>:<Download/>} تصدير Excel</button>}</Heading><div className="stats stagger"><Stat label="إجمالي السجلات" value={active.length} icon={Scale} foot="عدد سجلات الأحكام" featured onClick={()=>go('cases')}/><Stat label="الموكلون" value={groups.length} icon={Building2} foot="ملفات الجهات والأفراد" onClick={()=>go('clients')}/><Stat label="سجلات التأمين" value={insurances.length} icon={ShieldCheck} foot="ضمن إجمالي الأحكام" onClick={()=>go('insurance')}/><Stat label="أرقام تحتاج استكمال" value={missing} icon={AlertCircle} foot="لا تُستبدل بأرقام تقديرية" onClick={()=>go('cases',{numberStatus:'missing'})}/></div><div className="desk-scroll"><div className="notice">تُحسب الأعداد من {active.length} سجل حكم نشط، مع استبعاد {records.length-active.length} سجل مؤرشف. سجل الحكم ليس بالضرورة قضية فريدة؛ قد تحمل القضية أكثر من حكم. اضغط أي توزيع لعرض سجلاته. نتيجة الحكم وحالة الملف والطعن تُحسب من البيانات المحفوظة وإعدادات المدد؛ الاعتماد بالمراجعة يظهر منفصلاً أدناه.</div>{office&&<OfficeSummary records={records} data={office} onReview={selection=>{setReviewSelection(selection);go('verification')}} onWork={()=>go('work')}/>}<div className="info-grid"><section className="panel"><div className="panel-head"><h2>نتائج الأحكام</h2></div>{renderDistribution()}</section><section className="panel"><div className="panel-head"><h2>أنواع الأحكام</h2></div><div className="panel-body"><Bars rows={Object.entries(active.reduce<Record<string,number>>((a,c)=>{const t=c.type||'يحتاج مراجعة';a[t]=(a[t]||0)+1;return a},{}))} onSelect={v=>go('cases',{analysisField:'type',analysisValue:v})}/></div></section><section className="panel"><div className="panel-head"><h2>حالة الملفات</h2></div><div className="panel-body"><Bars rows={Object.entries(active.reduce<Record<string,number>>((acc,c)=>{const t=state(c).status;acc[t]=(acc[t]||0)+1;return acc},{})).sort((a,b)=>b[1]-a[1])} onSelect={v=>go('cases',{analysisField:'status',analysisValue:v})}/></div></section><section className="panel"><div className="panel-head"><h2>حالة الطعن المعتمدة</h2></div><div className="panel-body"><Bars rows={['تم','لا يوجد','غير مؤكد'].map(t=>[t,active.filter(c=>state(c).appeal===t).length])} onSelect={v=>go('cases',{analysisField:'appeal',analysisValue:v})}/><p className="subtitle" style={{marginTop:25}}>الحالة غير المؤكدة لا تعني عدم وجود طعن.</p><h3 className="section-title">حالة الطعن المسجلة</h3><Bars rows={Object.entries(active.reduce<Record<string,number>>((acc,c)=>{const t=c.appealRecorded||'غير مسجل';acc[t]=(acc[t]||0)+1;return acc},{}))} onSelect={v=>go('cases',{analysisField:'appealRecorded',analysisValue:v})}/></div></section></div><section ref={clientListRef} id="client-distribution" tabIndex={-1} aria-labelledby="client-distribution-title" className="panel" style={{marginTop:24,scrollMarginTop:24}}><div className="panel-head"><h2 id="client-distribution-title">توزيع الموكلين ({groups.length})</h2></div><div className="panel-body"><div className="info-grid">{groups.map(([name,count,id])=><button className="bar-item" key={id} style={{background:'none',border:0,textAlign:'right'}} onClick={()=>go('cases',{clientEntityId:id})}><div className="bar-label"><span>{name}</span><b className="mono">{count}</b></div><div className="bar-track"><div className="bar-fill" style={{width:`${count/groups[0][1]*100}%`}}/></div></button>)}</div></div></section>{missing>0&&<section className="panel" style={{marginTop:24}}><div className="panel-head"><h2>سجلات تحتاج الرقم الآلي</h2></div>{renderCaseTable(active.filter(needsAutoNumber),true)}</section>}</div></div>}
 {view==='work'&&office&&<OfficeWork compact canModerate={powers.includes('chat')} key={workFocus?.at||'work'} focusId={workFocus?.id} items={office.work} context={office.context} records={records} onChanged={()=>void refreshOffice()} onOpenCase={c=>setSelected(records.find(r=>r.id===c.id)||null)}/>}
 {view==='verification'&&office&&<OfficeVerification records={records} data={office} initial={reviewSelection} onOpenCase={c=>{setSelectedTab('verification');setSelected(c)}}/>}
 {view==='conflicts'&&<OfficeConflicts records={records} clients={clients} onOpenCase={setSelected}/>}
 {view==='activity'&&canOpen(access,'activity',owner)&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><StaffActivity owner={owner} work={office?.work||[]} members={office?.context.members||[]} canPrint={access.canExport} printedBy={office?.context.user.username||''} onOpenCase={id=>{const c=allRecords.find(r=>r.id===id);if(c)setSelected(c);else toast.error('القضية غير ظاهرة في حسابك أو حُذفت.')}}/></Suspense>}
 {view==='clients'&&<ClientDirectory rules={rules} canCollections={sharedBackend&&access.sections.includes('collections')} readOnly={!canChangeClient} clients={clients} records={records} canMerge={canMerge} onSaved={onClientSaved} onReload={load} onShowCases={id=>go('cases',{clientEntityId:id})} onAddCase={canAdd?id=>setSelected(newCategoryCase('',id)):undefined} onOpenCase={setSelected}/>}
 {(view==='roll'||view==='adminWork')&&<div className="list-desk"><Heading title={DESK_PAGES.find(d=>d[0]===view)![1]} sub={view==='roll'?'كل جلسة قادمة في سطر • ابحث بالكود أو الرقم الآلي أو أسماء الأطراف أو المحكمة.':'كل عمل إداري في سطر • ابحث بالكود أو الرقم الآلي أو أسماء الأطراف أو العمل.'}>{registerActions}</Heading><Suspense fallback={<p role="status">جارٍ التحميل…</p>}>{view==='roll'?<SittingsRegister {...deskProps} onRoll={()=>setDeskDialog('roll')}/>:<AdminRegister {...deskProps}/>}</Suspense></div>}
 {view==='check'&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><SittingChecks records={allRecords} canEdit={access.canEdit} onOpen={deskProps.onOpen} onChanged={()=>void refreshOffice()}/></Suspense>}
 {view==='distribute'&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><RollDistribute records={allRecords} work={office?.work||[]} canEdit={access.canEdit} canExport={access.canExport} onOpen={deskProps.onOpen} onChanged={()=>void refreshOffice()}/></Suspense>}
 {isDesk(view)&&view!=='roll'&&view!=='adminWork'&&<div className="list-desk"><Suspense fallback={<p role="status">جارٍ التحميل…</p>}><Heading title={DESK_PAGES.find(d=>d[0]===view)![1]} sub={DESK_PAGES.find(d=>d[0]===view)![2]}/><CaseDesk page={view} {...deskProps}/></Suspense></div>}
 {view==='deleted'&&owner&&sharedBackend&&<><Heading title="القضايا المحذوفة" sub="ما حُذف نهائياً وسببه ووقته ومن حذفه؛ تُستعاد القضية خلال 30 يوماً من حذفها."/><DeletedCases/></>}
 {view==='settings'&&<><Heading title="الإعدادات والبيانات" sub="مدد العمل، استيراد السجلات، والنسخ الاحتياطية."/><div className="info-grid">{powers.includes('settings')&&<section className="panel"><div className="panel-head"><h2>مدد احتساب المواعيد</h2></div><div className="panel-body"><p className="subtitle" style={{marginBottom:22}}>الأيام تقويمية، وتبدأ من تاريخ الحكم وفق إعدادات ملف المكتب.</p><div className="form-grid">{[['first','حكم أول درجة'],['appeal','حكم استئناف'],['objection','إشكال'],['execution','موعد التنفيذ'],['warning','التنبيه قبل الموعد']].map(([key,label])=><Field key={key} label={label+' (يوم)'} type="number" value={String(draftRules[key as keyof Rules])} onChange={v=>setDraftRules(r=>({...r,[key]:Number(v)}))}/>)}</div><button className="btn primary" style={{marginTop:22}} onClick={async()=>{try{await api('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:draftRules})});setRules(draftRules);toast.success('حُفظت مدد المواعيد')}catch(e){toast.error((e as Error).message)}}}><Save/> حفظ الإعدادات</button></div></section>}<section className="panel"><div className="panel-head"><h2>ملفات المكتب</h2></div><div className="panel-body"><div className="help-block"><h3>تصدير السجلات</h3><p>ملف Excel يشمل الأحكام والتنفيذ والتأمين والإجراءات والتحليل.</p>{access.canExport&&<button className="btn" style={{marginTop:12}} onClick={exportXlsx} disabled={busy}><Download/> تنزيل Excel</button>}</div>{powers.includes('settings')&&<div className="help-block"><h3>إضافة سجلات من Excel</h3><p>تُعرض معاينة قبل الاستيراد. تُتجاوز المطابقات دون الكتابة فوق السجلات الحالية.</p><button className="btn" style={{marginTop:12}} onClick={()=>fileRef.current?.click()} disabled={busy}><Upload/> اختيار ملف</button></div>}{owner&&<div className="help-block"><h3>نسخة كاملة للبيانات</h3><p>تنزيل السجلات والموكلين والمراجعات ومراجعها والمهام وسجل التغييرات وبيانات المرفقات بصيغة JSON. لا تشمل كلمات المرور أو محتوى ملفات PDF؛ نزّل المرفقات منفصلة من ملف القضية.</p><button className="btn" style={{marginTop:12}} onClick={()=>void backup()} disabled={busy}><Download/> نسخة احتياطية</button></div>}</div></section></div></>}
 </React.Fragment></div>}<footer className="footer-note"><span>Mawatheeq · مكتب مواثيق للمحاماة</span><span>الأعداد تخص سجلات الأحكام • التواريخ DD/MM/YYYY</span></footer></div>;
 return <DeskDress.Provider value={desk}>{desk?<div className="dk" dir="rtl"><DeskBar label="صفحات القضايا" here={dayChild(view)&&view!=='daily'?'daily':view==='distribute'&&!hands?'roll':view} go={go} sections={barSections({total:active.length,errors:deskErrors,reports:deskCount(reportDesk),access,owner:admin,deletes:owner&&sharedBackend,checks:allowed('check'),hands,mail:mailOk?mailCounts?.total||0:null})}
   foot={allowed('settings')?{id:'settings',label:'الإعدادات',icon:Settings}:undefined} account={<><AccountMenu/><TopbarClock short/></>}
   bell={(showDeadlines||showWork)&&<NotificationBell notices={notices} onOpen={openNotice}/>}
   // The icons every workspace has come last, so each keeps its place from one to the next.
   tools={<><button type="button" className="icon-btn" aria-label="بحث سريع" title="بحث سريع (Ctrl K)" aria-keyshortcuts="Control+K" onClick={()=>setSearchOpen(true)}><Search/></button><button type="button" className="icon-btn" aria-label="اختصارات لوحة المفاتيح" title="اختصارات لوحة المفاتيح (؟)" onClick={()=>setShortcutsOpen(true)}><CircleHelp/></button><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/></>}/>
  <main className={'main dk-page'+(!loading&&onDesk(view)?' on-desk':'')+' full'+(scoped?' scoped':'')}><DeskOver/>{pages}</main></div>
  :<SidebarProvider style={{'--sidebar-width':'246px'} as React.CSSProperties}><Sidebar side="right"><Nav view={view} go={go} total={active.length} errors={deskErrors} reports={deskCount(reportDesk)} access={access} owner={admin} deletes={owner&&sharedBackend} checks={allowed('check')} hands={hands} mail={mailOk?mailCounts?.total||0:null}/></Sidebar><main className={'main'+(!loading&&onDesk(view)?' on-desk':'')+(scoped?' scoped':'')}><header className="topbar"><div className="breadcrumb"><SidebarTrigger/><span>مساحة العمل</span><ChevronLeft size={13}/>{dayChild(view)&&allowed('daily')&&<><button type="button" className="crumb-link" onClick={()=>go('daily')}>مهام اليوم والتقرير</button><ChevronLeft size={13}/></>}<b style={{fontWeight:500,color:'var(--foreground)'}}>{NAV.find(n=>n.id===view)?.label||DESK_PAGES.find(d=>d[0]===view)?.[1]||(view==='settings'?'الإعدادات والبيانات':view==='mail'?'البريد':view==='paper'?'ملفاتي الورقية':view==='deleted'?'القضايا المحذوفة':view==='distribute'?'توزيع الرول':view==='check'?'مطابقة الجلسات':'')}</b>{pageHelp(view,rules).length>0&&<PageHelp items={pageHelp(view,rules)}/>}</div><div className="top-left"><TopbarClock/><button className="btn quick-search-trigger" aria-label="بحث سريع" onClick={()=>setSearchOpen(true)} aria-keyshortcuts="Control+K"><Search size={16}/><span>بحث سريع</span><kbd>Ctrl K</kbd></button>{(showDeadlines||showWork)&&<NotificationBell notices={notices} onOpen={openNotice}/>}<MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/><AccountMenu/></div></header>{pages}</main></SidebarProvider>}{shortcutsOpen&&<ShortcutsDialog sections={quickSections} onClose={()=>setShortcutsOpen(false)}/>}<QuickSearch open={searchOpen} onOpenChange={setSearchOpen} recent={allowed('cases')?recentCases:[]} cases={allowed('cases')?records:[]} clients={allowed('cases')?clients:[]} sections={quickSections} actions={[...(canAdd?[{id:'add-case',label:'إضافة قضية جديدة',run:()=>setSelected(emptyCase())}]:[]),...(access.canExport?[{id:'export',label:'تصدير السجلات إلى Excel',run:()=>void exportXlsx()}]:[])]} onOpenCase={setSelected} onOpenClient={c=>go('cases',{clientEntityId:c.id})} onGo={go}/><Toaster position="bottom-left" dir="rtl" theme="light"/><CaseHost onBack={backTo} ref={caseHost} userId={userId} desk={desk} render={(selected,selectedTab,enter,browseIds)=><CaseDetail desk={desk} canEditCode={admin} canDelete={owner} onDeleted={()=>{setSelected(null);setSelectedTab('case')}} view={effectiveView(access)} records={allRecords} caseLabel={id=>{const r=allRecords.find(x=>x.id===id);return r?`كود ${r.code||'—'}${r.autoNumber?' · الرقم الآلي '+r.autoNumber:''} · ${r.clientEntityName||r.client||'—'} ضد ${r.opponent||'—'}`:''}} canManageSessions={canManageRecords(powers)} suggest={caseSuggestOf()} members={office?.context.members||[]} canSchedule={access.canEdit&&(allowed('work')||allowed('secretary'))} canAccounting={access.sections.includes('accounting')} canCollections={access.sections.includes('collections')} canEditCollections={access.canEdit} lawyers={lawyerOptions} nav={caseNavFor(selected,browseIds)} enter={enter} onNavigate={(c,dir)=>{setEnter(dir);setSelected(c)}} work={office?.work||[]} printedBy={office?.context.user.username||''} userId={office?.context.user.id||''} canEdit={canChangeCase} canEditClients={canChangeClient} lockClientLinks={access.caseScope==='selected'} canVerify={allowed('verification')} canEditVerification={access.canEdit} canEditDocuments={access.canEdit&&allowed('documents')} key={selected.id} record={selected} rules={rules} initialTab={selectedTab} canManageReviews={powers.includes('reviews')} canModerate={powers.includes('chat')} onOfficeChanged={()=>void refreshOffice()} review={office&&allowed('verification')?{review:marks.get(selected.id),mine:mayReview,members:office.context.members,userName:office.context.user.username,onReviewed}:undefined} clients={clients} asOf={view==='deadlines'?reportDate:todayISO()} onClientSaved={onClientSaved} onClose={()=>{setSelected(null);setSelectedTab('case')}} onSaved={c=>{void refreshOffice();setRecords(rs=>rs.some(r=>r.id===c.id)?rs.map(r=>r.id===c.id?c:r):[...rs,c]);void load()}}/>}/>{importRows&&<WorkbookImport rows={importRows.rows} file={importRows.file} onClose={()=>setImportRows(null)} onDone={()=>{setImportRows(null);void load()}}/>}{rollOpen&&<JudgmentRoll shown={filtered} selected={filtered.filter(c=>picked.has(c.id)).concat(records.filter(c=>picked.has(c.id)&&!filtered.includes(c)))} all={active} shownLabel={view==='deadlines'?'المهل المعروضة':'القضايا المعروضة حسب التصفية'} toRow={rollRow} printedBy={office?.context.user.username||''} canPrint={access.canExport} onClose={()=>setRollOpen(false)}/>}{deskDialog&&<Dialog open onOpenChange={v=>{if(!v)setDeskDialog(null)}}><DialogContent dir="rtl" className="office-dialog roll-dialog desk-dialog"><DialogHeader><DialogTitle>{deskDialog==='roll'?'رول الجلسات':deskDialog==='adminWork'?'رول الأعمال الإدارية':DESK_PAGES.find(d=>d[0]===deskDialog)![1]}</DialogTitle><DialogDescription>{DESK_PAGES.find(d=>d[0]===deskDialog)![2]}</DialogDescription></DialogHeader><Suspense fallback={<p role="status">جارٍ التحميل…</p>}><CaseDesk page={deskDialog} bare {...deskProps}/></Suspense></DialogContent></Dialog>}</DeskDress.Provider>
}
function Bars({rows,onSelect}:{rows:(string|number)[][];onSelect:(label:string)=>void}){const max=Math.max(1,...rows.map(r=>Number(r[1])));return <div className="bar-list">{rows.map(([label,count])=><button className="bar-item" key={label} onClick={()=>onSelect(String(label))}><div className="bar-label"><span>{label}</span><b className="mono">{count}</b></div><div className="bar-track"><div className="bar-fill" style={{width:`${Number(count)/max*100}%`}}/></div></button>)}</div>}

/** A short greeting by time of day with the signed-in name. */
/** The greeting follows the time of day in Kuwait and updates itself while the page stays open. */
function greetingFor(d:Date){const parts=new Intl.DateTimeFormat('en-GB',{hour:'numeric',hourCycle:'h23',weekday:'short',timeZone:'Asia/Kuwait'}).formatToParts(d);
 const h=Number(parts.find(p=>p.type==='hour')?.value),fri=parts.find(p=>p.type==='weekday')?.value==='Fri';
 if(h<4)return {icon:'🌌',text:'طاب سهرك'};if(h<6)return {icon:'🌅',text:'صباح الخير، بكّرت اليوم'};
 if(h<12)return fri?{icon:'🕌',text:'جمعة مباركة'}:{icon:'☀️',text:'صباح الخير'};if(h<15)return {icon:'🌤️',text:'طاب نهارك'};
 if(h<18)return {icon:'⛅',text:'طاب عصرك'};if(h<21)return {icon:'🌇',text:'مساء الخير'};return {icon:'🌙',text:'طابت ليلتك'}}
function Greeting({name}:{name:string}){const account=useContext(AccountContext);const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),60000);return()=>clearInterval(t)},[]);const {icon,text}=greetingFor(now);
 return <div className="greeting"><span aria-hidden>{icon}</span> {text}{name.trim()?<>، <b>{name.trim()}</b></>:account?.username&&<>، <b dir="ltr">{account.username}</b></>}</div>}
