import {Suspense,lazy,useEffect,useState} from 'react';
import AccountMenu from '../account-menu';
import {AssistantSlot,ChatSlot,PaperSlot,PrepSlot,TicketSlot} from '../chat-slot';
import MailBell from '../mail/mail-bell';
import {departmentCases,WORKSPACES,type Department,type CaseSummary} from '@/lib/departments';
import {WORKSPACE_LABELS,type Permissions} from '@/lib/permissions';
import {track} from '@/lib/activity-log';
import {officeRequest} from '@/lib/local-auth';
import {officePages} from '@/lib/office-api';
import type {OfficeContext,WorkItem} from '@/lib/office';
import {Toaster} from '../ui/sonner';
import {peekSnapshot,readSnapshot,writeSnapshot} from '@/lib/boot-cache';
import {EditorDialog,StatusMessage} from './shared';
import {clientName} from '@/lib/clients';
// Departments load on demand.
const Secretary=lazy(()=>import('../secretair'));
const Collections=lazy(()=>import('./collections'));
const Accounting=lazy(()=>import('./accounting'));
const HR=lazy(()=>import('./hr'));
const ArchiveRoom=lazy(()=>import('./archive'));
const FileRoom=lazy(()=>import('./file-room'));
const Reception=lazy(()=>import('./reception'));
const ReadyToPrint=lazy(()=>import('./ready-to-print'));
import {useReadyPapers} from './ready-to-print';
import BrandLogo from '../brand-logo';
import {Building2,CalendarDays,FolderSearch,FolderTree,Inbox,Scale} from 'lucide-react';
import DeskBar,{type BarSection} from '../desk/bar';
import TopbarClock from '../topbar-clock';
import {useLook} from '@/lib/use-look';
import {DeskDress} from '../desk/dress';
import {useKeptState} from '@/lib/kept-state';
import type {Tab as FilesTab} from './file-room';
// «الملفات» in the look of the cases page: its sections on the red bar (owner, 26 December 2026).
const FILE_SECTIONS:BarSection[]=([['inbox','الوارد',Inbox],['daily','المسح اليومي',CalendarDays],['cases','ملفات القضايا',Scale],['orders','أوامر الأداء',Building2],['explore','استكشاف',FolderSearch],['setup','المجلدات',FolderTree]] as const).map(([id,label,icon])=>({key:id,label,icon,home:id,items:[{id,label,icon}]}));
// Sections laid out to fit one screen, their lists scrolling inside their panels.
const DESKS:Department[]=['secretary','collections','hr','archive','accounting','files','reception'];
export default function DepartmentWorkspace({workspace,access}:{workspace:Department;access:Permissions}) {
 // What this workspace showed earlier in the visit draws at once; the secretary desk also needs its office and work lists.
 const kept=()=>{const c=peekSnapshot<CaseSummary[]>('dept-cases:'+workspace);if(!c)return null;if(workspace!=='secretary')return {c,ctx:null,w:[] as WorkItem[]};
  const ctx=peekSnapshot<OfficeContext>('dept-context:secretary'),w=peekSnapshot<WorkItem[]>('dept-work:secretary');return ctx&&w?{c,ctx,w}:null};
 const [cases,setCases]=useState<CaseSummary[]>(()=>kept()?.c||[]),[context,setContext]=useState<OfficeContext|null>(()=>kept()?.ctx||null),[work,setWork]=useState<WorkItem[]>(()=>kept()?.w||[]);
 // «سجل النشاط»: the workspace opened.
 useEffect(()=>{track({kind:'section',section:(WORKSPACE_LABELS as Record<string,string>)[workspace]||workspace})},[workspace]);
 const [version,setVersion]=useState(0),[loading,setLoading]=useState(()=>!kept()),[error,setError]=useState(''),[selected,setSelected]=useState<CaseSummary|null>(null);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the loader resets its state before fetching
 useEffect(()=>{let active=true;setLoading(!kept()&&workspace!=='hr');setError('');
  // The last copy shows at once while the server's copy loads (for the secretary desk with its office and work lists).
  let fresh=false;
  // The HR and reception desks list no cases.
  const noCases=workspace==='hr'||workspace==='reception';
  if(!noCases)void Promise.all([readSnapshot<CaseSummary[]>('dept-cases:'+workspace),workspace==='secretary'?readSnapshot<OfficeContext>('dept-context:secretary'):null,workspace==='secretary'?readSnapshot<WorkItem[]>('dept-work:secretary'):[]])
   .then(([c,ctx,w])=>{if(active&&c&&!fresh&&(workspace!=='secretary'||(ctx&&w))){setCases(c);if(workspace==='secretary'){setContext(ctx);setWork(w||[])}setLoading(false)}});
  Promise.all([noCases?[]:departmentCases(workspace),workspace==='secretary'?officeRequest<OfficeContext>('context'):null,workspace==='secretary'?officePages<WorkItem>('work_page'):[]]).then(([c,ctx,w])=>{fresh=true;if(active){setCases(c);setContext(ctx);setWork(w);if(!noCases)void writeSnapshot('dept-cases:'+workspace,c);if(workspace==='secretary'){void writeSnapshot('dept-context:secretary',ctx);void writeSnapshot('dept-work:secretary',w)}}}).catch(e=>{if(active&&!kept()){setCases([]);setWork([]);setError(e.message)}else if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps -- `kept` reads the copies of this workspace, which is listed
 },[workspace,version]);
 // The office computer's Chrome answers other branches while Mawatheeq is open in it, whichever page is shown (lib/file-bridge-browser.ts).
 useEffect(()=>{if(access.sections.includes('files')&&'showDirectoryPicker' in window)void import('@/lib/file-bridge-browser').then(m=>m.startBrowserBridge()).catch(()=>{})},[access.sections]);
 const refresh=()=>setVersion(v=>v+1),meta=WORKSPACES[workspace];
 const [print,setPrint]=useState(false);
 // The secretaries print every paper of «تحضير الملفات» from «جاهزة للطباعة» (owner, 10 December 2026); the batch
 // print of collection files stays in «التحصيل».
 const {ready,printed,refresh:refreshReady}=useReadyPapers(workspace==='secretary'),waiting=ready?.length||0;
 const look=useLook(),[filesTab,setFilesTab]=useKeptState<FilesTab>('files-tab','inbox'),[remoteFiles,setRemoteFiles]=useState(false);
 if(workspace==='files'&&look==='desk')return <DeskDress.Provider value><div className="dk" dir="rtl"><DeskBar label="أقسام الملفات" here={filesTab} go={id=>setFilesTab(id as FilesTab)} sections={remoteFiles?FILE_SECTIONS.filter(s=>s.key!=='setup'):FILE_SECTIONS} account={<><AccountMenu/><TopbarClock short/></>} tools={<><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/></>}/>
  <main className="main dk-page on-desk full"><div className="workspace"><div className="fade-in">{loading||error?<section className="dk-cases dk-plain"><div className="dk-body case-window"><StatusMessage loading={loading} error={error}/></div></section>
   :<Suspense fallback={<section className="dk-cases dk-plain"><div className="dk-body case-window"><StatusMessage loading error=""/></div></section>}><FileRoom key={version} cases={cases} access={access} desk={{tab:filesTab,setTab:setFilesTab,setRemote:setRemoteFiles}}/></Suspense>}</div></div></main><Toaster position="bottom-left" dir="rtl" theme="light"/></div></DeskDress.Provider>;
 return <main className={'department-shell theme-'+workspace+(DESKS.includes(workspace)?' on-desk':'')} dir="rtl"><header className="department-topbar"><div className="department-brand"><BrandLogo/><span>مواثيق <small>{meta.name}</small></span></div><div className="actions"><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/><AccountMenu/></div></header>
 <div className={'department-content'+(DESKS.includes(workspace)?' desk-page':'')}>{workspace==='secretary'&&<div className="department-tabs view-switch mail-switch" role="group" aria-label="صفحات المساحة"><button className={'btn '+(!print?'primary':'')} aria-pressed={!print} onClick={()=>setPrint(false)}>{meta.name}</button>
 <button className={'btn '+(print?'primary':'')} aria-pressed={print} onClick={()=>setPrint(true)}>جاهزة للطباعة{waiting>0&&<span className="nav-count alert" aria-label={waiting+' بانتظار الطباعة'}>{waiting}</span>}</button></div>}
 <StatusMessage loading={loading} error={error}/>{!loading&&!error&&<Suspense fallback={<StatusMessage loading error=""/>}>
 {!access.canEdit&&<p className="notice">حسابك للقراءة فقط في هذه المساحة.</p>}
 {workspace==='secretary'&&context&&!print&&<Secretary items={work} context={context} records={cases} onChanged={refresh} onOpenCase={setSelected}/>}
 {workspace==='secretary'&&print&&<ReadyToPrint ready={ready} printed={printed} refresh={refreshReady}/>}
 {workspace==='collections'&&<Collections key={version} cases={cases} access={access}/>}
 {workspace==='accounting'&&<Accounting key={version} cases={cases} access={access}/>}
 {workspace==='hr'&&<HR key={version} access={access}/>}
 {workspace==='archive'&&<ArchiveRoom key={version} cases={cases} access={access}/>}
 {workspace==='files'&&<FileRoom key={version} cases={cases} access={access}/>}
 {workspace==='reception'&&<Reception key={version} access={access}/>}
 </Suspense>}</div><footer className="department-footer">مواثيق · {meta.name}{workspace!=='hr'&&workspace!=='reception'&&' · '+(access.caseScope==='all'?'جميع القضايا':'القضايا المحددة لحسابك')}</footer>
 {selected&&<EditorDialog title="ملخص القضية" description="بيانات تعريف القضية المرتبطة بهذا العمل." busy={false} onClose={()=>setSelected(null)}><dl className="summary-grid"><dt>الكود</dt><dd>{selected.code||'—'}</dd><dt>الرقم الآلي</dt><dd>{selected.autoNumber||'—'}</dd><dt>الموكل</dt><dd>{clientName(selected)}</dd><dt>الخصم</dt><dd>{selected.opponent}</dd><dt>الحالة</dt><dd>{selected.archived?'مؤرشفة':'نشطة'}</dd></dl><button className="btn" onClick={()=>setSelected(null)}>إغلاق</button></EditorDialog>}
 <Toaster position="bottom-left" dir="rtl" theme="light"/></main>;
}
