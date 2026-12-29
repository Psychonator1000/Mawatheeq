import {Suspense,lazy,useContext,useEffect,useState} from 'react';
import {EMPTY_WORKSPACE_EVENT,OPEN_EVENT,OPEN_WORKSPACE_EVENT,pendingOpen} from '@/lib/open-record';
import AccountMenu,{AccountContext} from './account-menu';
import MailBell from './mail/mail-bell';
import {Toaster} from './ui/sonner';
import {AssistantSlot,ChatSlot,PaperSlot,PrepSlot,TicketSlot} from './chat-slot';
import {glide} from '@/lib/glide';
import {useBack} from '@/lib/back';
import {leaveDeskCase} from '@/lib/desk-case';
import {type Permissions} from '@/lib/permissions';
import {workspaceStorageKey} from '@/lib/departments';
import {useLook} from '@/lib/use-look';
import {DeskDress} from './desk/dress';
import {DeskBoot} from './desk/waiting';
// Each workspace is downloaded when it is opened, so a person only loads the parts they use.
const Workspace=lazy(()=>import('./workspace'));
const DepartmentWorkspace=lazy(()=>import('./departments/department-shell'));
const TeamWorkspace=lazy(()=>import('./team-workspace'));
// Shared window, table and form styles load up front (before the workspace styles and themes), whichever
// workspace opens first; the workspaces themselves load on demand.
import './office.css';
import './workspaces.css';
import BrandLogo from './brand-logo';
import {WorkspacePillars,hubWorkspaces,type HubId} from './workspace-cards';
export default function WorkspaceHub({access,owner}:{access:Permissions;owner:boolean}) {
 // Workspaces found to have no page this account may see are left out (they said so when opened).
 const [empty,setEmpty]=useState<HubId[]>([]);
 const allowed=hubWorkspaces(access,owner,empty);
 // An account with a single page opens it directly, without the chooser.
 const only=allowed.length===1?allowed[0]:null;
 const [selected,setSelected]=useState<HubId|null>(()=>{const saved=sessionStorage.getItem(workspaceStorageKey) as HubId;return allowed.includes(saved)?saved:only});
 // The workspace just left is the one open on the chooser.
 const [last,setLast]=useState<HubId|null>(null);
 // An open case is left with its workspace: unsaved edits are asked about first, whichever way leads out (the logo, the account
 // menu, Back, a page's own button to another workspace). `false` while it asks.
 function choose(id:HubId|null){let left=false;leaveDeskCase(()=>{left=true;
   glide(()=>{setSelected(id);if(id)setLast(id)},'space',{way:id?'next':'prev'});if(id)sessionStorage.setItem(workspaceStorageKey,id);else sessionStorage.removeItem(workspaceStorageKey)},'المغادرة دون حفظ');return left?undefined:false as const}
 // A record opened from chat or elsewhere is shown in the case workspace.
 useEffect(()=>{const on=()=>{if(pendingOpen()&&allowed.includes('legal')&&selected!=='legal')choose('legal')};addEventListener(OPEN_EVENT,on);return()=>removeEventListener(OPEN_EVENT,on)});
 // A page's own button to another workspace («فريق المكتب» from an empty team list, for example).
 useEffect(()=>{const on=(e:Event)=>{const w=(e as CustomEvent<{workspace:HubId}>).detail?.workspace;if(w&&allowed.includes(w)&&selected!==w)choose(w)};addEventListener(OPEN_WORKSPACE_EVENT,on);return()=>removeEventListener(OPEN_WORKSPACE_EVENT,on)});
 // An opened workspace with nothing to show for this account: the next one the account uses opens instead.
 useEffect(()=>{const on=(e:Event)=>{const w=(e as CustomEvent<{workspace:HubId}>).detail?.workspace;if(!w||empty.includes(w))return;
  const rest=allowed.filter(x=>x!==w);setEmpty(x=>[...x,w]);if(selected===w||!selected)choose(rest[0]||null)};
  addEventListener(EMPTY_WORKSPACE_EVENT,on);return()=>removeEventListener(EMPTY_WORKSPACE_EVENT,on)});
 const account=useContext(AccountContext),desk=useLook()==='desk';
 const current=selected&&allowed.includes(selected)?selected:only;
 // Back from a workspace is choosing one again.
 useBack('space',current||'choose',v=>choose(v==='choose'?null:v as HubId));
 if(current)return <AccountContext.Provider value={account&&{...account,onSwitchWorkspace:only?undefined:()=>choose(null)}}><Suspense fallback={desk?<DeskBoot label="جارٍ تحميل مساحة العمل…"/>:<p className="page-loading" role="status">جارٍ تحميل مساحة العمل…</p>}>{current==='legal'?<Workspace access={access} owner={owner}/>:current==='team'?<TeamWorkspace access={access} owner={owner}/>:<DepartmentWorkspace key={current} workspace={current} access={access}/>}</Suspense></AccountContext.Provider>;
 return <DeskDress.Provider value={desk}><main className={'workspace-chooser'+(desk?' dk-choose':'')} dir="rtl"><header className="chooser-bar"><BrandLogo/><div><h1>اختر مساحة عملك</h1><p>كل فريق يعمل بأدواته، وجميع السجلات مترابطة.</p></div><div className="chooser-account">{desk?<><AccountMenu/><div className="dk-top dk-quiet"><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/></div></>:<><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/><AccountMenu/></>}</div></header>
 {allowed.length?<WorkspacePillars ids={allowed} last={last} onChoose={choose}/>:<section className="panel"><h2>لم تُحدد مساحة عمل لحسابك بعد</h2><p>اطلب من مسؤول المكتب تحديد المساحات والقضايا المسموحة لك.</p></section>}
 <p className="workspace-footnote">تظهر المساحات التي أتاحها مسؤول المكتب لحسابك. صلاحيات القضايا والتعديل والتصدير محفوظة في كل مساحة.</p><Toaster position="bottom-left" dir="rtl" theme="light"/></main></DeskDress.Provider>;
}
