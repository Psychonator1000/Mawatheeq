// The workspaces an account is offered when it signs in, and the rule that picks them: the chooser shows them as pillars,
// and the employee's setup in «فريق المكتب» shows them as cards (owner, 23 November 2026: «make me see a
// visualization of workspace cards in employee setup»).
import {useState} from 'react';
import {Scale,CalendarDays,Files,Wallet,UsersRound,UserCog,FolderTree,DoorOpen} from 'lucide-react';
import {ArchiveDrawer} from './archive-drawer-icon';
import {canSee,effectiveView,isNewPage,VIEW_ITEMS} from '@/lib/view-map';
import {LEGAL_SECTIONS,SECTIONS,type Permissions,type Section,isAdmin,canManageStaff,powersOf} from '@/lib/permissions';
import {WORKSPACES,type WorkspaceId} from '@/lib/departments';

export type HubId=WorkspaceId|'team';
// The case workspace's pages: with every one hidden in the account's page settings, it is not offered (owner, 18 November 2026).
const LEGAL_PAGES=['overview','cases','study','consultations','stayed','noContract','verification','conflicts','daily','postingErrors','look','clients','summary','analytics','deadlines','work','mail','paper'];
const icons={legal:Scale,secretary:CalendarDays,collections:Files,accounting:Wallet,hr:UsersRound,archive:ArchiveDrawer,files:FolderTree,reception:DoorOpen,team:UserCog};
// Staff accounts and permissions are an admin page of their own, not part of any workspace.
export const TEAM={name:'فريق المكتب',description:'الموظفون وأعمالهم وصفحاتهم وقضاياهم وصلاحيات الإدارة'};

/** The workspaces offered to an account, in the chooser's order; `empty` are those found to have nothing for it. */
export function hubWorkspaces(access:Permissions,owner:boolean,empty:HubId[]=[]):HubId[] {
 return [...(Object.keys(WORKSPACES) as WorkspaceId[]).filter(id=>!empty.includes(id)).filter(id=>owner||(id==='legal'?access.sections.some(s=>LEGAL_SECTIONS.includes(s))&&LEGAL_PAGES.some(p=>canSee(effectiveView(access),'page:'+p))||isAdmin(powersOf(access)):access.sections.includes(id)&&effectiveView(access)['ws:'+id]!=='hide')),
  ...(owner||canManageStaff(powersOf(access))?['team' as const]:[])];
}

/**
 * A workspace given or taken by its card in the employee's setup (owner, 23 November 2026: «let me see the rest so I can
 * choose. if he is in a card then it is highlighted»). «القضايا» brings its everyday pages (or takes every case page
 * away); any other workspace is its own section. A workspace hidden in the page settings is shown again when given.
 */
const LEGAL_START:Section[]=['overview','cases','clients','deadlines','work'];
export function toggleWorkspace(access:Permissions,id:WorkspaceId,on:boolean):Permissions{
 // A workspace added after 13 November 2026 («الاستقبال») starts hidden for an account with a narrowed menu: given here, it is shown.
 const view={...(access.view||{})};delete view['ws:'+id];if(on&&isNewPage(VIEW_ITEMS.find(i=>i.id==='ws:'+id)))view['ws:'+id]='show';
 let sections=new Set(access.sections);
 if(id==='legal'){
  if(on){for(const s of LEGAL_START)sections.add(s);for(const p of LEGAL_START)delete view['page:'+p];}
  else sections=new Set([...sections].filter(s=>!LEGAL_SECTIONS.includes(s)));
 }else if(on)sections.add(id as Section);else sections.delete(id as Section);
 return {...access,sections:(Object.keys(SECTIONS) as Section[]).filter(s=>sections.has(s)),view};
}

/**
 * The cards of the employee's setup: with `onToggle`, every workspace, his own highlighted and each one given or taken
 * by a click; without it, a still picture. The page shown on signing in is `WorkspacePillars` below.
 */
export default function WorkspaceCards({ids,chosen,onToggle}:{ids:HubId[];chosen?:HubId[];onToggle?:(id:WorkspaceId,on:boolean)=>void}) {
 return <div className={'workspace-options preview'+(onToggle?' pick':'')}>{ids.map(id=>{const Icon=icons[id],w=id==='team'?TEAM:WORKSPACES[id],on=!!chosen?.includes(id);
  const inner=<><span className="workspace-option-top"><Icon size={22}/>{onToggle&&<span className="workspace-pick-mark" aria-hidden>{on?'✓':'+'}</span>}</span><h2>{w.name}</h2><p>{w.description}</p></>;
  // «فريق المكتب» comes with the staff power in «صلاحيات الإدارة», not from a card.
  if(onToggle)return <button key={id} type="button" className={'workspace-option theme-'+id+(on?' chosen':'')} aria-pressed={on} disabled={id==='team'} title={id==='team'?'يُمنح من «صلاحيات الإدارة»':on?'اضغط لإزالتها':'اضغط لإضافتها'} aria-label={(on?'إزالة ':'إضافة ')+w.name} onClick={()=>id!=='team'&&onToggle(id,!on)}>{inner}</button>;
  return <div key={id} className={'workspace-option theme-'+id} role="listitem" aria-label={w.name}>{inner}</div>})}</div>;
}

const COUNT=['١','٢','٣','٤','٥','٦','٧','٨','٩'];
/**
 * The page shown on signing in (owner, 25 December 2026: «pillars is good»): full-height columns side by side, the one
 * under the mouse or the keyboard open and filled with the theme's colour. `last` is the workspace just left, open at first.
 */
export function WorkspacePillars({ids,last,onChoose}:{ids:HubId[];last?:HubId|null;onChoose:(id:HubId)=>void}) {
 const [pointed,setPointed]=useState<HubId|null>(last||null),open=pointed&&ids.includes(pointed)?pointed:ids[0];
 return <div className="workspace-pillars">{ids.map((id,i)=>{const Icon=icons[id],w=id==='team'?TEAM:WORKSPACES[id];
  return <button key={id} type="button" className={'workspace-option'+(id===open?' open':'')} aria-label={'فتح '+w.name} onPointerEnter={()=>setPointed(id)} onFocus={()=>setPointed(id)} onClick={()=>onChoose(id)}>
   <span className="pillar-count" aria-hidden>{COUNT[i]}</span><Icon aria-hidden size={28} strokeWidth={1.6}/><h2>{w.name}</h2><p>{w.description}</p></button>})}</div>;
}
