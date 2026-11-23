// The workspace cards an account is offered when it signs in, and the rule that picks them: the chooser shows them, and
// the employee's setup in «فريق المكتب» shows the same cards as a preview (owner, 23 November 2026: «make me see a
// visualization of workspace cards in employee setup»).
import {ArrowUpLeft,Scale,CalendarDays,Files,Wallet,UsersRound,Archive,UserCog,FolderTree} from 'lucide-react';
import {canSee,effectiveView} from '@/lib/view-map';
import {LEGAL_SECTIONS,type Permissions,isAdmin,canManageStaff,powersOf} from '@/lib/permissions';
import {WORKSPACES,type WorkspaceId} from '@/lib/departments';

export type HubId=WorkspaceId|'team';
// The case workspace's pages: with every one hidden in the account's page settings, it is not offered (owner, 18 November 2026).
const LEGAL_PAGES=['overview','cases','study','consultations','stayed','noContract','verification','conflicts','daily','postingErrors','clients','summary','analytics','deadlines','work','mail','paper'];
const icons={legal:Scale,secretary:CalendarDays,collections:Files,accounting:Wallet,hr:UsersRound,archive:Archive,files:FolderTree,team:UserCog};
// Staff accounts and permissions are an admin page of their own, not part of any workspace.
export const TEAM={name:'فريق المكتب',description:'الموظفون وأعمالهم وصفحاتهم وقضاياهم وصلاحيات الإدارة'};

/** The workspaces offered to an account, in the chooser's order; `empty` are those found to have nothing for it. */
export function hubWorkspaces(access:Permissions,owner:boolean,empty:HubId[]=[]):HubId[] {
 return [...(Object.keys(WORKSPACES) as WorkspaceId[]).filter(id=>!empty.includes(id)).filter(id=>owner||(id==='legal'?access.sections.some(s=>LEGAL_SECTIONS.includes(s))&&LEGAL_PAGES.some(p=>canSee(effectiveView(access),'page:'+p))||isAdmin(powersOf(access)):access.sections.includes(id)&&effectiveView(access)['ws:'+id]!=='hide')),
  ...(owner||canManageStaff(powersOf(access))?['team' as const]:[])];
}

/** The cards; without `onChoose` they are a still picture of what the account will see. */
export default function WorkspaceCards({ids,onChoose}:{ids:HubId[];onChoose?:(id:HubId)=>void}) {
 return <div className={'workspace-options'+(onChoose?'':' preview')}>{ids.map(id=>{const Icon=icons[id],w=id==='team'?TEAM:WORKSPACES[id];
  const inner=<><span className="workspace-option-top"><Icon size={onChoose?30:22}/></span><h2>{w.name}</h2><p>{w.description}</p>{onChoose&&<span className="workspace-enter">دخول مساحة العمل <ArrowUpLeft size={19}/></span>}</>;
  return onChoose?<button key={id} data-tilt className={'workspace-option theme-'+id} onClick={()=>onChoose(id)} aria-label={'فتح '+w.name}>{inner}</button>
   :<div key={id} className={'workspace-option theme-'+id} role="listitem" aria-label={w.name}>{inner}</div>})}</div>;
}
