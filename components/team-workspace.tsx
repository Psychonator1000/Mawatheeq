import {Suspense,lazy,useEffect,useState} from 'react';
import {ChartNoAxesColumn,Clock3,FilePen,History,KeyRound,Network,Users} from 'lucide-react';
import AccountMenu from './account-menu';
import MailBell from './mail/mail-bell';
import {AssistantSlot,ChatSlot,PaperSlot,PrepSlot,TicketSlot} from './chat-slot';
import BrandLogo from './brand-logo';
import OfficeStaff from './office-staff';
import {Toaster} from './ui/sonner';
import {officeRequest} from '@/lib/local-auth';
import {api} from './shared';
import type {OfficeContext,WorkItem} from '@/lib/office';
import {officePages} from '@/lib/office-api';
import {requestOpen} from '@/lib/open-record';
import {connectionRequest} from '@/lib/local-auth';
import {glide} from '@/lib/glide';
import {useBack} from '@/lib/back';
import {useKeptState} from '@/lib/kept-state';
import {useLook} from '@/lib/use-look';
import {DeskWaiting} from './desk/waiting';
import DeskBar,{type BarSection} from './desk/bar';
import {DeskDress} from './desk/dress';
import {openRow} from './desk/frame';
import TopbarClock from './topbar-clock';
import type {ActivityPage} from './staff-activity';
const StaffActivity=lazy(()=>import('./staff-activity'));
const ConnectionKeys=lazy(()=>import('./connection-keys'));
import type {CaseRecord} from '@/lib/domain';
import {ALL_POWERS,powersOf,type Permissions} from '@/lib/permissions';

type Page='tree'|'list'|ActivityPage|'keys';
const one=(id:Page,label:string,icon:BarSection['icon']):BarSection=>({key:id,label,icon,home:id,items:[{id,label,icon}]});
const PAGES=[one('tree','الهيكل',Network),one('list','الموظفون',Users),one('cases','التعديلات',FilePen),one('team','الأداء',ChartNoAxesColumn),one('time','وقت العمل',Clock3),one('log','السجل',History),one('keys','المفاتيح',KeyRound)];

/**
 * «فريق المكتب»: accounts, job roles, pages, cases and admin powers, on a page of its own for the owner and admins
 * holding the staff power. The case list is only used to pick cases and lawyer names, within the admin's own scope.
 * «نشاط الموظفين» is its second tab (owner, 16 December 2026: «move this to employee setup»): the same people may open both.
 */
