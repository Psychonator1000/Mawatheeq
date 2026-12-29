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
import DeskBar from '../desk/bar';
import {glide} from '@/lib/glide';
import {useBack} from '@/lib/back';
import {barOf,DeskFrame,openRow,type DeskPages} from '../desk/frame';
import TopbarClock from '../topbar-clock';
import {useLook} from '@/lib/use-look';
import {DeskWaiting} from '../desk/waiting';
import {DeskDress} from '../desk/dress';
import {useKeptState} from '@/lib/kept-state';
import type {Tab as FilesTab} from './file-room';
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
 const look=useLook(),desk=look==='desk',[filesTab,setFilesTab]=useKeptState<FilesTab>('files-tab','inbox'),[remoteFiles,setRemoteFiles]=useState(false);
 const [pages,setPages]=useState<DeskPages|null>(null);
 const summary=selected&&<EditorDialog title="ملخص القضية" description="بيانات تعريف القضية المرتبطة بهذا العمل." busy={false} onClose={()=>setSelected(null)}><dl className="summary-grid"><dt>الكود</dt><dd>{selected.code||'—'}</dd><dt>الرقم الآلي</dt><dd>{selected.autoNumber||'—'}</dd><dt>الموكل</dt><dd>{clientName(selected)}</dd><dt>الخصم</dt><dd>{selected.opponent}</dd><dt>الحالة</dt><dd>{selected.archived?'مؤرشفة':'نشطة'}</dd></dl><button className="btn" onClick={()=>glide(()=>setSelected(null))}>إغلاق</button></EditorDialog>;
 const rooms=<>
 {workspace==='secretary'&&context&&!print&&<Secretary items={work} context={context} records={cases} onChanged={refresh} onOpenCase={setSelected}/>}
 {workspace==='secretary'&&print&&<ReadyToPrint ready={ready} printed={printed} refresh={refreshReady}/>}
 {workspace==='collections'&&<Collections key={version} cases={cases} access={access}/>}
 {workspace==='accounting'&&<Accounting key={version} cases={cases} access={access}/>}
 {workspace==='hr'&&<HR key={version} access={access}/>}
 {workspace==='archive'&&<ArchiveRoom key={version} cases={cases} access={access}/>}
 {workspace==='files'&&<FileRoom key={version} cases={cases} access={access} desk={desk?{tab:filesTab,setTab:setFilesTab,setRemote:setRemoteFiles}:undefined}/>}
 {workspace==='reception'&&<Reception key={version} access={access}/>}</>;
 // The look of the cases page: the workspace's pages on the red bar, the page itself white and as wide as the screen.
 const own:DeskPages|null=workspace==='files'?{here:filesTab,go:id=>setFilesTab(id as FilesTab),hide:remoteFiles?['setup']:[]}
  :workspace==='secretary'?{here:print?'print':'desk',go:id=>setPrint(id==='print'),counts:{print:{n:waiting,alert:true}}}:pages;
 useBack('page',desk?own?.here||null:null,id=>glide(()=>own?.go(id)));
 // The bar is there before the workspace has loaded: a page pressed meanwhile is marked at once and opens when it can, never lost.
 const [early,setEarly]=useState(''),reached=!!early&&!!pages&&barOf(workspace,pages).some(s=>s.home===early||s.items.some(i=>i.id===early));
 useEffect(()=>{if(!reached)return;pages?.go(early);setEarly('')},[reached,early,pages]);
 const goTo=(id:string)=>{setEarly(own?'':id);own?.go(id)};
 if(desk){const files=workspace==='files',state=(l:boolean,e:string)=>l&&!e?<DeskWaiting label="جارٍ تحميل السجلات…"/>:files?<section className="dk-cases dk-plain"><div className="dk-body case-window"><StatusMessage loading={l} error={e}/></div></section>:<div className="dk-wait"><StatusMessage loading={l} error={e}/></div>;
  return <DeskDress.Provider value><DeskFrame.Provider value={setPages}><div className="dk" dir="rtl">
   <DeskBar label={'أقسام '+meta.name} here={own?.here||early} go={goTo} sections={barOf(workspace,own)} account={<><AccountMenu/><TopbarClock short/></>} bell={<MailBell/>} tools={<><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/></>}/>
   <main className="main dk-page on-desk full"><div className={'workspace'+(files?'':' dk-work dk-body w-'+workspace)} onClick={files?undefined:openRow}><div className="fade-in">
    {!files&&!access.canEdit&&!loading&&!error&&<p className="notice dk-only">حسابك للقراءة فقط في هذه المساحة.</p>}
    {!files&&!loading&&!error&&workspace!=='hr'&&workspace!=='reception'&&access.caseScope!=='all'&&<p className="notice dk-only">تظهر هنا القضايا المحددة لحسابك فقط.</p>}
    {loading||error?state(loading,error):<Suspense fallback={state(true,'')}>{rooms}</Suspense>}</div></div></main>
   {summary}<Toaster position="bottom-left" dir="rtl" theme="light"/></div></DeskFrame.Provider></DeskDress.Provider>}
 return <main className={'department-shell theme-'+workspace+(DESKS.includes(workspace)?' on-desk':'')} dir="rtl"><header className="department-topbar"><div className="department-brand"><BrandLogo/><span>مواثيق <small>{meta.name}</small></span></div><div className="actions"><MailBell/><PaperSlot/><AssistantSlot/><PrepSlot/><TicketSlot/><ChatSlot/><AccountMenu/></div></header>
 <div className={'department-content'+(DESKS.includes(workspace)?' desk-page':'')}>{workspace==='secretary'&&<div className="department-tabs view-switch mail-switch" role="group" aria-label="صفحات المساحة"><button className={'btn '+(!print?'primary':'')} aria-pressed={!print} onClick={()=>setPrint(false)}>{meta.name}</button>
 <button className={'btn '+(print?'primary':'')} aria-pressed={print} onClick={()=>setPrint(true)}>جاهزة للطباعة{waiting>0&&<span className="nav-count alert" aria-label={waiting+' بانتظار الطباعة'}>{waiting}</span>}</button></div>}
 <StatusMessage loading={loading} error={error}/>{!loading&&!error&&<Suspense fallback={<StatusMessage loading error=""/>}>
 {!access.canEdit&&<p className="notice">حسابك للقراءة فقط في هذه المساحة.</p>}
 {rooms}
 </Suspense>}</div><footer className="department-footer">مواثيق · {meta.name}{workspace!=='hr'&&workspace!=='reception'&&' · '+(access.caseScope==='all'?'جميع القضايا':'القضايا المحددة لحسابك')}</footer>
 {summary}
 <Toaster position="bottom-left" dir="rtl" theme="light"/></main>;
}