export default function TeamWorkspace({access,owner}:{access:Permissions;owner:boolean}) {
 const [context,setContext]=useState<OfficeContext|null>(null),[records,setRecords]=useState<CaseRecord[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the loader resets its state before fetching
 useEffect(()=>{let active=true;setLoading(true);setError('');
  Promise.all([officeRequest<OfficeContext>('context'),api('/api/cases').then((d:{cases:CaseRecord[]})=>d.cases).catch(()=>[] as CaseRecord[])])
   .then(([ctx,cases])=>{if(active){setContext(ctx);setRecords(cases)}}).catch(e=>{if(active)setError((e as Error).message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[version]);
 // Read again after a change to the staff (there is no «تحديث» button: owner, 24 November 2026).
 const refresh=()=>setVersion(v=>v+1);
 const [tab,setTab]=useKeptState<'team'|'activity'|'keys'>('team-tab','team'),[work,setWork]=useState<WorkItem[]|null>(null);
 // In the look of the cases page every one of them is a page on the red bar.
 const desk=useLook()==='desk',[page,setPage]=useKeptState<Page>('team-page','tree');
 // «مفاتيح الربط» for the one account named for it alone (owner, 21 December 2026: «only I see this … for security purposes»).
 const [keysOk,setKeysOk]=useState(false);
 useEffect(()=>{if(owner)connectionRequest<boolean>('allowed').then(v=>setKeysOk(v===true),()=>setKeysOk(false))},[owner]);
 // The tasks, for the team's performance, once the activity tab is first opened.
 const activity=desk?page==='team':tab==='activity';
 useEffect(()=>{if(activity&&!work)officePages<WorkItem>('work_page').then(setWork,()=>setWork([]))},[activity,work]);
 const notes=<>{loading&&(desk?<DeskWaiting label="جارٍ تحميل فريق المكتب…"/>:<p role="status">جارٍ تحميل فريق المكتب…</p>)}{error&&<p className="notice" role="alert">{error}</p>}
   {context&&!context.canManage&&<p className="notice" role="status">{context.switchedBy?'أنت داخل هذا الحساب بالتبديل، وصلاحيات الإدارة لا تعمل في جلسات التبديل حمايةً للحسابات. لإدارة الفريق بصلاحيات هذا الحساب، عد إلى حسابك ثم سجّل الدخول باسم هذا الحساب وكلمة مروره.':'لا يملك هذا الحساب صلاحية إدارة الفريق. يمنحها مسؤول المكتب من «فريق المكتب».'}</p>}</>;
 const here:Page=(page==='keys'&&!keysOk)||(page==='log'&&!owner)?'tree':page;
 useBack('page',desk?here:null,id=>glide(()=>setPage(id as Page)));
 if(desk){
  return <DeskDress.Provider value><div className="dk" dir="rtl">
   <DeskBar label="أقسام فريق المكتب" here={here} go={id=>setPage(id as Page)} sections={PAGES.filter(s=>(s.key!=='keys'||keysOk)&&(s.key!=='log'||owner))} account={<><AccountMenu/><TopbarClock short/></>} bell={<MailBell/>} tools={<><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/></>}/>
   <main className="main dk-page on-desk full"><div className="workspace dk-work dk-body w-team" onClick={openRow}><div className="fade-in">{notes}
    {context&&(here==='tree'||here==='list')&&<OfficeStaff context={context} records={records} powers={owner?ALL_POWERS:powersOf(access)} onChanged={refresh} page={here}/>}
    {here==='keys'&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><ConnectionKeys/></Suspense>}
    {context&&(here==='cases'||here==='team'||here==='time'||here==='log')&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><StaffActivity key={here} page={here} owner={owner} work={work||[]} members={context.members} canPrint={access.canExport} printedBy={context.user.username} onOpenCase={id=>requestOpen({type:'case',id})}/></Suspense>}
   </div></div></main><Toaster position="bottom-left" dir="rtl" theme="light"/></div></DeskDress.Provider>}
 return <main className="department-shell theme-team on-desk" dir="rtl"><header className="department-topbar"><div className="department-brand"><BrandLogo/><span>مواثيق <small>فريق المكتب</small></span></div><div className="actions"><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/><AccountMenu/></div></header>
  <div className="department-content desk-page">
   {notes}
   <div className="department-tabs view-switch" role="group" aria-label="صفحات فريق المكتب"><button className={'btn '+(tab==='team'?'primary':'')} aria-pressed={tab==='team'} onClick={()=>setTab('team')}>فريق المكتب والصلاحيات</button><button className={'btn '+(tab==='activity'?'primary':'')} aria-pressed={tab==='activity'} onClick={()=>setTab('activity')}>نشاط الموظفين</button>{keysOk&&<button className={'btn '+(tab==='keys'?'primary':'')} aria-pressed={tab==='keys'} onClick={()=>setTab('keys')}>مفاتيح الربط</button>}</div>
   {context&&tab==='team'&&<OfficeStaff context={context} records={records} powers={owner?ALL_POWERS:powersOf(access)} onChanged={refresh}/>}
   {tab==='keys'&&keysOk&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><ConnectionKeys/></Suspense>}
   {context&&tab==='activity'&&<Suspense fallback={<p role="status">جارٍ التحميل…</p>}><StaffActivity owner={owner} work={work||[]} members={context.members} canPrint={access.canExport} printedBy={context.user.username} onOpenCase={id=>requestOpen({type:'case',id})}/></Suspense>}
  </div><footer className="department-footer">مواثيق · فريق المكتب والصلاحيات</footer>
  <Toaster position="bottom-left" dir="rtl" theme="light"/></main>;
}
