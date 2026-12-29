'use client';
import {glide} from '@/lib/glide';
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useKeptState} from '@/lib/kept-state';
import {ChevronDown,Download,FolderInput,FolderOpen,FolderPlus,FolderTree,Inbox,CalendarDays,Scale,Building2,LoaderCircle,RefreshCw,ExternalLink,ShieldCheck,FileText,ArrowLeftRight,MonitorCog,Save,Globe,PencilLine,Wand2,Check,X,FolderDown,Printer,FolderSearch,ChevronLeft,ArrowDownWideNarrow,ArrowUp,MoreHorizontal} from 'lucide-react';
import {toast} from 'sonner';
import {createPortal} from 'react-dom';
import type {CaseSummary} from '@/lib/departments';
import {canOpen,canReadCases,type Permissions} from '@/lib/permissions';
import {departmentPages,type CollectionRecord} from '@/lib/departments';
import {missingDocumentFields} from '@/lib/collection-documents';
import {makePapers,markPrinted,setDelivery,PAPER_LABELS,type PaperKind} from './papers';
import WordPreview,{PAPER,type WordItem} from './word-preview';
import {useFolderPapers} from './folder-papers';
import {clientName,tidyName} from '@/lib/clients';
import {normalizeSearch} from '@/lib/case-browse';
import {formatDate,todayISO,caseCode,wafiCode,caseFolderCode,WAFI_LETTER,type CaseRecord} from '@/lib/domain';
import {PLACE,joinLines,placeOf,wafiGroups,wafiNumber,type WafiGroup} from '@/lib/case-folders';
import {DECISIONS,isSession,sessionProcedure} from '@/lib/sessions';
import {lastSitting} from '@/lib/case-desk';
import {fullCase} from '@/lib/shared-backend';
import {cachedUser} from '@/lib/boot-cache';
import {assetUrl} from '@/lib/asset-url';
import {canDownload,requireDownload,runBatch,helperAdvice,HELPER_SETUP,HELPER_FILES,HELPER_INSTALL_FILES,ROOTS,ROOT_KEYS,WAFI_DIR,allowed,autoDaily,dayParts,browserStore,canPick,dailyCounts,endsWithCode,fileToCase,fileToOrders,filesIn,folderSummaries,foldersIn,helperStatus,helperStore,loadPlaced,loadRoots,notePlaced,openFile,pickRoot,placesOf,readFile,remoteStore,remoteKept,REMOTE_SWITCH,dailyToCase,safeName,KEPT_DIR,keepScan,keptCopy,REMOTE_FRESH,loadKept,VIEW_FILE,saveFile,suggestName,typedName,saveRoots,setHelperBridge,setHelperRoots,
 type Bridge,type Entry,type FileItem,type Viewing,type Folder,type HelperStatus,type Placed,type RootKey,type Roots,type Store} from '@/lib/file-room';
import {filesRequest} from '@/lib/local-auth';
import {backendAddress} from '@/lib/supabase-client';
import {allowBrowserBridge,keptBridge,onBridgeState,startBrowserBridge,stopBrowserBridge,type KeptBridge} from '@/lib/file-bridge-browser';
import type {BridgeState} from '@/lib/file-bridge';
import {DayBars,PulseStrip,PulseTile} from '../pulse';
import {FilterBox} from '../filter-select';
import PdfFrame from './pdf-frame';
import {heldWords,type HeldSitting} from '@/lib/report-waiting';
import {FilesDesk,FilesFrame,FileRows,FileView,FolderPane,ListRow,useFilesDesk} from '../desk/files';
import Pop from '../desk/pop';
import {usePhone} from '@/lib/use-look';
import {requestOpen} from '@/lib/open-record';
import {DateField,Empty,api,saveBlob} from '../shared';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '../ui/dialog';
import PlaceTag from '../place-tag';
import {zipFileName} from '@/lib/zip-names';
import {SCAN_KINDS,isSessionNote,officeName,splitOfficeName} from '@/lib/scan-names';
import {hintKey,scanReading,useScanReading} from '@/lib/scan-reading';
import {useOrderReading} from '@/lib/order-reading';
import {addOrders,joinReading,leaveReading,shareStore,sharedFiles,useSharedReading,type SharedFile} from '@/lib/order-share';

export type Tab='inbox'|'daily'|'cases'|'orders'|'explore'|'setup';
/** How this browser reaches the folders: through «برنامج الملفات» (any browser), the browser's own folder access (Chrome or Edge), or not yet. */
type Way={kind:'helper';status:HelperStatus}|{kind:'browser';roots:Roots;ok:Record<string,boolean>}|{kind:'remote';bridge:Bridge;bridges:Bridge[];offline?:boolean}|{kind:'none';bridges:Bridge[]};
const size=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
const when=(t:number)=>{const d=new Date(t),iso=d.toISOString().slice(0,10),today=todayISO();return (iso===today?'اليوم':formatDate(iso))+' '+d.toTimeString().slice(0,5)};
// «عدد ملفات» with the right number form.
const ordersAr=(n:number)=>n===1?'أمر واحد':n===2?'أمران':n%100>=3&&n%100<=10?`${n} أوامر`:`${n} أمراً`;
const computersAr=(n:number)=>n===1?'جهاز واحد':n===2?'جهازان':n%100>=3&&n%100<=10?`${n} أجهزة`:`${n} جهازاً`;
const filesAr=(n:number)=>n===0?'لا ملفات':n===1?'ملف واحد':n===2?'ملفان':n%100>=3&&n%100<=10?`${n} ملفات`:`${n} ملفاً`;
const placedFilesAr=(n:number)=>n===1?'رُتب ملف واحد':n===2?'رُتب ملفان':n%100>=3&&n%100<=10?`رُتبت ${n} ملفات`:`رُتب ${n} ملفاً`;

/**
 * «الملفات»: the office's file room on its network share (lib/file-room.ts). Scans arrive in «الوارد», a copy of each
 * is placed by day into «المسح اليومي» by itself, and each document is copied into its case's folder as «الاسم الكود»
 * or into a company's payment orders. The originals always stay in «الوارد». Every list says what it holds.
 */
/** The sections, in the order they are used; «المجلدات» is the office computer's own and not shown from another branch. */
const FILE_TABS:[Tab,string,typeof Inbox][]=[['inbox','الوارد',Inbox],['daily','المسح اليومي',CalendarDays],['cases','ملفات القضايا',Scale],['orders','أوامر الأداء',Building2],['explore','استكشاف',FolderSearch],['setup','المجلدات',FolderTree]];
/** `desk`: in the new look the sections stand on the red bar (department-shell.tsx), which holds the one shown. */
export default function FileRoom({cases,access,desk}:{cases:CaseSummary[];access:Permissions;desk?:{tab:Tab;setTab:(t:Tab)=>void;/** Whether the folders are reached from another branch. */setRemote:(on:boolean)=>void}}){
 const own=useKeptState<Tab>('files-tab','inbox'),[tab,setTab]=desk?[desk.tab,desk.setTab]:own;
 const [way,setWay]=useState<Way|null>(null),[tick,setTick]=useState(0),[fresh,setFresh]=useState(false),[held,setHeld]=useState(false);
 const reload=useCallback(()=>setTick(t=>t+1),[]);
 // A newer listing from the office computer than the one shown is taken in by itself, with a small notice (owner, 24
 // November 2026: «can this be an automatic process with only a notification … instead of it taking the whole page»);
 // never under the person's hands: while a scan is being named or looked at, it waits until that is closed.
 useEffect(()=>{const on=()=>setFresh(true);addEventListener(REMOTE_FRESH,on);return()=>removeEventListener(REMOTE_FRESH,on)},[]);
 useEffect(()=>{if(!fresh||held)return;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the newer listing taken in once nothing is open
  setFresh(false);reload();toast('تحدّثت القوائم من جهاز المكتب.',{id:'files-fresh',duration:3000})},[fresh,held,reload]);
 // Another office computer answering in place of this one (owner, 17 November 2026: the Kuwait PC set up again on the
 // new address kept its old, silent twin): the page moves to it by itself.
 useEffect(()=>{const on=()=>reload();addEventListener(REMOTE_SWITCH,on);return()=>removeEventListener(REMOTE_SWITCH,on)},[reload]);
 useEffect(()=>{let live=true;void (async()=>{
  // The helper first (any browser); then the browser's own folder access; else how to start the helper.
  const roots=canPick()?await loadRoots().catch(()=>({} as Roots)):null,given=!!(window as unknown as {__mawatheeqFileRoots?:unknown}).__mawatheeqFileRoots;
  const status=given?null:await helperStatus();
  if(!live)return;
  if(status){setWay({kind:'helper',status});if(!ROOT_KEYS.some(k=>status.roots[k].ok))setTab('setup');return}
  const browserReady=async(r:Roots)=>{const ok:Record<string,boolean>={};for(const k of ROOT_KEYS)if(r[k])ok[k]=await allowed(r[k]!).catch(()=>false);if(live){setWay({kind:'browser',roots:r,ok});if(!ROOT_KEYS.some(k=>r[k]))setTab('setup');void startBrowserBridge(r).catch(()=>{})}};
  if(roots&&ROOT_KEYS.some(k=>roots[k])){await browserReady(roots);return}
  // Not at the office: an office computer that answers other branches (owner, 15 November 2026: «from egypt»).
  const remote=await filesRequest<{bridges:Bridge[]}>('bridges').catch(()=>null);if(!live)return;
  const on=remote?.bridges.find(b=>b.online);
  if(on){setWay({kind:'remote',bridge:on,bridges:remote!.bridges});if(tab==='setup')setTab('inbox');return}
  if(roots){await browserReady(roots);return}
  // The office computer away: its folders as last seen from here, if they were (files open again once it is back).
  for(const b of remote?.bridges||[])if((await Promise.all(ROOT_KEYS.map(k=>loadKept(remoteKept(b.id,k))))).some(Boolean)){if(live){setWay({kind:'remote',bridge:b,bridges:remote!.bridges,offline:true});if(tab==='setup')setTab('inbox')}return}
  setWay({kind:'none',bridges:remote?.bridges||[]});
 })();return()=>{live=false}
 // eslint-disable-next-line react-hooks/exhaustive-deps -- the tab is only corrected, never a reason to look again
 },[tick]);
// Steady for as long as the way in is the same: the tabs read their folders again only when it changes (a new
 // function at each drawing made the inbox ask the office computer three and four times over).
 // Showing an office computer that is away: every half minute, whether one is back; the page then opens it.
 const awayFrom=way?.kind==='remote'&&way.offline?way.bridge.id:'';
 useEffect(()=>{if(!awayFrom)return;const t=setInterval(()=>{filesRequest<{bridges:Bridge[]}>('bridges').then(r=>{if(r.bridges.some(b=>b.online))reload()}).catch(()=>{})},30000);return()=>clearInterval(t)},[awayFrom,reload]);
 const ready=useCallback((k:RootKey)=>!way||way.kind==='none'?false:way.kind==='helper'?!!way.status.roots[k]?.ok:way.kind==='remote'?!!way.bridge.roots[k]?.ok:!!way.roots[k]&&!!way.ok[k],[way]);
 const store=useMemo<Store|null>(()=>way?.kind==='helper'?helperStore(way.status):way?.kind==='browser'?browserStore(way.roots):way?.kind==='remote'?remoteStore(way.bridge,(a,d)=>filesRequest(a,d),undefined,{offline:way.offline}):null,[way]);
 const tellRemote=desk?.setRemote,far=way?.kind==='remote';
 useEffect(()=>{tellRemote?.(far)},[tellRemote,far]);
 const plain=(title:string,content:ReactNode)=><section className="dk-cases dk-plain" aria-label={title}><div className="dk-body case-window"><h1>{title}</h1>{content}</div></section>;
 if(!way){const wait=<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ تجهيز الملفات…</p>;return desk?plain('الملفات',wait):wait}
 if(way.kind==='none'||!store){const none=<>{way.kind==='none'&&<div className="notice" role="status"><Globe size={16} aria-hidden/><span>{way.bridges.length>0?<>{way.bridges.map(b=>`«${b.name}»`).join('، ')} {way.bridges.length===1?'غير متصل':'غير متصلة'} الآن{way.bridges[0].lastSeen?` (آخر اتصال ${when(Date.parse(way.bridges[0].lastSeen))})`:''}. لفتح ملفاته من هنا يجب أن يكون الجهاز يعمل ومواثيق مفتوحاً عليه.</>
   :<>لا يوجد جهاز مكتب يتيح ملفاته للفروع بعد. على جهاز المكتب (في Chrome): افتح «الملفات» ثم «المجلدات» واضغط «السماح بالوصول من الفروع». بعدها اضغط «إعادة الفحص» هنا.</>}</span></div>}
  <details className="file-helper-more"><summary>تشغيل الملفات على هذا الجهاز نفسه</summary><HelperGuide/></details></>,again=<button type="button" className="btn" onClick={reload}><RefreshCw size={15}/> إعادة الفحص</button>;
  return desk?plain('الملفات',<>{none}<div className="actions">{again}</div></>):<section className="panel file-room"><div className="work-desk-head"><h2>الملفات</h2><div className="actions">{again}</div></div>{none}</section>}
 const remote=way.kind==='remote';
 const missing=ROOT_KEYS.filter(k=>!ready(k)),blocked=way.kind==='browser'?ROOT_KEYS.filter(k=>way.roots[k]&&!way.ok[k]):[];
 async function allowAll(){if(way?.kind!=='browser')return;const ok={...way.ok};for(const k of blocked)ok[k]=await allowed(way.roots[k]!,true);setWay({...way,ok});void startBrowserBridge(way.roots).catch(()=>{})}
 const tabs=FILE_TABS.filter(([id])=>!remote||id!=='setup');
 const rootNeed=(k:RootKey)=>remote?<Empty title={'لم يُحدد مجلد «'+ROOTS[k].label+'» على جهاز المكتب'} text="يُحدد من صفحة الملفات على جهاز المكتب نفسه."/>:<NeedRoot k={k} onSetup={()=>setTab('setup')}/>;
 const reads=!access.canEdit&&<p className="notice">حسابك للقراءة فقط في هذه المساحة.</p>;
 const need=(k:RootKey)=>desk?plain(ROOTS[k].label,<>{reads}{allow}{rootNeed(k)}</>):rootNeed(k);
 // A case's own page opens from its files for whoever reads the cases.
 const openable=canReadCases(access)&&access.sections.includes('cases');
 const allow=blocked.length>0&&<div className="notice file-room-allow" role="status"><ShieldCheck size={16}/><span>يحتاج المتصفح إذنك لفتح مجلدات الشبكة في هذه الجلسة.</span><button type="button" className="btn primary" onClick={()=>void allowAll()}>السماح بالوصول</button></div>;
 const lacks=missing.length>0&&!blocked.length&&tab!=='setup'&&!remote&&<div className="notice" role="status"><FolderPlus size={16}/><span>لم يُحدد بعد: {missing.map(k=>ROOTS[k].label).join('، ')}.</span><button type="button" className="btn" onClick={()=>glide(()=>setTab('setup'))}>تحديد المجلدات</button></div>;
 const shared=ready('orders')&&access.canEdit&&canOpen(access,'collections')&&!(remote&&way.offline)&&<SharedReadingNotice store={store}/>;
 const shown=<>
   {tab==='setup'&&(way.kind==='helper'?<HelperSetup status={way.status} onSaved={status=>setWay({kind:'helper',status})}/>:way.kind==='browser'?<BrowserSetup roots={way.roots} ok={way.ok} onSaved={reload}/>:null)}
   {tab==='inbox'&&(ready('inbox')?<InboxTab store={store} ready={ready} cases={cases} canOpenCase={openable} canEdit={access.canEdit&&!remote} canMove={access.canEdit&&!(remote&&way.offline)} onHold={setHeld}/>:need('inbox'))}
   {tab==='daily'&&(ready('daily')?<DailyTab store={store} cases={cases} canEdit={access.canEdit&&!(way.kind==='remote'&&way.offline)} canRecord={access.canEdit&&canReadCases(access)} ready={ready} onHold={setHeld}/>:need('daily'))}
   {tab==='cases'&&(ready('cases')?<CasesTab store={store} cases={cases} canOpenCase={openable} canEdit={access.canEdit&&!(way.kind==='remote'&&way.offline)}/>:need('cases'))}
   {tab==='explore'&&<ExplorerTab store={store} ready={ready}/>}
   {tab==='orders'&&(ready('orders')?<OrdersTab store={store} onHold={setHeld} canPrint={access.canExport&&canOpen(access,'collections')} canRename={access.canEdit&&!!store.rename&&!(way.kind==='remote'&&way.offline)}/>:need('orders'))}
  </>;
 if(desk){const name=way.kind==='remote'?way.bridge.name:way.kind==='helper'?'برنامج الملفات':'المتصفح',seen=way.kind==='remote'&&way.bridge.lastSeen?` (آخر اتصال ${when(Date.parse(way.bridge.lastSeen))})`:'';
  // How the folders are reached, at the list's foot; what it means, and the program itself, open from it.
  const state=<Pop stay className={'dk-reach'+(way.kind==='remote'&&way.offline?' off':'')} side="start" button={<><i aria-hidden/>{way.kind==='remote'?(way.offline?'غير متصل: '+name:'متصل بـ '+name):'على هذا الجهاز عبر '+name}</>}>
   <p>{way.kind==='remote'?(way.offline?`«${name}» غير متصل الآن${seen}. تُعرض قوائم مجلداته كما رآها هذا الجهاز آخر مرة؛ فتح الملفات وتنزيلها يعودان حين يتصل.`:`تتصفح ملفات «${name}» من فرع آخر: عرض وتنزيل وتسمية الملفات في المسح اليومي وملفات القضايا، والنسخ إلى القضايا وأوامر الأداء من جهاز المكتب نفسه. تظهر القوائم فوراً كما رآها هذا الجهاز آخر مرة، وتُحدَّث من جهاز المكتب في الخلفية.`)
     :way.kind==='helper'?'يعمل في أي متصفح عبر برنامج الملفات على هذا الجهاز.':'عبر وصول المتصفح إلى المجلدات (Chrome أو Edge).'}</p>
   <span className="dk-reach-acts">{way.kind==='remote'&&<a className="dk-btn" href={assetUrl('/'+HELPER_SETUP)} download="Mawatheeq-Files-Setup.cmd" title={helperAdvice(way.bridge)} onClick={()=>toast('نُزّل برنامج الملفات',{description:helperAdvice(way.bridge),duration:12000})}><Download size={14} aria-hidden/>تنزيل برنامج الملفات</a>}<button type="button" className="dk-btn" onClick={reload}><RefreshCw size={14} aria-hidden/>إعادة الفحص</button></span></Pop>;
  const notes=<>{reads}{allow}{lacks}{shared}</>;
  return <FilesDesk.Provider value={{state,notes}}>{tab==='setup'&&!remote?plain('المجلدات',<>{reads}{allow}{shown}</>):shown}<FileViewer/></FilesDesk.Provider>}
 return <section className="panel work-desk file-room">
  <div className="work-desk-head"><h2>الملفات</h2>
   <div className="work-chips" role="group" aria-label="أقسام الملفات">{tabs.map(([id,l,Icon])=><button key={id} type="button" className={'work-chip'+(tab===id?' on':'')} aria-pressed={tab===id} onClick={()=>glide(()=>setTab(id))}><Icon size={14}/> {l}</button>)}</div>
   <div className="actions">{way.kind==='remote'&&<a className="btn" href={assetUrl('/'+HELPER_SETUP)} download="Mawatheeq-Files-Setup.cmd" title={helperAdvice(way.bridge)} onClick={()=>toast('نُزّل برنامج الملفات',{description:helperAdvice(way.bridge),duration:12000})}><Download size={14} aria-hidden/> تنزيل برنامج الملفات</a>}{way.kind==='remote'?<span className="tag blue" title="ملفات جهاز المكتب عبر الخادم"><Globe size={13} aria-hidden/> {way.offline?'غير متصل':'عن بُعد'}: {way.bridge.name}</span>:<span className="tag" title={way.kind==='helper'?'يعمل في أي متصفح عبر برنامج الملفات على هذا الجهاز':'عبر وصول المتصفح إلى المجلدات (Chrome أو Edge)'}>{way.kind==='helper'?'عبر برنامج الملفات':'عبر المتصفح'}</span>}</div></div>
  {allow}
  {remote&&(way.offline?<div className="notice soft" role="status"><Globe size={16} aria-hidden/><span>«{way.bridge.name}» غير متصل الآن{way.bridge.lastSeen?` (آخر اتصال ${when(Date.parse(way.bridge.lastSeen))})`:''}. تُعرض قوائم مجلداته كما رآها هذا الجهاز آخر مرة؛ فتح الملفات وتنزيلها يعودان حين يتصل. اضغط «تحديث» بعد تشغيله.</span></div>
   :<div className="notice" role="status"><Globe size={16} aria-hidden/><span>تتصفح ملفات «{way.bridge.name}» من فرع آخر: عرض وتنزيل وتسمية الملفات في المسح اليومي وملفات القضايا، والنسخ إلى القضايا وأوامر الأداء من جهاز المكتب نفسه. تظهر القوائم فوراً كما رآها هذا الجهاز آخر مرة، وتُحدَّث من جهاز المكتب في الخلفية.</span></div>)}
  {lacks}
  {shared}
  <div className="work-desk-body">{shown}</div><FileViewer/></section>;
}

function NeedRoot({k,onSetup}:{k:RootKey;onSetup:()=>void}){return <div className="file-room-need"><Empty title={'لم يُحدد مجلد «'+ROOTS[k].label+'»'} text={ROOTS[k].hint}/><button type="button" className="btn primary" onClick={onSetup}><FolderPlus size={15}/> تحديد المجلدات</button></div>}

/** How to start «برنامج الملفات» on the office computer, so the page works in any browser. */
function HelperGuide({compact=false}:{compact?:boolean}){
 return <div className="file-helper-guide">
  {!compact&&<p className="notice"><MonitorCog size={16} aria-hidden/> <span>لتعمل هذه الصفحة في أي متصفح (مثل Zen أو Firefox)، شغّل «برنامج الملفات» على جهاز المكتب الذي يرى مجلدات الشبكة. لا يحذف البرنامج أي ملف، ولا يرسل شيئاً خارج الجهاز إلا إن سمحت بالوصول من الفروع.</span></p>}
  <h3 className="file-helper-title">تثبيت برنامج الملفات (ملف واحد)</h3>
  <ol className="file-helper-steps">
   <li>على جهاز المكتب الذي يرى مجلدات الشبكة، ومن حساب Windows الذي يفتحها: <a className="btn primary" href={assetUrl('/'+HELPER_SETUP)} download="Mawatheeq-Files-Setup.cmd"><Download size={14}/> تنزيل برنامج الملفات</a></li>
   <li>افتح الملف المنزَّل بنقرة مزدوجة. إن ظهرت رسالة Windows الزرقاء فاضغط «More info» ثم «Run anyway». ينزّل ما يحتاجه وحده (نحو 40 ميغابايت)، ولا يطلب كلمة مرور ولا صلاحية مسؤول.</li>
   <li>تفتح نافذة البرنامج: اكتب مسار كل مجلد، ثم اضغط هنا «إنشاء رمز ربط» والصق الرمز في النافذة واضغط «ربط»: <LinkCode/></li>
  </ol>
  <p className="subtitle">يبدأ البرنامج وحده كلما دخل هذا الحساب إلى Windows، وتُفتح نافذته من اختصار «مواثيق - الملفات» على سطح المكتب وفي قائمة ابدأ؛ ومنها يُحدَّث ويُعاد تشغيله. لا يحذف أي ملف. لإصلاحه أو تحديثه شغّل الملف نفسه مرة أخرى.</p>
  <details className="file-helper-manual"><summary>الطريقة اليدوية (للأجهزة التي ثُبّت عليها البرنامج من قبل)</summary>
  <ol className="file-helper-steps">
   <li>ثبّت <b>Node.js</b> مرة واحدة على الجهاز (الإصدار LTS، مجاني) من <bdi>nodejs.org</bdi>.</li>
   <li>نزّل الملفين وضعهما معاً في مجلد على الجهاز، مثل <bdi dir="ltr">C:\Mawatheeq\Files</bdi>: {HELPER_FILES.map(f=><a key={f} className="btn" href={assetUrl("/"+f)} download aria-label={"تنزيل "+f.split("/").pop()}><Download size={14}/> <bdi>{f.split('/').pop()}</bdi></a>)}</li>
   <li>شغّل <bdi>start-mawatheeq-files.bat</bdi> بنقرة مزدوجة، واترك نافذته مفتوحة.</li>
   <li>عُد إلى هذه الصفحة واضغط «إعادة الفحص»، ثم اكتب في «المجلدات» مسار كل مجلد من مجلدات الشبكة.</li>
  </ol>
  <h3 className="file-helper-title">تشغيل دائم دون متصفح (يُنصح به لجهاز المكتب الذي يبقى يعمل)</h3>
  <p className="subtitle">يبدأ البرنامج وحده في الخلفية، دون نافذة، كلما دخل هذا الحساب إلى Windows، ويعود من تلقاء نفسه إن توقف؛ فيصل زملاء الفروع إلى الملفات دون أن يبقى Mawatheeq مفتوحاً في متصفح على هذا الجهاز. مجاني، ولا يحتاج إلا أن يبقى الجهاز يعمل.</p>
  <ol className="file-helper-steps">
   <li>ثبّت <b>Node.js</b> (الإصدار LTS) إن لم يكن مثبتاً، ثم نزّل هذه الملفات وضعها معاً في مجلد واحد: {HELPER_INSTALL_FILES.map(f=><a key={f} className="btn" href={assetUrl("/"+f)} download aria-label={"تنزيل "+f.split("/").pop()}><Download size={14}/> <bdi>{f.split('/').pop()}</bdi></a>)}</li>
   <li>اضغط «إنشاء رمز ربط» هنا وانسخ الرمز: <LinkCode/></li>
   <li>شغّل <bdi>install-mawatheeq-files.bat</bdi> بنقرة مزدوجة، من حساب Windows الذي يفتح مجلدات الشبكة. لا يطلب اسم مستخدم ولا كلمة مرور ولا صلاحية مسؤول. يثبّت البرنامج ثم يسأل في نافذته السوداء عن مسار كل مجلد بصيغة الشبكة (مثل <bdi dir="ltr">\\server\share</bdi>؛ ويحوّل حرف القرص المربوط إليها)، ثم الصق الرمز بزر الفأرة الأيمن. يكتب في النهاية <bdi dir="ltr">Link to the other branches: on</bdi> حين يتصل. لا يحتاج PowerShell.</li>
   <li>بعدها أوقف الوصول من الفروع المفعّل من Chrome على هذا الجهاز إن كان مفعّلاً؛ يكفي البرنامج وحده.</li>
  </ol>
  <p className="subtitle">لتغيير المجلدات لاحقاً: <bdi>configure-mawatheeq-files.bat</bdi>. لإلغائه: <bdi>uninstall-mawatheeq-files.bat</bdi>.</p>  </details>
</div>;
}

/**
 * A connection code for «برنامج الملفات» installed on the office PC (owner, 23 November 2026: Chrome would not let the
 * page reach the program on the same PC): made here, pasted into configure-mawatheeq-files.bat on that PC, which hands
 * it to the program; no browser is needed there. Shown once; for whoever may manage the office computers.
 */
function LinkCode(){
 const [name,setName]=useState('جهاز مكتب الكويت'),[code,setCode]=useState(''),[busy,setBusy]=useState(false);
 async function make(){setBusy(true);try{const made=await filesRequest<{id:string;key:string}>('create_bridge',{name:name.trim()});setCode(made.id+'.'+made.key)}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 if(code)return <span className="link-code"><input readOnly dir="ltr" aria-label="رمز الربط" value={code} onFocus={e=>e.currentTarget.select()}/>
  <button type="button" className="btn" onClick={()=>{void navigator.clipboard?.writeText(code).then(()=>toast.success('نُسخ الرمز.'),()=>toast.error('انسخه يدوياً.'))}}>نسخ</button>
  <small className="muted">الرمز سري ويُستعمل مرة واحدة على جهاز المكتب؛ لا ترسله في المحادثات.</small></span>;
 return <span className="link-code"><input aria-label="اسم جهاز المكتب كما يراه الزملاء" value={name} onChange={e=>setName(e.target.value)}/>
  <button type="button" className="btn primary" disabled={busy||!name.trim()} onClick={()=>void make()}>{busy?<LoaderCircle className="spin" size={14}/>:null} إنشاء رمز ربط</button></span>;
}

/** «المجلدات» through the helper: the full path of each folder on that computer. */
function HelperSetup({status,onSaved}:{status:HelperStatus;onSaved:(s:HelperStatus)=>void}){
 const [paths,setPaths]=useState<Record<RootKey,string>>(()=>Object.fromEntries(ROOT_KEYS.map(k=>[k,status.roots[k]?.path||'']))as Record<RootKey,string>),[busy,setBusy]=useState(false);
 async function save(){setBusy(true);try{const s=await setHelperRoots(paths);toast.success('حُفظت المجلدات في برنامج الملفات.');onSaved(s)}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 return <div className="file-room-setup"><p className="subtitle">برنامج الملفات {status.version} يعمل على هذا الجهاز. اكتب المسار الكامل لكل مجلد كما يظهر في مستكشف الملفات، مثل <bdi dir="ltr">Z:\Scans</bdi> أو <bdi dir="ltr">\\SERVER\Share\Scans</bdi>. لا يُحذف أي ملف: الترتيب نسخ فقط، وتبقى الأصول في الوارد.</p>
  <ul className="story-list file-roots" aria-label="المجلدات">{ROOT_KEYS.map(k=><li key={k}><div className={'story-row e-'+(!status.roots[k]?.path?'amber':status.roots[k].ok?'green':'red')}>
   <span className="story-name"><FolderOpen size={15} aria-hidden/><b>{ROOTS[k].label}</b></span>
   <label className="file-root-path"><span className="sr-only">{'مسار '+ROOTS[k].label}</span><input dir="ltr" aria-label={'مسار '+ROOTS[k].label} value={paths[k]} onChange={e=>setPaths(p=>({...p,[k]:e.target.value}))} placeholder={ROOTS[k].hint}/></label>
   <span className="line-story">{!status.roots[k]?.path?'لم يُحدد':status.roots[k].ok?'متاح':'لا يصل الجهاز إلى هذا المسار الآن'}</span></div></li>)}</ul>
  <div className="actions"><button type="button" className="btn primary" disabled={busy} onClick={()=>void save()}>{busy?<LoaderCircle className="spin" size={14}/>:<Save size={15}/>} حفظ المجلدات</button></div>
  <BranchAccess status={status} onSaved={onSaved}/></div>;
}

/**
 * «الوصول من الفروع» on the office computer: lets this computer's «برنامج الملفات» answer colleagues in another branch
 * (owner, 15 November 2026), with a key of its own made here and handed straight to the program (never shown or typed).
 */
function BranchAccess({status,onSaved}:{status:HelperStatus;onSaved:(s:HelperStatus)=>void}){
 const [name,setName]=useState('جهاز مكتب الكويت'),[busy,setBusy]=useState(false),b=status.bridge;
 // Just allowed: the program's state is looked at again until it has connected (or failed).
 const waiting=!!b?.on&&b.state==='starting';
 useEffect(()=>{if(!waiting)return;let n=0;const t=setInterval(()=>{if(++n>15){clearInterval(t);return}helperStatus().then(s=>{if(s&&s.bridge?.state!=='starting'){clearInterval(t);onSaved(s)}}).catch(()=>{})},2000);return()=>clearInterval(t)},[waiting,onSaved]);
 if(!b)return <p className="notice"><Globe size={16} aria-hidden/> <span>لفتح هذه الملفات من فرع آخر، حدّث برنامج الملفات: نزّل الملفين من جديد من «العمل من أي متصفح» وضعهما مكان القديمين، ثم أعد تشغيله.</span></p>;
 async function allow(){setBusy(true);try{
  const made=await filesRequest<{id:string;key:string}>('create_bridge',{name:name.trim()}),{url,key}=await backendAddress();
  const s=await setHelperBridge({url,apikey:key,key:made.key,id:made.id});toast.success('سُمح بفتح ملفات هذا الجهاز من الفروع.');onSaved(s);
 }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function stop(){setBusy(true);try{
  if(b?.id)await filesRequest('revoke_bridge',{id:b.id});const s=await setHelperBridge(null);toast.success('أُوقف الوصول من الفروع.');onSaved(s);
 }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 const state=!b.on?'':b.state==='on'?'متصل: يمكن لزملاء الفروع فتح هذه المجلدات وتنزيل ملفاتها':b.state==='revoked'?'أُوقف مفتاح هذا الجهاز':b.state==='error'?'تعذر الاتصال بالخادم: '+b.error:'جارٍ الاتصال…';
 return <fieldset className="file-action file-branch-access"><legend><Globe size={14} aria-hidden/> الوصول من الفروع</legend>
  <p className="subtitle">يتيح لمن لديه صفحة «الملفات» في فرع آخر (مثل مصر) تصفح هذه المجلدات الأربعة وتنزيل ملفاتها، ما دام هذا الجهاز يعمل وبرنامج الملفات مفتوحاً. لا يُكتب أو يُحذف أي ملف عن بُعد، ويمر الملف عبر الخادم مؤقتاً ثم يُمسح.</p>
  {b.on?<div className={'story-row e-'+(b.state==='on'?'green':b.state==='starting'?'amber':'red')}><span className="story-name"><b>{b.name||name}</b></span><span className="line-story">{state}</span>
   <button type="button" className="btn" disabled={busy} onClick={()=>void stop()}>{busy?<LoaderCircle className="spin" size={14}/>:null} إيقاف الوصول</button></div>
  :<div className="file-branch-allow field"><span>اسم هذا الجهاز كما يراه الزملاء</span><div className="file-day-row"><input aria-label="اسم هذا الجهاز كما يراه الزملاء" value={name} onChange={e=>setName(e.target.value)} maxLength={80}/>
   <button type="button" className="btn primary" disabled={busy||!name.trim()} onClick={()=>void allow()}>{busy?<LoaderCircle className="spin" size={14}/>:<Globe size={15}/>} السماح بالوصول من الفروع</button></div></div>}
 </fieldset>;
}

/** «المجلدات» through the browser (Chrome or Edge): the four folders of the share given once on this computer. */
function BrowserSetup({roots,ok,onSaved}:{roots:Roots;ok:Record<string,boolean>;onSaved:()=>void}){
 const [busy,setBusy]=useState('');
 async function choose(k:RootKey){setBusy(k);try{const h=await pickRoot(k,roots[k]);await saveRoots({...roots,[k]:h});toast.success('حُدد مجلد «'+ROOTS[k].label+'».');onSaved()}catch(e){if((e as Error).name!=='AbortError')toast.error((e as Error).message)}finally{setBusy('')}}
 return <div className="file-room-setup"><p className="subtitle">حدد مجلدات الشبكة مرة واحدة على هذا الجهاز. لا يُحذف أي ملف: الترتيب نسخ فقط، وتبقى الأصول في الوارد. ولا يخرج ملف من الجهاز إلا ما يفتحه زميل في فرع آخر، إن سمحت بذلك أدناه.</p>
  <ul className="story-list file-roots" aria-label="المجلدات">{ROOT_KEYS.map(k=><li key={k}><div className={'story-row e-'+(!roots[k]?'amber':ok[k]?'green':'red')}>
   <span className="story-name"><FolderOpen size={15} aria-hidden/><b>{ROOTS[k].label}</b></span>
   <span className="line-story">{roots[k]?<>المجلد: <bdi>{roots[k]!.name}</bdi>{ok[k]?' · متاح':' · يحتاج الإذن'}</>:ROOTS[k].hint}</span>
   <button type="button" className={'btn'+(roots[k]?'':' primary')} disabled={!!busy} onClick={()=>void choose(k)}>{busy===k?<LoaderCircle className="spin" size={14}/>:<FolderInput size={14}/>} {roots[k]?'تغيير':'تحديد'}</button></div></li>)}</ul>
  <BrowserBranchAccess roots={roots}/>
  <details className="file-helper-more"><summary>العمل من أي متصفح (Zen أو Firefox)</summary><HelperGuide compact/></details></div>;
}

/**
 * «الوصول من الفروع» from Chrome on the office computer: one button, nothing to install (owner, 15 November 2026: «why
 * should I put so much work into one simple thing»). This browser answers colleagues elsewhere with the folders it
 * already has, while Mawatheeq is open in it.
 */
function BrowserBranchAccess({roots}:{roots:Roots}){
 const [kept,setKept]=useState<KeptBridge|null|undefined>(undefined),[state,setState]=useState<BridgeState|null>(null),[name,setName]=useState('جهاز مكتب الكويت'),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;keptBridge().then(k=>{if(live)setKept(k)});const off=onBridgeState(setState);return()=>{live=false;off()}},[]);
 if(kept===undefined)return null;
 async function allow(){setBusy(true);try{
  const made=await filesRequest<{id:string;key:string}>('create_bridge',{name:name.trim()}),k={id:made.id,key:made.key,name:name.trim()};
  if(!await allowBrowserBridge(k,roots))toast.message('سُمح بالوصول، لكن المتصفح يحتاج إذنك لفتح المجلدات أولاً: اضغط «السماح بالوصول».');else toast.success('سُمح بفتح ملفات هذا الجهاز من الفروع.');
  setKept(k);
 }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function stop(){setBusy(true);try{if(kept)await filesRequest('revoke_bridge',{id:kept.id}).catch(()=>{});await stopBrowserBridge();setKept(null);toast.success('أُوقف الوصول من الفروع.')}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 const text=!state?'جارٍ الاتصال…':state.state==='on'?'متصل: يمكن لزملاء الفروع فتح هذه المجلدات وتنزيل ملفاتها':state.state==='revoked'?'أُوقف مفتاح هذا الجهاز':state.state==='error'?'تعذر الاتصال بالخادم: '+state.error:'جارٍ الاتصال…';
 return <fieldset className="file-action file-branch-access"><legend><Globe size={14} aria-hidden/> الوصول من الفروع</legend>
  <p className="subtitle">يتيح لمن لديه صفحة «الملفات» في فرع آخر (مثل مصر) تصفح هذه المجلدات وتنزيل ملفاتها، دون تثبيت أي برنامج. يعمل ما دام مواثيق مفتوحاً في هذا المتصفح على هذا الجهاز. لا يُكتب أو يُحذف أي ملف عن بُعد، ويمر الملف عبر الخادم مؤقتاً ثم يُمسح.</p>
  {kept?<div className={'story-row e-'+(state?.state==='on'?'green':!state||state.state==='starting'?'amber':'red')}><span className="story-name"><b>{kept.name}</b></span><span className="line-story">{text}</span>
   <button type="button" className="btn" disabled={busy} onClick={()=>void stop()}>{busy?<LoaderCircle className="spin" size={14}/>:null} إيقاف الوصول</button></div>
  :<div className="file-branch-allow field"><span>اسم هذا الجهاز كما يراه الزملاء</span><div className="file-day-row"><input aria-label="اسم هذا الجهاز كما يراه الزملاء" value={name} onChange={e=>setName(e.target.value)} maxLength={80}/>
   <button type="button" className="btn primary" disabled={busy||!name.trim()} onClick={()=>void allow()}>{busy?<LoaderCircle className="spin" size={14}/>:<Globe size={15}/>} السماح بالوصول من الفروع</button></div></div>}
 </fieldset>;
}

/** The page's own viewer for a document opened from any list: shown inside Mawatheeq, printed or downloaded from there. */
function FileViewer(){
 const [v,setV]=useState<Viewing|null>(null),[url,setUrl]=useState('');
 useEffect(()=>{const on=(e:Event)=>setV((e as CustomEvent<Viewing|null>).detail);addEventListener(VIEW_FILE,on);return()=>removeEventListener(VIEW_FILE,on)},[]);
 useEffect(()=>{if(!v?.blob){
  // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing arrived yet: nothing to show
  setUrl('');return}const u=URL.createObjectURL(v.blob);setUrl(u);
  // Released a while after: the PDF viewer may still be reading it.
  return()=>{setTimeout(()=>URL.revokeObjectURL(u),30000)}},[v?.blob]);
 if(!v)return null;
 const save=()=>{const a=document.createElement('a');a.href=url;a.download=v.name;document.body.append(a);a.click();a.remove()};
 return <Dialog open onOpenChange={o=>{if(!o)setV(null)}}><DialogContent dir="rtl" className="office-dialog file-viewer-dialog">
  <DialogHeader><DialogTitle><FileText size={17} aria-hidden/> <bdi>{v.name}</bdi></DialogTitle><DialogDescription>{canDownload()?'للطباعة استخدم زر الطباعة في أعلى المستند، أو نزّله لفتحه في برنامجه.':'للعرض فقط: تنزيل ملفات المكتب غير متاح لحسابك.'}</DialogDescription></DialogHeader>
  {!url?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ فتح الملف…</p>:/\.pdf$/i.test(v.name)?<PdfFrame title={'عرض '+v.name} src={url}/>:<img className="file-preview" onContextMenu={canDownload()?undefined:e=>e.preventDefault()} alt={'عرض '+v.name} src={url}/>}
  <div className="actions">{canDownload()&&<button type="button" className="btn primary" disabled={!url} onClick={save}><Download size={15}/> تنزيل</button>}<button type="button" className="btn" onClick={()=>setV(null)}>إغلاق</button></div>
 </DialogContent></Dialog>;
}
type Show='pending'|'case'|'orders'|'all';
/** «الوارد»: what the scanner put on the share; each scan copied by day by itself, then into a case or a company's payment orders. */
// `canMove`: the scans moved into their days from here, from another branch too (owner, 26 November 2026: «can't I do it from egypt?»).
function InboxTab({store,ready,cases,canOpenCase,canEdit,canMove,onHold}:{store:Store;canOpenCase:boolean;ready:(k:RootKey)=>boolean;cases:CaseSummary[];canEdit:boolean;canMove:boolean;onHold:(on:boolean)=>void}){
 const [files,setFiles]=useState<FileItem[]|null>(null),[placed,setPlaced]=useState<Placed>({}),[open,setOpen]=useState<FileItem|null>(null),[busy,setBusy]=useState(false),[show,setShow]=useState<Show>('pending');
 useEffect(()=>{onHold(!!open);return()=>onHold(false)},[open,onHold]);
 const [title,setTitle]=useState(''),[code,setCode]=useState(''),[company,setCompany]=useState(''),[preview,setPreview]=useState(''),[previewError,setPreviewError]=useState('');
 const [companies,setCompanies]=useState<string[]>([]),[now]=useState(()=>Date.now());
 const [moving,setMoving]=useState<{done:number;total:number}|null>(null);
 useEffect(()=>{let live=true;void (async()=>{
  try{
   const [f,p]=await Promise.all([filesIn(store,'inbox'),loadPlaced(store)]);if(!live)return;setFiles(f);setPlaced(p);
   // Owner: «auto place». A copy of every new scan goes into its day; the scan itself stays here.
   if(canEdit&&ready('daily')){const r=await autoDaily(store,f,p);if(!live)return;setPlaced(r.placed);if(r.copied)toast.success(placedFilesAr(r.copied)+' تلقائياً في المسح اليومي.')}
  }catch(e){if(live){setFiles(f=>f||[]);toast.error((e as Error).message)}}
 })();
  if(ready('orders'))foldersIn(store,'orders').then(fs=>{if(live)setCompanies(fs.sort((a,b)=>a.localeCompare(b,'ar')))}).catch(()=>{});
  return()=>{live=false}},[store,ready,canEdit]);
 useEffect(()=>{if(!open){
  // eslint-disable-next-line react-hooks/set-state-in-effect -- no file chosen: no preview
  setPreview('');setPreviewError('');return}let url='',live=true;setPreviewError('');readFile(store,open).then(f=>{if(!live)return;url=URL.createObjectURL(f);setPreview(url)}).catch(e=>{if(live){setPreview('');setPreviewError((e as Error).message)}});return()=>{live=false;
  // Released a while after the preview closes: the PDF viewer may still be loading it.
  if(url){const u=url;setTimeout(()=>URL.revokeObjectURL(u),30000)}}},[store,open]);
 // Each case by its Al Jasim code, and by its Wafi code («و658») beside it.
 const caseOptions=useMemo(()=>cases.filter(c=>!c.archived).flatMap(c=>{const hint=`${tidyName(clientName(c))} ضد ${tidyName(c.opponent||'—')}`,w=wafiCode(c);
  return [...(caseCode(c)?[{value:caseCode(c),label:caseCode(c),hint}]:[]),...(w?[{value:w,label:w,hint:`وافي${caseCode(c)?' · ملف '+caseCode(c):''} · ${hint}`}]:[])]}),[cases]);
 const theCase=cases.find(c=>caseCode(c)===code)||cases.find(c=>!!code&&wafiCode(c)===code);
 const desk=useFilesDesk();
 if(!files)return <Reading title="الوارد">جارٍ قراءة الوارد…</Reading>;
 const where=(f:FileItem)=>placesOf(placed,f),filed=(f:FileItem,w:'cases'|'orders')=>where(f).some(p=>p.where===w);
 const pending=files.filter(f=>!filed(f,'cases')&&!filed(f,'orders')),inCase=files.filter(f=>filed(f,'cases')),inOrders=files.filter(f=>filed(f,'orders'));
 const list=(show==='pending'?pending:show==='case'?inCase:show==='orders'?inOrders:files).slice(0,300);
 const days=Array.from({length:7},(_,i)=>{const d=new Date(now-(6-i)*86400000).toISOString().slice(0,10);return {label:i===6?'اليوم':formatDate(d).slice(0,5),value:files.filter(f=>new Date(f.modified).toISOString().slice(0,10)===d).length,tone:(i===6?'amber':'brand') as 'amber'|'brand'}});
 const story=(f:FileItem)=>{const ps=where(f);return [ps.some(p=>p.where==='daily')?'في المسح اليومي':'',...ps.filter(p=>p.where!=='daily').map(p=>(p.where==='cases'?'في القضية ':'في أوامر أداء ')+p.path.split('/')[0])].filter(Boolean).join(' · ')||'لم يُرتب بعد'};
 async function file(label:string,w:'cases'|'orders',fn:(f:FileItem)=>Promise<{name:string}>,dir:string[]){if(!open)return;setBusy(true);
  try{const r=await fn(open);setPlaced(await notePlaced(store,[{item:open,where:w,dir,name:r.name}]));toast.success(label);setTitle('');setOpen(null)}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 const pick=(v:Show)=>()=>setShow(show===v?'all':v);
 // Every scan of the inbox moved (cut) into the day folder of its own date, the folder made when missing (owner, 25
 // November 2026: «add a button that MOVES (cuts) the files with these dates of the day to their appropriate daily scan …
 // there could be two files with two different creation days … each will go to their correct folder»).
 async function moveAll(){
  // Scans only (owner, 26 November 2026: «nooooo only pdfs.... they will kill me»): Word and Excel files of the inbox are
  // the staff's own work and stay where they are.
  const scans=(files||[]).filter(f=>/\.pdf$/i.test(f.name));
  if(!store.move||!scans.length)return;
  setMoving({done:0,total:scans.length});let moved=0;const failed:string[]=[],left:FileItem[]=files!.filter(f=>!scans.includes(f)),days=new Set<string>();
  // From afar, a hundred to the office computer in one question (owner, 14 December 2026).
  const ops=scans.map(f=>({kind:'move' as const,item:f,day:dayParts(f.modified)[0]}));
  const got=await runBatch(store,ops,(done,total)=>setMoving({done,total}));
  got.forEach((r,i)=>{const {item:f,day}=ops[i];if(r.ok){moved++;days.add(day)}else{failed.push(`${f.name}: ${r.error}`);left.push(f)}});
  setMoving(null);setFiles(left);if(open&&!left.includes(open))setOpen(null);
  if(moved)toast.success(`نُقل ${moved===1?'ملف واحد':moved===2?'ملفان':moved%100>=3&&moved%100<=10?moved+' ملفات':moved+' ملفاً'} إلى المسح اليومي في ${days.size===1?'يوم واحد':days.size===2?'يومين':days.size+' أيام'}.`);
  if(failed.length)toast.error('تعذر نقل '+failed.length+': '+failed.slice(0,3).join(' · '),{duration:9000});
 }
 const summary=<PulseStrip label="ملخص الوارد">
   <PulseTile icon={<Inbox size={16} aria-hidden/>} title="في الوارد" value={files.length} sub="تبقى الأصول هنا" on={show==='all'} onClick={()=>setShow('all')} parts={[{label:'لم يُحفظ في مكانه بعد',value:pending.length,tone:'amber',on:show==='pending',onClick:pick('pending')},{label:'في ملف قضية',value:inCase.length,tone:'green',on:show==='case',onClick:pick('case')},{label:'في أوامر الأداء',value:inOrders.length,tone:'blue',on:show==='orders',onClick:pick('orders')}]}/>
   <DayBars title="الوارد يوماً بيوم" sub="آخر سبعة أيام" days={days}/>
  </PulseStrip>;
 const forms=canEdit&&<div className="file-actions">
     {ready('cases')&&<fieldset className="file-action"><legend><Scale size={14} aria-hidden/> إلى ملف قضية</legend>
      <label className="field"><span>اسم المستند</span><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="مثل: صحيفة الدعوى، حكم أول درجة"/></label>
      <div className="field"><span>كود القضية</span><FilterBox label="كود القضية" value={code} onChange={setCode} options={caseOptions} placeholder="اكتب الكود أو جزءاً منه"/></div>
      {theCase&&<p className="subtitle">{tidyName(clientName(theCase))} ضد {tidyName(theCase.opponent||'—')}</p>}
      {title.trim()&&code&&<p className="subtitle">ستُحفظ نسخة باسم: <bdi>{`${title.trim()} ${code}`}</bdi></p>}
      <button type="button" className="btn primary" disabled={busy||!title.trim()||!code} onClick={()=>{const folder=theCase?caseFolderCode(theCase):code;void file(`حُفظ في ملف القضية ${folder}.`,'cases',f=>fileToCase(store,f,code,title.trim(),folder),[safeName(folder)])}}><ArrowLeftRight size={15}/> حفظ في ملف القضية</button></fieldset>}
     {ready('orders')&&<fieldset className="file-action"><legend><Building2 size={14} aria-hidden/> إلى أوامر الأداء</legend>
      <label className="field"><span>الشركة</span><input list="file-room-companies" value={company} onChange={e=>setCompany(e.target.value)} placeholder="اختر الشركة أو اكتب اسماً جديداً"/><datalist id="file-room-companies">{companies.map(c=><option key={c} value={c}/>)}</datalist></label>
      <button type="button" className="btn" disabled={busy||!company.trim()} onClick={()=>void file(`حُفظ في أوامر أداء ${company}.`,'orders',f=>fileToOrders(store,f,company.trim()),[company.trim()])}><Building2 size={15}/> حفظ في أوامر الأداء</button></fieldset>}
    </div>;
 if(desk){const pdfs=files.filter(f=>/\.pdf$/i.test(f.name)).length,segs:[Show,string,number][]=[['pending','لم يُحفظ',pending.length],['case','في قضية',inCase.length],['orders','أوامر الأداء',inOrders.length],['all','الكل',files.length]];
  return <FilesFrame title="الوارد" count={files.length} open={!!open} onRest={()=>setOpen(null)} rest={summary} hint="اختر ملفاً من القائمة لمعاينته وحفظه في مكانه."
   segments={segs.map(([key,label,count])=>({key,label,count,on:show===key,onPick:()=>setShow(key)}))}
   list={!list.length?<p className="dk-none">{files.length?'لا ملفات بهذا التصنيف.':'الوارد فارغ. تظهر هنا الملفات فور حفظها في مجلد الوارد.'}</p>:<ul aria-label="ملفات الوارد">{list.map(f=>{const done=filed(f,'cases')||filed(f,'orders');return <ListRow key={f.name} on={open?.name===f.name} title={<bdi>{f.name}</bdi>} sub={story(f)} side={when(f.modified).replace(/ .*/,'')} small={size(f.size)} late={!done&&now-f.modified>7*86400000} onOpen={()=>setOpen(f)}/>})}</ul>}
   foot={canMove&&pdfs>0&&<button type="button" className="dk-list-act" disabled={!store.moves||!!moving} title={store.moves?'ينقل كل ملف PDF إلى مجلد يوم مسحه في المسح اليومي (يُنشأ المجلد إن لم يوجد)، ويُخرجه من الوارد. ملفات Word وExcel تبقى في الوارد.':'حدّث برنامج الملفات على جهاز المكتب إلى الإصدار 1.6 لنقل الملفات'} onClick={()=>void moveAll()}>{moving?<LoaderCircle className="spin" size={15}/>:<FolderInput size={15} aria-hidden/>}{moving?`جارٍ النقل ${moving.done} من ${moving.total}`:`نقل ملفات PDF إلى المسح اليومي (${pdfs})`}</button>}>
   {open&&<FolderPane onBack={()=>setOpen(null)} line={<span>{when(open.modified)} · {size(open.size)}</span>} title={<bdi>{open.name}</bdi>} sub={story(open)}
    acts={theCase&&canOpenCase&&canEdit?<button type="button" className="dk-btn" onClick={()=>requestOpen({type:'case',id:theCase.id})}><Scale size={16} aria-hidden/>فتح القضية</button>:null} view={<FileView store={store} file={open}/>}>{canEdit?forms:null}</FolderPane>}
  </FilesFrame>}
 return <>
  {canMove&&files.some(f=>/\.pdf$/i.test(f.name))&&<div className="batch-bar file-move-bar">
   <button type="button" className="btn" disabled={!store.moves||!!moving} title={store.moves?'ينقل كل ملف إلى مجلد يوم مسحه في المسح اليومي (يُنشأ المجلد إن لم يوجد)، ويُخرجه من الوارد':'حدّث برنامج الملفات على جهاز المكتب إلى الإصدار 1.6 لنقل الملفات'} onClick={()=>void moveAll()}>
    {moving?<LoaderCircle className="spin" size={15}/>:<FolderInput size={15}/>} {moving?`جارٍ النقل ${moving.done} من ${moving.total}`:`نقل ملفات PDF إلى المسح اليومي (${files.filter(f=>/\.pdf$/i.test(f.name)).length})`}</button>
   <small className="muted">{store.moves?'ملفات PDF فقط، كل ملف إلى مجلد يوم مسحه؛ ملفات Word وExcel تبقى في الوارد.':'يحتاج برنامج الملفات 1.6 على جهاز المكتب.'}</small></div>}
  {summary}
  {!files.length?<Empty title="الوارد فارغ" text="تظهر هنا الملفات فور حفظها في مجلد الوارد."/>:<div className="file-inbox">
   <div className="file-inbox-list">
    {!list.length?<Empty title="لا ملفات بهذا التصنيف" text="اضغط «في الوارد» لعرض كل الملفات."/>:<ul className="story-list file-lines" aria-label="ملفات الوارد"><li className="story-head" aria-hidden><span>الملف</span><span>مُسح</span><span>الحجم</span><span>باختصار</span></li>
     {list.map(f=>{const done=filed(f,'cases')||filed(f,'orders');return <li key={f.name}><button type="button" className={'story-row e-'+(done?'green':now-f.modified>7*86400000?'red':'amber')+(open?.name===f.name?' on':'')} aria-pressed={open?.name===f.name} onClick={()=>setOpen(f)}>
      <span className="story-name"><FileText size={14} aria-hidden/><b><bdi>{f.name}</bdi></b></span><span className="story-num">{when(f.modified)}</span><span className="muted">{size(f.size)}</span><span className="line-story">{story(f)}</span></button></li>})}</ul>}
    {(show==='pending'?pending:show==='case'?inCase:show==='orders'?inOrders:files).length>300&&<p className="subtitle">تُعرض أحدث 300 ملف.</p>}</div>
   <aside className="file-inbox-side" aria-label="الملف المختار">{!open?<p className="day-empty">اختر ملفاً من القائمة لمعاينته وحفظه في مكانه.</p>:<>
    <div className="file-preview-head"><b><bdi>{open.name}</bdi></b>{canDownload()&&<button type="button" className="icon-btn" aria-label="تنزيل" title="تنزيل" onClick={()=>{saveFile(store,open).catch(e=>toast.error('تعذر تنزيل الملف: '+(e as Error).message))}}><Download size={15}/></button>}<button type="button" className="icon-btn" aria-label="فتح في نافذة" title="فتح في نافذة" onClick={()=>{openFile(store,open).catch(e=>toast.error('تعذر فتح الملف: '+(e as Error).message))}}><ExternalLink size={15}/></button></div>
    {previewError?<p className="day-empty" role="alert">{previewError}</p>:preview&&/\.pdf$/i.test(open.name)?<PdfFrame title={'معاينة '+open.name} src={preview}/>:preview&&/\.(png|jpe?g)$/i.test(open.name)?<img className="file-preview" onContextMenu={canDownload()?undefined:e=>e.preventDefault()} alt={'معاينة '+open.name} src={preview}/>:<p className="day-empty">لا معاينة لهذا النوع؛ افتحه في نافذة.</p>}
    <p className="subtitle">{story(open)}</p>
    {forms}</>}</aside></div>}
 </>;
}

/**
 * The orders the office's computers read together (owner, 25 November 2026: «faster to work with … make sure any task is
 * background driven»): told on every tab of «الملفات» while any are left, with how many computers read them; this
 * computer helps when someone on it chooses to, and goes on helping on other pages and in a hidden tab.
 */
function SharedReadingNotice({store}:{store:Store}){
 const {joined,deliveries}=useSharedReading();
 // Kept after this page is left: the computer goes on helping with the folders it reached.
 useEffect(()=>{shareStore(store)},[store]);
 const open=deliveries.filter(d=>d.waiting+d.reading>0);if(!open.length)return null;
 const left=open.reduce((n,d)=>n+d.waiting+d.reading,0),computers=open.reduce((n,d)=>n+d.computers,0);
 return <div className="notice" role="status" aria-label="القراءة المشتركة"><FileText size={16} aria-hidden/><span>تُقرأ أوامر الأداء على أجهزة المكتب: بقي {ordersAr(left)} في {open.map(d=>`«${d.delivery}»`).join('، ')}{computers?`، يقرؤها الآن ${computersAr(computers)}`:''}.{joined?' هذا الجهاز يساعد في القراءة.':''}</span>
  {joined?<button type="button" className="btn" onClick={()=>void leaveReading()}>إيقاف مساعدة هذا الجهاز</button>:<button type="button" className="btn primary" onClick={joinReading}>المساعدة في القراءة من هذا الجهاز</button>}</div>;
}
/** «المسح اليومي»: each day's scans, day by day, and the files of a chosen day. */
/** Whether a scan still has the scanner's name (DOC001.pdf, scan-0004.pdf): no Arabic in it yet. */
const unnamed=(name:string)=>!/[؀-ۿ]/.test(name);
/** A name split into what the document is and its code («نوته جلسه 16 11 2026 1650.pdf»): the last word, when it is a code. */
function splitName(name:string,known:(code:string)=>boolean){
 // The office's own way first: «م حافظة منا 18-11-2026 كود 913».
 const office=splitOfficeName(name);if(office)return office;
 const stem=name.replace(/(\s*\(\d+\))?\.[a-z0-9]{2,5}$/i,'').trim(),m=stem.match(/^(.*\S)\s+(\S+)$/);
 if(m&&(known(m[2])||(/^\d{2,6}$/.test(m[2])&&!/\d{1,2} \d{1,2}$/.test(m[1]))))return {title:m[1],code:m[2]};
 return {title:unnamed(stem)?'':stem,code:''};
}
const kindOptions=SCAN_KINDS.map(k=>({value:k}));
/**
 * A field to type in or to choose from (owner, 16 November 2026: «you had a dropdown menu before, where did it go?»):
 * its ▼ always shows and opens the whole list, typing narrows it, the arrows and Enter choose; Enter with nothing chosen
 * leaves the list to the form (save and next). The same in Chrome and in Zen, unlike the browser's own suggestions.
 */
function SuggestBox({label,value,onChange,options,placeholder,disabled,inputRef,numeric=false}:{label:string;value:string;onChange:(v:string)=>void;options:{value:string;hint?:string}[];placeholder?:string;disabled?:boolean;inputRef?:React.RefObject<HTMLInputElement|null>;numeric?:boolean}){
 const [open,setOpen]=useState(false),[all,setAll]=useState(false),[active,setActive]=useState(-1),listId=useId(),own=useRef<HTMLInputElement|null>(null),closing=useRef<ReturnType<typeof setTimeout>>(undefined);
 const shown=useMemo(()=>{const q=normalizeSearch(value);if(all||!q)return options.slice(0,80);
  const hits=options.filter(o=>normalizeSearch(o.value+' '+(o.hint||'')).includes(q)),starts=(o:{value:string})=>normalizeSearch(o.value).startsWith(q)?0:1;
  return hits.sort((a,b)=>starts(a)-starts(b)||(numeric?(Number(a.value)||0)-(Number(b.value)||0):0)).slice(0,80)},[options,value,all,numeric]);
 const pick=(v:string)=>{onChange(v);setOpen(false);setAll(false);setActive(-1)};
 const ref=inputRef??own;
 return <span className="suggest-box">
  <input ref={ref} role="combobox" aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list" autoComplete="off" value={value} placeholder={placeholder} disabled={disabled}
   onChange={e=>{onChange(e.target.value);setAll(false);setOpen(true);setActive(-1)}} onClick={()=>setOpen(true)} onBlur={()=>{closing.current=setTimeout(()=>{setOpen(false);setAll(false)},120)}} onFocus={()=>clearTimeout(closing.current)}
   onKeyDown={e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open){setOpen(true);return}setActive(a=>{const n=shown.length;if(!n)return -1;return e.key==='ArrowDown'?(a+1)%n:(a<=0?n-1:a-1)});return}
    if(e.key==='Enter'&&open&&active>=0&&shown[active]){e.preventDefault();pick(shown[active].value);return}
    if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();setOpen(false);return}
    if(e.key==='Enter'||e.key==='Tab')setOpen(false)}}/>
  <button type="button" className="suggest-chevron" tabIndex={-1} aria-label="عرض القائمة" title="عرض القائمة" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>{setAll(true);setOpen(o=>!o);ref.current?.focus()}}><ChevronDown size={15}/></button>
  {open&&shown.length>0&&<ul id={listId} role="listbox" className="suggest-list">{shown.map((o,i)=><li key={o.value} role="option" aria-selected={i===active} className={i===active?'active':''} onMouseDown={e=>{e.preventDefault();pick(o.value)}} onMouseEnter={()=>setActive(i)}><b><bdi>{o.value}</bdi></b>{o.hint&&<small>{o.hint}</small>}</li>)}</ul>}
 </span>;
}
/**
 * «المسح اليومي»: a folder per day. The day's scans are named here one after another (owner, 16 November 2026: «add a
 * seperate bar where I can type the code in. if the code is already there then it's choosing from the dropdown menu, if
 * it's new then let them type the new code while stating that this code will be new … a simple message or indicator»):
 * what the document is in one field, its code in another with the known codes to choose from, a quiet note when the code
 * is new, and Enter saves and opens the next scan. «اقتراح الأسماء» reads each scan's first page on this computer and fills
 * in what it is and, through the case register, its code; nothing is renamed until the person saves it.
 */
// The day chosen, kept when the page takes in a newer listing (for this tab of the browser only).
const DAY_KEY='mawatheeq.files-day',chosenDay=()=>{try{return sessionStorage.getItem(DAY_KEY)||''}catch{return ''}},choose=(d:string)=>{try{sessionStorage.setItem(DAY_KEY,d)}catch{/* private mode: the latest day */}};
function DailyTab({store,cases,canEdit,canRecord=false,ready,onHold}:{store:Store;cases:CaseSummary[];canEdit:boolean;canRecord?:boolean;ready:(k:RootKey)=>boolean;onHold:(on:boolean)=>void}){
 // A session note's decision recorded in its case from here (owner, 16 November 2026: «after it read and knew which pdf
 // corresponds to which case … change the current status»): the handwriting is typed by the person reading it, never guessed.
 const [rec,setRec]=useState(false),[recDate,setRecDate]=useState(''),[recDecision,setRecDecision]=useState(''),[recNext,setRecNext]=useState(''),[recDetails,setRecDetails]=useState('');
 const [days,setDays]=useState<Map<string,{count:number;dir:string[]}>|null>(null),[day,setDay]=useState(''),[files,setFiles]=useState<FileItem[]>([]),[kept,setKept]=useState<FileItem[]>([]),[now]=useState(()=>Date.now()),[zipping,setZipping]=useState('');
 const [view,setView]=useState<FileItem|null>(null);
 const [naming,setNaming]=useState<FileItem|null>(null),[title,setTitle]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[last,setLast]=useState(''),[preview,setPreview]=useState('');
 const [folderCodes,setFolderCodes]=useState<string[]>([]),[copyChoice,setCopyChoice]=useState<boolean|null>(null);
 const [copying,setCopying]=useState<{done:number;total:number}|null>(null);
 // The reading of the scans goes on in the background, whichever tab or page is open (lib/scan-reading.ts).
 const {hints:allHints,reading:job}=useScanReading(),hintOf=(f:FileItem)=>allHints.get(hintKey(f));
 const namingRef=useRef<FileItem|null>(null),titleInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{onHold(!!naming);return()=>onHold(false)},[naming,onHold]);
 // The scans are never renamed here while the office names them by hand in Windows with its current system's codes:
 // a copy under Mawatheeq's name goes into the day's «مواثيق» folder (lib/file-room.ts, KEPT_DIR).
 const canRename=canEdit&&store.keeps,olderHelper=canEdit&&store.kind==='remote'&&!store.keeps;
 useEffect(()=>{let live=true;dailyCounts(store).then(d=>{if(live){setDays(d);const was=chosenDay(),last=was&&d.has(was)?was:[...d.keys()].sort().at(-1);if(last)setDay(last)}}).catch(e=>{if(live)setDays(new Map());toast.error((e as Error).message)});return()=>{live=false}},[store]);
 useEffect(()=>{const dir=day&&days?.get(day)?.dir;if(!dir){
  // eslint-disable-next-line react-hooks/set-state-in-effect -- no day chosen: nothing to list
  setFiles([]);setKept([]);return}let live=true;
  filesIn(store,'daily',dir).then(f=>{if(live)setFiles(f)}).catch(()=>{if(live)setFiles([])});
  filesIn(store,'daily',[...dir,KEPT_DIR]).then(f=>{if(live)setKept(f)}).catch(()=>{if(live)setKept([])});
  return()=>{live=false}},[store,day,days]);
 // The case folders' names count as known codes too (a folder made before its case was entered).
 useEffect(()=>{if(!canRename||!ready('cases'))return;let live=true;foldersIn(store,'cases').then(f=>{if(live)setFolderCodes(f)}).catch(()=>{});return()=>{live=false}},[store,canRename,ready]);
 // The scan open in the bar gets what was found for it, unless something was already typed there.
 useEffect(()=>scanReading.onFound((f,h)=>{const n=namingRef.current;if(n&&hintKey(n)===hintKey(f)){setTitle(t=>t||h.title);setCode(v=>v||h.code)}}),[]);
 useEffect(()=>{if(!naming||!/\.(pdf|png|jpe?g)$/i.test(naming.name)){
  // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to preview
  setPreview('');return}let url='',live=true;
  // A fresh frame for each scan, once it is ready: the PDF viewer is never pointed at another document.
  setPreview('');
  // Copied into memory first: the scan is renamed while shown, and a preview still tied to the file on disk then fails.
  readFile(store,naming).then(async f=>new Blob([await f.arrayBuffer()],{type:f.type||'application/pdf'})).then(f=>{if(!live)return;url=URL.createObjectURL(f);setPreview(url)}).catch(()=>{if(live)setPreview('')});
  return()=>{live=false;if(url){const u=url;setTimeout(()=>URL.revokeObjectURL(u),30000)}}},[store,naming]);
 // Every code a scan may be named with: the folders there, each case's Al Jasim code and its Wafi code («و658»), each
 // with the folder its files go to (a case's own folder, by its Al Jasim code when it has one).
 const codes=useMemo(()=>{const m=new Map<string,{code:string;hint:string;known:boolean;folder:string}>();
  for(const f of folderCodes)m.set(normalizeSearch(f),{code:f,hint:'مجلد موجود في ملفات القضايا',known:false,folder:f});
  for(const c of cases){if(c.archived)continue;const k=caseCode(c),w=wafiCode(c),hint=`${tidyName(clientName(c))} ضد ${tidyName(c.opponent||'—')}`,folder=caseFolderCode(c);
   if(k)m.set(normalizeSearch(k),{code:k,hint,known:true,folder});
   if(w&&!m.get(normalizeSearch(w))?.known)m.set(normalizeSearch(w),{code:w,hint:`وافي${k?' · ملف '+k:''} · ${hint}`,known:true,folder})}
  return m},[cases,folderCodes]);
 const codeOptions=useMemo(()=>[...codes.values()].map(c=>({value:c.code,hint:c.hint})),[codes]);
 const desk=useFilesDesk();
 if(!days)return <Reading title="المسح اليومي">جارٍ قراءة المسح اليومي…</Reading>;
 const keys=[...days.keys()].sort(),total=keys.reduce((n,k)=>n+days.get(k)!.count,0),month=todayISO().slice(0,7);
 const last14=Array.from({length:14},(_,i)=>{const d=new Date(now-(13-i)*86400000).toISOString().slice(0,10);return {label:formatDate(d).slice(0,5),value:days.get(d)?.count||0,tone:(d===day?'amber':'brand') as 'amber'|'brand',on:d===day,onClick:()=>{choose(d);setDay(d)}}});
 // Done: kept under Mawatheeq's name in «مواثيق». Every scan of the day is, named by hand in Windows or not (owner, 24
 // November 2026: «rename all the files even if they are already named … keep the name and only change the code»).
 const keptOf=(f:FileItem)=>keptCopy(f,kept,files),done=(f:FileItem)=>!!keptOf(f);
 const known=(c:string)=>codes.has(normalizeSearch(c));
 // What its copy is named: a scan named by hand keeps its words and takes Mawatheeq's code, found by reading it (its
 // own code is the current system's); an unnamed one takes what reading it found.
 const proposal=(f:FileItem)=>{const h=hintOf(f);return unnamed(f.name)?{title:h?.title||'',code:h?.code||''}:{title:splitName(f.name,known).title,code:h?.code||''}};
 const proposed=(f:FileItem)=>{const p=proposal(f);return unnamed(f.name)?!!p.title:!!p.title&&!!p.code};
 const raw=files.filter(f=>!done(f)),suggested=raw.filter(proposed);
 const typed=code.trim(),found=typed?codes.get(normalizeSearch(typed)):undefined;
 // The folder a code's files go to: a Wafi code's case folder, else the code itself.
 const folderOf=(c:string)=>codes.get(normalizeSearch(c))?.folder||c;
 const folderSet=new Set(folderCodes.map(f=>normalizeSearch(f))),hasFolder=(c:string)=>folderSet.has(normalizeSearch(safeName(folderOf(c))));
 // A copy in the case's folder: by itself when the folder is there, only when chosen when it would be made.
 const willCopy=!!typed&&ready('cases')&&(copyChoice??hasFolder(typed));
 // A session note of a case in the register can record that session's decision in the case.
 const noteCase=canRecord&&isSessionNote(title)&&typed?cases.find(c=>!c.archived&&(normalizeSearch(caseCode(c))===normalizeSearch(typed)||normalizeSearch(wafiCode(c))===normalizeSearch(typed))):undefined;
 const recording=rec&&!!noteCase,recNeedsNext=!!recDecision&&DECISIONS.find(d=>d.label===recDecision)?.next!=='none';
 async function recordSession(){const kase=noteCase!;
  const row=await fullCase(kase.id),c={...row.payload,id:row.id,revision:row.revision,archived:row.archived} as CaseRecord,procs=c.procedures||[];
  if(procs.some(p=>isSession(p)&&p.date===recDate))throw new Error(`للقضية ${typed} جلسة مسجلة بتاريخ ${formatDate(recDate)}؛ عدّلها من ملف القضية أو ألغِ «تسجيل القرار».`);
  const last=lastSitting(c),proc=sessionProcedure({date:recDate,venue:'المحكمة',court:String(last?.court||c.court||''),decision:recDecision,details:recDetails,nextDate:recNeedsNext?recNext:'',nextTime:'',recordedBy:cachedUser()?.username||''});
  const d=await api('/api/cases',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({case:{...c,procedures:[...procs,proc]}})}) as {held?:HeldSitting[]};return d.held?.[0];
 }
 function start(f:FileItem|null){namingRef.current=f;setNaming(f);setCopyChoice(null);setRec(false);setRecDecision('');setRecNext('');setRecDetails('');setRecDate(f?hintOf(f)?.session||day:'');if(!f)return;
  const p=proposal(f);setTitle(p.title);setCode(p.code);
  requestAnimationFrame(()=>titleInput.current?.focus())}
 // After a save: the next scan still waiting after this one, else the first one before it (`also`: just kept).
 const nextAfter=(name:string,list:FileItem[],also:string[]=[])=>{const i=list.findIndex(f=>f.name===name),rest=[...list.slice(i+1),...list.slice(0,Math.max(i,0))];return rest.find(f=>!done(f)&&!also.includes(f.name))||null};
 // A scan kept under «what it is» and its code in the day's «مواثيق» folder; the scan itself stays as it is.
 async function keepTo(x:FileItem,what:string,withCode:string,have:FileItem[]){
  // As the office names its scans (owner, 23 November 2026): «م حافظة منا 18-11-2026 كود 913», with Mawatheeq's code.
  const base=typedName(x.name,officeName(what,withCode));
  // Two scans of the same kind for one code on one day: the second becomes «… (2)».
  const taken=new Set(have.map(f=>f.name.toLowerCase()));
  let to=base;for(let n=2;taken.has(to.toLowerCase());n++)to=base.replace(/(\.[a-z0-9]{2,5})?$/i,m=>` (${n})${m}`);
  const r=await keepScan(store,x,to),copy:FileItem={name:r.name,size:x.size,modified:x.modified,root:'daily',dir:[...x.dir,KEPT_DIR]};
  return {copy,have:[...have.filter(f=>f.name!==r.name),copy]};
 }
 // The named scan put in its case's folder too, under the same name; the folder is made when it is new (the person
 // chose to, beside the code).
 async function toCase(item:FileItem,withCode:string){const folder=folderOf(withCode);
  const r=store.kind==='remote'?await store.copy(item,'cases',[safeName(folder)],item.name):await dailyToCase(store,item,folder);
  if(!hasFolder(withCode))setFolderCodes(f=>[...f,safeName(folder)]);
  return r;
 }
 async function save(){const x=naming;if(!x||busy)return;
  if(!title.trim()){toast.error('اكتب ما هو المستند.');titleInput.current?.focus();return}
  if(recording){
   if(!recDate){toast.error('أدخل تاريخ الجلسة.');return}
   if(!recDecision){toast.error('اختر قرار الجلسة، أو ألغِ «تسجيل القرار».');return}
   if(recNeedsNext&&!recNext){toast.error('أدخل موعد الجلسة التالية.');return}
   if(recNeedsNext&&recNext<=recDate){toast.error('موعد الجلسة التالية يجب أن يكون بعد تاريخ الجلسة.');return}
  }
  setBusy(true);
  // The decision first: when it cannot be recorded, nothing else is done, so the scan stays to try again.
  let waits:HeldSitting|undefined;
  if(recording)try{waits=await recordSession();if(waits)toast.info(heldWords(waits),{duration:9000})}catch(e){toast.error('لم يُسجل القرار: '+(e as Error).message);setBusy(false);return}
  // A note whose decision is recorded now is the office's «نوتة حضور + قرار جلسة».
  try{const r=await keepTo(x,recording?title.replace(/^نوتة حضور جلسة/,'نوتة حضور + قرار جلسة'):title,typed,kept);
   let note=!recording?'':waits?` · قرار الجلسة في ${typed} ينتظر الاعتماد`:` · سُجل قرار الجلسة في ${typed}`;
   if(willCopy)try{await toCase(r.copy,typed);note+=` · ونُسخ إلى مجلد ${folderOf(typed)}`}catch(e){toast.error(`حُفظ الاسم، لكن تعذر نسخه إلى مجلد ${folderOf(typed)}: `+(e as Error).message)}
   setKept(r.have);setLast(r.copy.name+note);start(nextAfter(x.name,files,[x.name]))}
  catch(e){toast.error('تعذر حفظ الاسم: '+(e as Error).message)}finally{setBusy(false)}}
 // A suggestion taken as it is, from its line, or every suggestion that names the document at once (owner, 16 November
 // 2026: «after a suggested name, how do I commit to it»).
 async function accept(xs:FileItem[]){if(busy||!xs.length)return;setBusy(true);let have=kept,count=0,lastName='';const failed:string[]=[],took:string[]=[];
  try{for(const x of xs){const h=proposal(x);if(!proposed(x))continue;
    try{const r=await keepTo(x,h.title,h.code,have);have=r.have;lastName=r.copy.name;took.push(x.name);count++;
     // Into its case's folder too when that folder is there already (a new code's folder is made only from the bar).
     if(h.code&&ready('cases')&&hasFolder(h.code))await toCase(r.copy,h.code).catch(e=>failed.push(`${r.copy.name}: ${(e as Error).message}`))}
    catch(e){failed.push(`${x.name}: ${(e as Error).message}`)}}}
  finally{setKept(have);if(lastName)setLast(lastName);setBusy(false)}
  if(naming&&took.includes(naming.name))start(null);
  if(count>1)toast.success(`حُفظت أسماء ${filesAr(count)} في مجلد «${KEPT_DIR}».`);if(failed.length)toast.error(failed.join(' · '))}
 // The day's copies under Mawatheeq's name put in their cases' folders in one go (owner, 24 November 2026: «with a press
 // of a button to move them to their corresponding case files … it's COPY not move»): a folder made for a code that has
 // none; one already there with the same name and size is not copied again.
 async function toCases(){const list=kept.map(k=>({k,code:splitOfficeName(k.name)?.code||''})).filter(x=>x.code);if(!list.length||copying)return;
  setCopying({done:0,total:list.length});let copied=0,already=0;const failed:string[]=[];
  const got=await runBatch(store,list.map(({k,code})=>({kind:'copy' as const,item:k,folder:folderOf(code)})),(done,total)=>setCopying({done,total}));
  const made=new Set<string>();
  got.forEach((r,i)=>{const {k,code}=list[i];if(!r.ok){failed.push(`${k.name}: ${r.error}`);return}if(r.copied)copied++;else already++;if(!hasFolder(code))made.add(safeName(folderOf(code)))});
  if(made.size)setFolderCodes(f=>[...f,...[...made].filter(x=>!f.includes(x))]);
  setCopying(null);
  if(copied)toast.success(`نُسخ ${filesAr(copied)} إلى ملفات القضايا${already?`، و${filesAr(already)} ${already===1?'كان':already===2?'كانا':'كانت'} فيها من قبل`:''}.`);
  else if(already)toast.success('كلها في ملفات القضايا من قبل.');
  if(failed.length)toast.error('تعذر نسخ بعضها: '+failed.slice(0,3).join(' · '))}
 const state=!typed?{tone:'muted',text:'بلا كود: يُحفظ باسم المستند وحده'}:found?{tone:'ok',text:'✓ '+found.hint}:{tone:'new',text:'كود جديد: ليس في سجل القضايا ولا في ملفات القضايا'};
 const position=naming?raw.findIndex(f=>f.name===naming.name):-1;
 const list=<ul className="story-list file-lines case-files day-files" aria-label={'ملفات '+formatDate(day)}><li className="story-head" aria-hidden><span>الملف</span><span>الوقت</span><span>الحجم</span><span>{canRename?'الاسم المقترح':''}</span><span/></li>
  {files.map(f=>{const copy=keptOf(f),bare=!copy,p=proposal(f),h=proposed(f)?p:hintOf(f)&&unnamed(f.name)?p:undefined;return <li key={f.name}><div className={'story-row e-'+(bare?'amber':'green')+(naming?.name===f.name?' on':'')}>
   <span className="story-name"><button type="button" className="text-link" title="فتح" onClick={()=>{openFile(store,f).catch(e=>toast.error('تعذر فتح الملف: '+(e as Error).message))}}><FileText size={14} aria-hidden/> <bdi>{f.name}</bdi></button></span>
   <span className="story-num">{new Date(f.modified).toTimeString().slice(0,5)}</span><span className="muted">{size(f.size)}</span>
   <span className="line-story">{bare&&h?(canRename?<button type="button" className="text-link" title="فتحه في شريط التسمية لتعديله" onClick={()=>start(f)}><bdi>{h.title?officeName(h.title,h.code):'— · '+h.code}</bdi></button>:<bdi>{h.title?officeName(h.title,h.code):'— · '+h.code}</bdi>):bare?(unnamed(f.name)?'لم يُسمَّ بعد':hintOf(f)?'لم يُعرف كوده في مواثيق':'يُقرأ لمعرفة كوده في مواثيق'):copy?<span className="muted" title={`نسخة باسم مواثيق في مجلد «${KEPT_DIR}» لهذا اليوم`}>{KEPT_DIR}: <bdi>{copy.name.replace(/\.[a-z0-9]{2,5}$/i,'')}</bdi></span>:''}</span>
   <span className="row-actions">{canRename&&bare&&proposed(f)&&<button type="button" className="btn scan-accept" aria-label={'اعتماد الاسم المقترح لـ '+f.name} title={`يحفظ نسخة في مجلد «${KEPT_DIR}» باسم: `+officeName(p.title,p.code)} disabled={busy} onClick={()=>void accept([f])}><Check size={14}/> اعتماد</button>}
    {canRename&&<button type="button" className="icon-btn" aria-label={'تسمية '+f.name} title="تسمية" disabled={busy} onClick={()=>start(f)}><PencilLine size={15}/></button>}</span></div></li>})}</ul>;
 const btn=desk?'dk-btn':'btn';
 const summary=<PulseStrip label="ملخص المسح اليومي">
   <PulseTile icon={<CalendarDays size={16} aria-hidden/>} title="المسح اليومي" value={total} sub={keys.length===1?'في يوم واحد':keys.length===2?'في يومين':`في ${keys.length} ${keys.length%100>=3&&keys.length%100<=10?'أيام':'يوماً'}`} parts={[{label:'هذا الشهر',value:keys.filter(k=>k.startsWith(month)).reduce((n,k)=>n+days.get(k)!.count,0),tone:'brand'},{label:'قبل ذلك',value:keys.filter(k=>!k.startsWith(month)).reduce((n,k)=>n+days.get(k)!.count,0),tone:'grey'}]}/>
   <DayBars title="آخر أسبوعين" sub="اضغط يوماً لعرض ملفاته" days={last14}/>
  </PulseStrip>;
 const older=olderHelper&&<p className="subtitle" role="status">لحفظ الأسماء من هنا يلزم تحديث برنامج الملفات على جهاز المكتب إلى الإصدار 1.5: ضع هذا الملف مكان القديم في <bdi dir="ltr">C:\Mawatheeq\Files</bdi> <a className={btn} href={assetUrl('/helper/mawatheeq-files.mjs')} download aria-label="تنزيل mawatheeq-files.mjs"><Download size={14}/> <bdi>mawatheeq-files.mjs</bdi></a> ثم شغّل <bdi>install-mawatheeq-files.bat</bdi> بنقرة مزدوجة مرة أخرى (تبقى المجلدات كما هي).</p>;
 const told=canRename&&<p className="subtitle file-named-last" role="status">{last?<>آخر ما سُمّي: <bdi>{last}</bdi>{!raw.length?' · سُمّيت كل ملفات هذا اليوم.':''} · </>:null}تبقى ملفات اليوم بأسمائها في المكتب؛ تُحفظ أسماء مواثيق نسخاً في مجلد «{KEPT_DIR}» لهذا اليوم وفي مجلد القضية.</p>;
 const form=naming&&<form className="scan-rename" onSubmit={e=>{e.preventDefault();void save()}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();start(null)}}}>
     <div className="file-preview-head"><b><bdi>{naming.name}</bdi></b>{position>=0&&<small className="muted">{position+1} من {raw.length} بلا اسم</small>}</div>
     <div className="scan-rename-row">
      <div className="field scan-title"><span>ما هو المستند</span><SuggestBox label="ما هو المستند" inputRef={titleInput} value={title} onChange={setTitle} options={kindOptions} placeholder="مثل: حافظة مستندات" disabled={busy}/></div>
      <div className="field scan-code"><span>الكود</span><SuggestBox label="الكود" value={code} onChange={v=>{setCode(v);setCopyChoice(null)}} options={codeOptions} placeholder="اكتب الكود أو اختره" disabled={busy} numeric/>
       {typed&&ready('cases')&&<label className="scan-copy"><input type="checkbox" checked={willCopy} onChange={e=>setCopyChoice(e.target.checked)} disabled={busy}/><span>{hasFolder(typed)?<>نسخة في مجلد <bdi>{typed}</bdi></>:<>إنشاء مجلد <bdi>{typed}</bdi> ووضع نسخة فيه؟</>}</span></label>}</div>
     </div>
     <p className={'scan-code-state '+state.tone} aria-live="polite">{state.text}</p>
     {noteCase&&<fieldset className="scan-record"><label className="scan-copy"><input type="checkbox" checked={rec} onChange={e=>setRec(e.target.checked)} disabled={busy}/><span>تسجيل قرار هذه الجلسة في القضية <bdi>{typed}</bdi></span></label>
      {rec&&<div className="scan-record-row">
       <DateField label="تاريخ الجلسة" value={recDate} onChange={setRecDate}/>
       <label className="field"><span>القرار</span><select aria-label="قرار الجلسة" value={recDecision} onChange={e=>setRecDecision(e.target.value)} disabled={busy}><option value="">اختر القرار المكتوب</option>{DECISIONS.map(d=><option key={d.label}>{d.label}</option>)}</select></label>
       {recNeedsNext&&<DateField label={recDecision==='حجز للحكم'||recDecision==='مد أجل النطق بالحكم'?'موعد النطق بالحكم':'الجلسة التالية'} value={recNext} onChange={setRecNext}/>}
       <label className="field scan-record-details"><span>التفاصيل (كما كُتبت)</span><input value={recDetails} onChange={e=>setRecDetails(e.target.value)} placeholder="مثل: للتقرير، قدمنا حافظة" disabled={busy}/></label>
      </div>}</fieldset>}
     {title.trim()&&<p className="subtitle">تُحفظ نسخة في «{KEPT_DIR}» باسم: <bdi>{typedName(naming.name,officeName(recording?title.replace(/^نوتة حضور جلسة/,'نوتة حضور + قرار جلسة'):title,typed)).replace(/\.[a-z0-9]{2,5}$/i,'')}</bdi>{willCopy&&<> · ونسخة في مجلد القضية <bdi>{typed}</bdi></>}</p>}
     <div className="scan-rename-actions"><button type="submit" className="btn primary" disabled={busy||!title.trim()}>{busy?<LoaderCircle className="spin" size={14}/>:<Check size={15}/>} حفظ والتالي</button>
      <button type="button" className={btn} disabled={busy} onClick={()=>start(nextAfter(naming.name,files))}>تخطٍّ</button><button type="button" className={btn} onClick={()=>start(null)}><X size={15}/> إغلاق</button></div>
     <small className="muted">Enter يحفظ ويفتح الملف التالي · Esc يغلق</small>
    </form>;
 const zipB=canDownload()&&files.length>0&&<button type="button" className={btn} disabled={!!zipping} onClick={()=>{const dir=days.get(day)?.dir;setZipping('…');zipDownload(store,files,dir?.join('-')||day,n=>setZipping(`${n} من ${files.length}`)).catch(e=>toast.error('تعذر التنزيل: '+(e as Error).message)).finally(()=>setZipping(''))}}>{zipping?<LoaderCircle className="spin" size={14}/>:<FolderDown size={14}/>} {zipping?`جارٍ التجهيز ${zipping}`:`تنزيل ملفات اليوم (${files.length})`}</button>;
 const nameB=canRename&&raw.length>0&&<button type="button" className={btn} disabled={busy} onClick={()=>start(naming&&!done(naming)?naming:raw[0])}><PencilLine size={14}/> تسمية الملفات ({raw.length})</button>;
 const acceptB=canRename&&suggested.length>0&&<button type="button" className={btn} disabled={busy} title={`يحفظ نسخة من كل ملف له اسم مقترح، بهذا الاسم وكوده، في مجلد «${KEPT_DIR}» لهذا اليوم`} onClick={()=>void accept(suggested)}><Check size={14}/> اعتماد المقترحات ({suggested.length})</button>;
 const copyB=canRename&&ready('cases')&&kept.some(k=>splitOfficeName(k.name)?.code)&&<button type="button" className={btn} disabled={busy||!!copying} title={`ينسخ نسخ «${KEPT_DIR}» لهذا اليوم إلى مجلد كل قضية في «ملفات القضايا»، ويُنشئ مجلد القضية إن لم يكن موجوداً`} onClick={()=>void toCases()}>{copying?<><LoaderCircle className="spin" size={14}/> النسخ {copying.done} من {copying.total}</>:<><FolderInput size={14}/> نسخ إلى ملفات القضايا ({kept.filter(k=>splitOfficeName(k.name)?.code).length})</>}</button>;
 const readB=canRename&&(job?<button type="button" className={btn} title="تستمر القراءة وإن انتقلت إلى قسم أو صفحة أخرى" onClick={()=>scanReading.stop()}><LoaderCircle className="spin" size={14}/> قراءة {job.done} من {job.total} · إيقاف</button>
    :raw.some(f=>/\.pdf$/i.test(f.name)&&!hintOf(f))&&<button type="button" className={btn} title="يقرأ الصفحة الأولى من كل ملف على هذا الجهاز ويقترح اسمه وكوده، ويستمر وإن انتقلت إلى قسم أو صفحة أخرى" onClick={()=>void scanReading.start(store,raw,cases)}><Wand2 size={14}/> اقتراح الأسماء تلقائياً</button>);
 if(desk){const named=files.filter(done).length,quit=()=>{start(null);setView(null);setDay('')},opened=naming||view;
  return <FilesFrame title="المسح اليومي" count={total} open={!!day} onRest={quit} rest={summary} hint="اختر يوماً من القائمة لعرض ملفاته."
   list={!keys.length?<p className="dk-none">لا أيام بعد. يُنشأ مجلد كل يوم عند ترتيب أول ملف فيه.</p>:<ul aria-label="الأيام">{[...keys].reverse().map(k=><ListRow key={k} on={k===day} title={dayName(k)} sub={formatDate(k)} side={filesAr(days.get(k)!.count)} onOpen={()=>{start(null);setView(null);choose(k);setDay(k)}}/>)}</ul>}>
   {day&&<FolderPane onBack={quit} line={<span>{filesAr(files.length)}{canRename&&named>0?` · سُمّي منها ${named}`:''}</span>} title={dayName(day)+' '+formatDate(day)} acts={<>{nameB}{acceptB}{(zipB||copyB||readB)&&(zipping||copying||job?<>{zipping?zipB:copying?copyB:readB}</>:<Pop className="dk-ic" label="المزيد" button={<MoreHorizontal size={17}/>}>{readB}{copyB}{zipB}</Pop>)}</>} note={told||older?<>{older}{told}</>:null}
    view={opened&&<FileView store={store} file={opened} onClose={()=>{start(null);setView(null)}}>{form}</FileView>}>
    <FileRows label={'ملفات '+formatDate(day)} empty="لا ملفات في هذا اليوم." rows={files.map(f=>{const copy=keptOf(f),p=proposal(f),h=!copy&&(proposed(f)||hintOf(f)&&unnamed(f.name))?p:undefined;return {key:f.name,name:f.name,when:new Date(f.modified).toTimeString().slice(0,5),on:opened?.name===f.name,onOpen:()=>{if(canRename)start(f);else setView(f)},
     sub:copy?<span title={`نسخة باسم مواثيق في مجلد «${KEPT_DIR}» لهذا اليوم`}>{KEPT_DIR}: <bdi>{copy.name.replace(/\.[a-z0-9]{2,5}$/i,'')}</bdi></span>:h?<>الاسم المقترح: <bdi>{h.title?officeName(h.title,h.code):'— · '+h.code}</bdi></>:unnamed(f.name)?'لم يُسمَّ بعد':hintOf(f)?'لم يُعرف كوده في مواثيق':canRename?'يُقرأ لمعرفة كوده في مواثيق':size(f.size),
     tools:canRename&&!copy&&proposed(f)?<button type="button" className="dk-btn" aria-label={'اعتماد الاسم المقترح لـ '+f.name} title={`يحفظ نسخة في مجلد «${KEPT_DIR}» باسم: `+officeName(p.title,p.code)} disabled={busy} onClick={()=>void accept([f])}><Check size={14}/>اعتماد</button>:undefined}})}/>
   </FolderPane>}
  </FilesFrame>}
 return <>
  {summary}
  <div className="file-day-pick"><div className="field"><span id="file-day-label">اليوم</span>
   {/* The day and its buttons on one line, the same height (owner, 16 November 2026: «you always never align the buttons»). */}
   <div className="file-day-row"><select aria-labelledby="file-day-label" aria-label="اليوم" value={day} onChange={e=>{start(null);choose(e.target.value);setDay(e.target.value)}}>{[...keys].reverse().map(k=><option key={k} value={k}>{formatDate(k)} ({days.get(k)!.count})</option>)}</select>
   {zipB}{nameB}{acceptB}{copyB}{readB}</div></div></div>
  {older}
  {told}
  {!files.length?<Empty title="لا ملفات في هذا اليوم" text="اختر يوماً آخر."/>:!naming?list:<div className="file-inbox">
   <div className="file-inbox-list">{list}</div>
   <aside className="file-inbox-side" aria-label="تسمية الملف">
    {form}
    {preview&&/\.pdf$/i.test(naming.name)?<PdfFrame title={'معاينة '+naming.name} src={preview}/>:preview?<img className="file-preview" onContextMenu={canDownload()?undefined:e=>e.preventDefault()} alt={'معاينة '+naming.name} src={preview}/>:<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ فتح الملف…</p>}
   </aside></div>}
 </>;
}

/** «الخميس» of a day folder. */
const dayName=(iso:string)=>new Intl.DateTimeFormat('ar',{weekday:'long',timeZone:'UTC'}).format(new Date(iso+'T00:00:00Z'));
/** What stands while a section's folders are read: its own frame in the new look, so nothing jumps when they arrive. */
function Reading({title,children}:{title:string;children:ReactNode}){const desk=useFilesDesk(),wait=<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> {children}</p>;
 return desk?<FilesFrame title={title} open={false} onRest={()=>{}} rest={null} hint="" list={wait}/>:wait}
/** «5 من الجاسم، 6 من الوافي» for a case whose papers lie in Wafi's folder too. */
const placesAr=(files:FileItem[])=>{const w=files.filter(x=>placeOf(x)==='wafi').length;return !w?'':w===files.length?'من الوافي':`${files.length-w} من الجاسم، ${w} من الوافي`};
/** «ملفات القضايا»: a folder per case code; each line tells its case, how many files and whether their names end with the code. */
function CasesTab({store,cases,canOpenCase,canEdit}:{store:Store;cases:CaseSummary[];canOpenCase:boolean;canEdit:boolean}){
 const [folders,setFolders]=useState<Folder[]|null>(null),[progress,setProgress]=useState<[number,number]>([0,0]),[q,setQ]=useKeptState('files-cases-q',''),[show,setShow]=useState<''|'nocase'|'misnamed'|'empty'>(''),[open,setOpen]=useKeptState('files-cases-open',''),[wafi,setWafi]=useState<WafiGroup[]|null|'missing'>(null);
 // Wafi's folder, read beside Al Jasim's (owner, 23 December 2026: «the cumulative files of both in one window»).
 useEffect(()=>{let live=true;wafiGroups(store).then(g=>{if(live)setWafi(g)}).catch(()=>{if(live)setWafi('missing')});return()=>{live=false}},[store]);
 // The folders read so far show at once and the list grows as the rest are read (owner, 15 November 2026: «show me the
 // already read ones while the others load»).
 useEffect(()=>{let live=true,dirty=false;const got:Folder[]=[];
  // Read again (newer lists from the office): the list shown stays whole until the new one is complete.
  const flush=(done=false)=>{if(live&&dirty){dirty=false;const next=[...got].sort((a,b)=>b.latest-a.latest);setFolders(old=>old&&old.length&&!done?old:next)}},timer=setInterval(()=>flush(),500);
  folderSummaries(store,'cases',(d,t,f)=>{if(!live)return;if(f){got.push(f);dirty=true}setProgress([d,t])},true)
   .then(()=>{dirty=true;flush(true)}).catch(e=>{if(live){setFolders(f=>f||[]);toast.error((e as Error).message)}}).finally(()=>clearInterval(timer));
  return()=>{live=false;clearInterval(timer)}},[store]);
 // A folder is its case's by the case's folder code (Al Jasim, or Wafi for a case with no other).
 // Papers of the case's Wafi code are in its line whichever of the two codes is opened.
 const keyed=useMemo(()=>cases.map(c=>({c,folder:caseFolderCode(c),wafi:wafiNumber(c)})),[cases]);
 const rows=useMemo(()=>joinLines(folders||[],Array.isArray(wafi)?wafi:[],keyed,normalizeSearch).map(({f,c})=>{const also=c?[wafiCode(c)]:[],bad=(f.files||[]).filter(x=>x.root==='cases'&&!endsWithCode(x.name,f.name,also)).length;return {f,c,bad}}),[folders,wafi,keyed]);
 const more=progress[1]>0&&progress[0]<progress[1];
 const desk=useFilesDesk();
 if(!folders)return <Reading title="ملفات القضايا">{store.kind==='remote'?'جهاز المكتب يقرأ مجلدات القضايا…':'جارٍ قراءة مجلدات القضايا…'} {progress[1]?`${progress[0]} من ${progress[1]}`:''}</Reading>;
 const named=new Set(rows.map(r=>normalizeSearch(r.f.name))),active=cases.filter(c=>!c.archived&&caseFolderCode(c)),noFolder=active.filter(c=>!named.has(normalizeSearch(caseFolderCode(c)))).length;
 const total=rows.reduce((n,r)=>n+r.f.count,0),fromWafi=rows.reduce((n,r)=>n+(r.f.files||[]).filter(x=>placeOf(x)==='wafi').length,0),noCase=rows.filter(r=>!r.c).length,misnamed=rows.filter(r=>r.bad).length,empty=rows.filter(r=>!r.f.count).length;
 const t=normalizeSearch(q),found=rows.filter(r=>(!show||(show==='nocase'?!r.c:show==='misnamed'?r.bad>0:!r.f.count))&&(!t||normalizeSearch([r.f.name,r.c&&wafiCode(r.c),r.c&&clientName(r.c),r.c?.opponent,...(r.f.files||[]).map(x=>x.name)].join(' ')).includes(t)));
 // A number searched: the codes from the smallest up, so the code typed comes first (owner, 16 November 2026: «make it
 // so that the smallest show first»); codes that are not numbers after them.
 const num=(code:string)=>/^\d+$/.test(code.trim())?Number(code.trim()):Infinity;
 // A line whose Wafi code is the number typed stands with them at the top.
 const exact=(r:typeof rows[number])=>normalizeSearch(r.f.name)===t||(r.c?wafiNumber(r.c)===t:r.f.name===WAFI_LETTER+t)?0:1;
 if(/^[0-9٠-٩]+$/.test(q.trim()))found.sort((a,b)=>exact(a)-exact(b)||num(a.f.name)-num(b.f.name)||a.f.name.localeCompare(b.f.name,'ar'));
 const shown=found.slice(0,300);
 const most=Math.max(1,...rows.map(r=>r.f.count)),pick=(v:typeof show)=>()=>setShow(show===v?'':v);
 const reading=<>{more&&<p className="subtitle file-room-more" role="status"><LoaderCircle className="spin" size={13}/> جارٍ قراءة المزيد… {progress[0]} من {progress[1]}. المعروض أدناه ما قُرئ حتى الآن.</p>}
  {wafi===null?<p className="subtitle file-room-more" role="status"><LoaderCircle className="spin" size={13}/> جارٍ قراءة مجلد الوافي وضم ملفاته…</p>:wafi==='missing'&&<p className="subtitle file-room-more" role="status">تعذرت قراءة مجلد الوافي («{WAFI_DIR.join(' / ')}» داخل مجلد الوارد)؛ المعروض ملفات الجاسم وحدها.</p>}</>;
 const summary=<PulseStrip label="ملخص ملفات القضايا">
   <PulseTile icon={<FolderTree size={16} aria-hidden/>} title="مجلدات القضايا" value={rows.length} sub={filesAr(total)+(fromWafi?`، منها ${fromWafi} من الوافي`:'')} parts={[{label:'مطابقة للسجل',value:rows.length-noCase,tone:'green'},{label:'بلا قضية في السجل',value:noCase,tone:'red',on:show==='nocase',onClick:pick('nocase')},{label:'فارغة',value:empty,tone:'grey',on:show==='empty',onClick:pick('empty')}]}/>
   <PulseTile icon={<Scale size={16} aria-hidden/>} title="قضايا السجل" value={active.length} parts={[{label:'لها مجلد',value:active.length-noFolder,tone:'green'},{label:'بلا مجلد بعد',value:noFolder,tone:'amber'}]}/>
   <PulseTile icon={<FileText size={16} aria-hidden/>} title="تسمية الملفات" sub="تنتهي أسماؤها بالكود" parts={[{label:'سليمة',value:rows.length-misnamed,tone:'green'},{label:'فيها أسماء لا تنتهي بالكود',value:misnamed,tone:'amber',on:show==='misnamed',onClick:pick('misnamed')}]}/>
  </PulseStrip>;
 const renamed=(f:Folder)=>(from:string,to:string)=>setFolders(fs=>fs&&fs.map(g=>normalizeSearch(g.name)!==normalizeSearch(f.name)?g:{...g,files:(g.files||[]).map(y=>y.name===from?{...y,name:to}:y)}));
 if(desk){const at=rows.find(r=>r.f.name===open),seg=(key:typeof show,label:string,count?:number)=>({key,label,count,on:show===key,onPick:()=>setShow(key)});
  return <FilesFrame title="ملفات القضايا" count={rows.length} open={!!at} onRest={()=>setOpen('')} rest={summary} note={reading} hint="اختر قضية من القائمة لعرض ملفاتها."
   find={{value:q,set:setQ,label:'بحث في ملفات القضايا',placeholder:'الكود، الموكل، الخصم أو اسم ملف'}} segments={[seg('','الكل'),seg('nocase','بلا قضية',noCase),seg('empty','فارغة',empty),seg('misnamed','أسماء تُراجع',misnamed)]}
   list={!shown.length?<p className="dk-none">لا مجلدات مطابقة. غيّر البحث أو التصفية.</p>:<><ul aria-label="مجلدات القضايا">{shown.map(({f,c,bad})=><ListRow key={f.name} on={open===f.name} label={'مجلد '+f.name} title={c?tidyName(clientName(c)):<bdi>{f.name}</bdi>} sub={c?'ضد '+tidyName(c.opponent||'—'):'لا قضية بهذا الكود في السجل'}
     side={<bdi>{f.name}</bdi>} small={bad?`${filesAr(f.count)} · ${bad===1?'اسم يُراجع':bad===2?'اسمان يُراجعان':bad+' تُراجع'}`:filesAr(f.count)} late={!c||bad>0} onOpen={()=>setOpen(f.name)}/>)}</ul>{found.length>shown.length&&<p className="dk-none small">تُعرض أول 300 مجلد؛ ابحث للوصول إلى غيرها.</p>}</>}>
   {at&&<CaseFolder key={at.f.name} folder={at.f} also={at.c?[wafiCode(at.c)]:[]} store={store} canRename={canEdit&&!!store.rename} onRenamed={renamed(at.f)} frame={{onBack:()=>setOpen(''),line:<span>كود <bdi>{at.f.name}</bdi>{at.c&&wafiCode(at.c)&&wafiCode(at.c)!==at.f.name&&<> · الوافي <bdi>{wafiCode(at.c)}</bdi></>} · {filesAr(at.f.count)}{at.f.latest?' · آخرها '+formatDate(new Date(at.f.latest).toISOString().slice(0,10)):''}</span>,title:at.c?tidyName(clientName(at.c)):<bdi>{at.f.name}</bdi>,sub:at.c?'ضد '+tidyName(at.c.opponent||'—'):'لا قضية بهذا الكود في السجل؛ تحقق من الكود',caseId:canOpenCase?at.c?.id:undefined}}/>}
  </FilesFrame>}
 return <>
  {reading}
  {summary}
  <div className="work-desk-filters"><label className="field"><span>بحث في ملفات القضايا</span><input value={q} onChange={e=>setQ(e.target.value)} placeholder="الكود، الموكل، الخصم أو اسم ملف"/></label></div>
  {!shown.length?<Empty title="لا مجلدات مطابقة" text="غيّر البحث أو التصفية."/>:<ul className="story-list case-folders" aria-label="مجلدات القضايا"><li className="story-head" aria-hidden><span>الكود</span><span>القضية</span><span>الملفات</span><span>آخر ملف</span><span>باختصار</span><span/></li>
   {shown.map(({f,c,bad})=>{const toggle=()=>setOpen(open===f.name?'':f.name);return <li key={f.name}>
    {/* The line opens its folder (a click anywhere, or its code as a button), and holds the opened folder's own buttons at its end (owner, 16 November 2026: «in the same line»). */}
    <div className={'story-row folder-line e-'+(!c?'red':bad?'amber':f.count?'green':'grey')+(open===f.name?' on':'')} onClick={toggle}>
    <span className="story-name"><button type="button" className="folder-toggle" aria-expanded={open===f.name} aria-label={'مجلد '+f.name} onClick={e=>{e.stopPropagation();toggle()}}><FolderOpen size={14} aria-hidden/><b><bdi>{f.name}</bdi></b>{c&&wafiCode(c)&&wafiCode(c)!==f.name&&<small className="muted"><bdi>{wafiCode(c)}</bdi></small>}</button></span>
    <span>{c?<>{tidyName(clientName(c))} <small className="muted">ضد {tidyName(c.opponent||'—')}</small></>:<span className="muted">لا قضية بهذا الكود في السجل</span>}</span>
    <span className="line-meter m-grey"><i aria-hidden><s className="t-brand" style={{width:f.count/most*100+'%'}}/></i><b>{f.count}</b></span>
    <span className="story-num">{f.latest?formatDate(new Date(f.latest).toISOString().slice(0,10)):'—'}</span>
    <span className="line-story">{[filesAr(f.count),placesAr(f.files||[]),bad?`${bad===1?'اسم واحد':bad===2?'اسمان':bad+' أسماء'} لا ${bad===1?'ينتهي':'تنتهي'} بالكود`:'',!c?'تحقق من الكود':''].filter(Boolean).join(' · ')}</span>
    <span className="row-actions folder-tools-slot" data-slot={f.name}/></div>
    {open===f.name&&<CaseFolder folder={f} also={c?[wafiCode(c)]:[]} store={store} canRename={canEdit&&!!store.rename} onRenamed={renamed(f)}/>}</li>})}</ul>}
  {rows.length>shown.length&&shown.length===300&&<p className="subtitle">تُعرض أول 300 مجلد؛ ابحث للوصول إلى غيرها.</p>}
 </>;
}

/**
 * A company folder's bundles and claims (owner, 19 November 2026: «ability to print both hafza and sahefa here as well»):
 * each PDF in the folder named by its order's automatic number is matched to its collection file, and the chosen papers
 * open in the same preview as «طباعة الحافظة والدعوى». Files that still lack something, and PDFs with no file, are named.
 */
let collectionFiles:Promise<CollectionRecord[]>|null=null;
function FolderPapers({folder,store,canSave,onClose}:{folder:Folder;store:Store;canSave:boolean;onClose:()=>void}){
 const [records,setRecords]=useState<CollectionRecord[]|null>(null),[kinds,setKinds]=useState<'bundle'|'claim'|'both'>('both');
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null),[preview,setPreview]=useState<WordItem[]|null>(null),[failed,setFailed]=useState<{name:string;reason:string}[]>([]);
 // This folder's orders still being read in the background (owner, 25 November 2026: «left it for half an hour and now
 // it's recounting?»): told as such, never offered to be added again; read afresh when the last of them is saved.
 const {items:reading}=useOrderReading(),mine=reading.filter(i=>i.delivery===folder.name&&!i.job),inReading=new Set(mine.map(i=>i.file.name));
 // Read by the office's computers together (lib/order-share.ts): how many are left, read and not read.
 const {deliveries,joined}=useSharedReading(),together=deliveries.find(d=>d.delivery===folder.name),[shared,setShared]=useState<SharedFile[]>([]);
 const sharedLeft=together?together.waiting+together.reading:0,sharedDone=together?.done||0,sharedFailed=shared.filter(f=>f.status==='failed');
 useEffect(()=>{let live=true;sharedFiles(folder.name).then(f=>{if(live)setShared(f)}).catch(()=>{});return()=>{live=false}},[folder.name,sharedLeft,sharedDone]);
 // Orders all read before the counts were next asked for leave the counts unchanged: the list is asked again until each
 // one's outcome shows (23 December 2026: two orders that failed quickly never offered «إعادة المحاولة»).
 const settling=!sharedLeft&&shared.some(f=>f.status==='waiting'||f.status==='taken');
 useEffect(()=>{if(!settling)return;const timer=setInterval(()=>{if(!document.hidden)void sharedFiles(folder.name).then(setShared).catch(()=>{})},3000);return()=>clearInterval(timer)},[settling,folder.name]);
 const local=mine.filter(i=>i.status==='waiting'||i.status==='reading').length,stuck=mine.length-local,left=local+sharedLeft,[fetched,setFetched]=useState(0),wasLeft=useRef(left);
 useEffect(()=>{if(wasLeft.current>0&&left===0)setFetched(n=>n+1);wasLeft.current=left},[left]);
 // Read afresh each time the panel opens and when its last order is read, never on a mere redraw (owner, 2 December 2026:
 // the list was fetched again at every redraw while orders were read, ten times a second, rebuilding the panel and
 // crowding out the reading's own reports).
 const closeRef=useRef(onClose);useEffect(()=>{closeRef.current=onClose},[onClose]);
 // Read afresh each time the panel opens: files made from the folder's orders since show at once.
 useEffect(()=>{let live=true;(collectionFiles=departmentPages<CollectionRecord>('collections','records_page').then(r=>r.filter(x=>x.kind==='file'&&!x.archived)))
  .then(r=>{if(live)setRecords(r)}).catch(e=>{collectionFiles=null;if(live){toast.error((e as Error).message);closeRef.current()}});return()=>{live=false}},[fetched]);
 const wanted:PaperKind[]=kinds==='both'?['bundle','claim']:[kinds];
 const match=useMemo(()=>{
  if(!records)return null;
  const byAuto=new Map<string,CollectionRecord>();
  for(const r of records)for(const a of [r.payload.orderAuto,r.payload.fileAutoNumber])if(/^\d{9}$/.test(String(a||'').trim()))byAuto.set(String(a).trim(),r);
  const found:CollectionRecord[]=[],none:string[]=[],seen=new Set<string>();
  for(const x of folder.files||[]){if(!/\.pdf$/i.test(x.name))continue;const r=(x.name.match(/(?<!\d)\d{9}(?!\d)/g)||[]).map(a=>byAuto.get(a)).find(Boolean);
   if(!r)none.push(x.name);else if(!seen.has(r.id)){seen.add(r.id);found.push(r)}}
  return {found,none};
 },[records,folder]);
 const onList=new Set(shared.map(f=>f.file)),rest=(match?.none||[]).filter(n=>!inReading.has(n)&&!onList.has(n));
 const ready=(match?.found||[]).filter(r=>wanted.every(k=>!missingDocumentFields(r.payload,k).length)),lacking=(match?.found||[]).filter(r=>!ready.includes(r));
 // The papers saved in the delivery's own folder too (./folder-papers.tsx), asked about when made before.
 const saves=canSave&&store.writes&&!!store.write,folderPapers=useFolderPapers();
 const save=(made:WordItem[])=>folderPapers.save(store,folder.name,made);
 // The orders of the folder with no collection file yet, made into collection files from here (owner, 24 November 2026:
 // «add awamr al adaa in the collection by a click of a button … they should be saved once read»): put on the list the
 // office's computers read together (owner, 25 November 2026: «faster to work with»), this one helping; each order is
 // fetched by the computer that takes it, read the same way as any order and saved as its file, with this folder as its
 // delivery.
 const [queuing,setQueuing]=useState(false);
 async function add(names:string[]){if(!names.length||queuing)return;setQueuing(true);
  try{const n=await addOrders(folder.name,names);setShared(await sharedFiles(folder.name).catch(()=>shared));
   if(n)toast.success(`أُضيف ${ordersAr(n)} إلى القراءة: يقرؤها هذا الجهاز ومعه كل جهاز في المكتب يساعد، ويُحفظ كل أمر في «التحصيل» حين يُقرأ. تستمر القراءة وإن انتقلت إلى صفحة أو تبويب آخر.`);
   else toast.message('هذه الأوامر في القراءة بالفعل.')}
  catch(e){toast.error((e as Error).message)}finally{setQueuing(false)}}
 async function run(){setFailed([]);try{const {made,failed}=await makePapers(ready,wanted,(done,total)=>setProgress({done,total}));setFailed(failed);if(failed.length)toast.error(`تعذر إنشاء ${failed.length} مستند.`);if(made.length)setPreview(made)}finally{setProgress(null)}}
 return <div className="folder-papers" role="region" aria-label={'طباعة '+folder.name}>
  {!match?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ مطابقة الملفات بملفات التحصيل…</p>:<>
   <div className="batch-kinds" role="group" aria-label="نوع المستند">{([['bundle','حافظة مستندات'],['claim','صحيفة الدعوى'],['both','الاثنان معاً']] as const).map(([k,label])=><button key={k} type="button" className={'btn '+(kinds===k?'primary':'')} aria-pressed={kinds===k} onClick={()=>setKinds(k)}>{label}</button>)}</div>
   <p className="subtitle">{match.found.length?`${match.found.length} من ملفات المجلد لها ملف تحصيل: ${ready.length} جاهز`+(lacking.length?`، و${lacking.length} ينقصه شيء`:''):'لا ملف تحصيل لأي ملف في هذا المجلد.'}{match.none.length?` · ${match.none.length} بلا ملف تحصيل بالرقم الآلي في اسمه`:''}</p>
   {lacking.length>0&&<p className="muted folder-papers-lacking">ينقصها: {lacking.slice(0,6).map(r=>`${tidyName(r.payload.defendant||r.payload.code||'')} (${wanted.flatMap(k=>missingDocumentFields(r.payload,k)).filter((v,i,a)=>a.indexOf(v)===i).slice(0,3).join('، ')})`).join(' · ')}{lacking.length>6?` و${lacking.length-6} غيرها`:''}</p>}
   <div className="batch-bar"><button type="button" className="btn primary" disabled={!ready.length||!!progress} onClick={()=>void run()}>{progress?<><LoaderCircle className="spin" size={14}/> جارٍ الإنشاء {progress.done} من {progress.total}…</>:<><Printer size={14}/> معاينة وطباعة {wanted.map(k=>PAPER_LABELS[k]).join(' و')} ({ready.length})</>}</button><button type="button" className="btn" onClick={onClose}>إغلاق</button></div>
   {sharedLeft>0&&<div className="batch-bar shared-reading"><p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> بقي {ordersAr(sharedLeft)} من هذا المجلد{together?.reading?`، يُقرأ ${together.reading===1?'واحد':together.reading} منها الآن على ${computersAr(together.computers)}`:''}{sharedDone?` · حُفظ ${ordersAr(sharedDone)}`:''}. يُحفظ كل أمر في «التحصيل» حين يُقرأ.</p>
    {canSave&&(joined?<button type="button" className="btn" onClick={()=>void leaveReading()} title="يكمل هذا الجهاز الأمر الذي يقرؤه، ويترك الباقي لغيره">إيقاف مساعدة هذا الجهاز</button>:<button type="button" className="btn primary" onClick={joinReading}>المساعدة في القراءة من هذا الجهاز</button>)}</div>}
   {local>0&&<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> تُقرأ {ordersAr(local)} من هذا المجلد في الخلفية على هذا الجهاز، ويُحفظ كل أمر في «التحصيل» حين يُقرأ.</p>}
   {sharedFailed.length>0&&<div className="batch-bar"><p className="muted">لم {sharedFailed.length===1?'يُقرأ':'تُقرأ'} {ordersAr(sharedFailed.length)}: {sharedFailed.slice(0,3).map(f=>`${f.file} (${f.error||'تعذرت القراءة'})`).join(' · ')}{sharedFailed.length>3?` و${sharedFailed.length-3} غيرها`:''}</p>
    {canSave&&<button type="button" className="btn" disabled={queuing} onClick={()=>void add(sharedFailed.map(f=>f.file))}>إعادة المحاولة ({sharedFailed.length})</button>}</div>}
   {stuck>0&&<p className="muted">{stuck===1?'أمر واحد لم يُحفظ':stuck===2?'أمران لم يُحفظا':stuck+' أوامر لم تُحفظ'} تلقائياً: راجعها من شريط القراءة في «التحصيل».</p>}
   {canSave&&rest.length>0&&<div className="batch-bar">{queuing?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ الإضافة…</p>
    :<button type="button" className="btn" onClick={()=>void add(rest)} title="تُقرأ أوامر هذا المجلد التي لا ملف تحصيل لها، ويُحفظ كل أمر ملفاً في «التحصيل» حين يُقرأ"><FileText size={14}/> إضافة {rest.length===1?'أمر واحد':rest.length===2?'أمرين':`${rest.length} ${rest.length%100>=3&&rest.length%100<=10?'أوامر':'أمراً'}`} إلى التحصيل</button>}</div>}
   {canSave&&!saves&&<p className="muted">لحفظ الأوراق في هذا المجلد يلزم برنامج الملفات 1.5 على جهاز المكتب.</p>}
   {saves&&<p className="muted">تُحفظ الأوراق أيضاً في مجلدي «{PAPER.bundle}» و«{PAPER.claim}» داخل هذا المجلد.</p>}
   {!preview&&folderPapers.ui}
   {failed.length>0&&<ul className="muted">{failed.map(f=><li key={f.name}>{f.name}: {f.reason}</li>)}</ul>}
  </>}
  {preview&&<WordPreview items={preview} onClose={()=>setPreview(null)} onPrinted={list=>void markPrinted(list).catch(()=>{})} onFinal={saves?list=>void save(list):undefined} extra={folderPapers.ui} folders={saves?`عند التنزيل أو الطباعة تُحفظ الأوراق أيضاً في مجلد «${folder.name}»، داخل «حافظة» و«صحيفة دعوى». أو احفظها هناك وحدها بزر «حفظ في مجلد التسليم فقط».`:undefined}/>}
 </div>;
}

/**
 * «استكشاف» (owner, 23 November 2026: «let's add a section for exploring files»): the four folders browsed as on the
 * office computer, every sub-folder included, here or from another branch: a folder at a time with its path above it,
 * folders first, then files with their date and size; a file opens in the viewer or downloads, and a folder's files
 * download as one zip. Nothing is changed from here.
 */
function ExplorerTab({store,ready}:{store:Store;ready:(k:RootKey)=>boolean}){
 const [at,setAt]=useKeptState<{root:RootKey|null;dir:string[]}>('files-explore-at',{root:null,dir:[]});
 const [got,setGot]=useState<{key:string;entries:Entry[];error:string}|null>(null),[q,setQ]=useState(''),[sort,setSort]=useState<'name'|'date'>('name'),[zipping,setZipping]=useState('');
 const key=at.root?at.root+'/'+at.dir.join('/'):'';
 useEffect(()=>{if(!at.root)return;let live=true;
  store.list(at.root,at.dir).then(e=>{if(live)setGot({key:at.root+'/'+at.dir.join('/'),entries:e,error:''})}).catch(e=>{if(live)setGot({key:at.root+'/'+at.dir.join('/'),entries:[],error:(e as Error).message})});
  return()=>{live=false}},[store,at]);
 const go=(root:RootKey|null,dir:string[]=[])=>{setAt({root,dir});setQ('')};
 const loading=!!at.root&&got?.key!==key;
 const list=(got?.key===key?got.entries:[]).filter(e=>!e.name.startsWith('.')&&(!q.trim()||normalizeSearch(e.name).includes(normalizeSearch(q))));
 const byName=(a:Entry,b:Entry)=>a.name.localeCompare(b.name,'ar',{numeric:true});
 const folders=list.filter(e=>e.kind==='dir').sort(byName),files=list.filter(e=>e.kind==='file').sort(sort==='name'?byName:(a,b)=>b.modified-a.modified);
 const item=(e:Entry):FileItem=>({name:e.name,size:e.size,modified:e.modified,root:at.root!,dir:at.dir});
 async function zipAll(){if(!at.root||!files.length)return;setZipping('…');try{await zipDownload(store,files.map(item),at.dir[at.dir.length-1]||ROOTS[at.root].label,n=>setZipping(`${n} من ${files.length}`))}catch(e){toast.error('تعذر التنزيل: '+(e as Error).message)}finally{setZipping('')}}
 const desk=useFilesDesk(),phone=usePhone(),[view,setView]=useState<Entry|null>(null);
 if(desk){const here=at.dir.at(-1)||(at.root?ROOTS[at.root].label:''),shown=view&&files.find(e=>e.name===view.name)&&at.root?item(view):null,step=(root:RootKey|null,dir:string[]=[])=>{setView(null);go(root,dir)},up=()=>at.dir.length?step(at.root,at.dir.slice(0,-1)):step(null);
  // On a phone the folder's files stand in the list too: its own page opens only for a file.
  const inside=phone?files.map(e=><ListRow key={'f'+e.name} on={false} title={<bdi>{e.name}</bdi>} sub={size(e.size)} side={e.modified?formatDate(new Date(e.modified).toISOString().slice(0,10)):''} onOpen={()=>setView(e)}/>):null;
  return <FilesFrame title="استكشاف" open={!!at.root&&(!phone||!!shown)} onRest={()=>step(null)} rest={null} hint="اختر مجلداً من القائمة لتتصفحه بكل مجلداته الفرعية." find={at.root?{value:q,set:setQ,label:'بحث في هذا المجلد',placeholder:'بحث في «'+here+'»'}:undefined}
   note={at.root&&<nav className="dk-path" aria-label="المسار"><button type="button" onClick={()=>step(null)}>كل المجلدات</button>{[ROOTS[at.root].label,...at.dir].map((d,i,l)=><span key={i}><ChevronLeft size={12} aria-hidden/>{i===l.length-1?<b><bdi>{d}</bdi></b>:<button type="button" onClick={()=>step(at.root,at.dir.slice(0,i))}><bdi>{d}</bdi></button>}</span>)}</nav>}
   list={!at.root?<ul aria-label="المجلدات">{ROOT_KEYS.map(k=><ListRow key={k} on={false} title={ROOTS[k].label} sub={ready(k)?store.label(k):'لم يُحدد'} onOpen={()=>{if(ready(k))step(k)}}/>)}</ul>
    :<ul aria-label={'مجلدات '+here}><li className="dk-up"><button type="button" onClick={up}><ArrowUp size={15} aria-hidden/>{at.dir.length?'إلى المجلد الأعلى':'كل المجلدات'}</button></li>{folders.map(e=><ListRow key={'d'+e.name} on={false} title={<><FolderOpen size={15} aria-hidden/><bdi>{e.name}</bdi></>} onOpen={()=>step(at.root,[...at.dir,e.name])}/>)}{inside}</ul>}>
   {at.root&&<FolderPane onBack={()=>setView(null)} line={<span>{[ROOTS[at.root].label,...at.dir.slice(0,-1)].filter(d=>d!==here).join(' ‹ ')||'استكشاف'}</span>} title={<bdi>{here}</bdi>} sub={loading?'جارٍ قراءة المجلد…':[folders.length?`${folders.length} مجلد`:'',filesAr(files.length)].filter(Boolean).join(' · ')}
     acts={<><button type="button" className="dk-btn" onClick={()=>setSort(sort==='name'?'date':'name')} title="ترتيب الملفات"><ArrowDownWideNarrow size={16} aria-hidden/>{sort==='name'?'بالاسم':'الأحدث أولاً'}</button>
      {canDownload()&&files.length>0&&<button type="button" className="dk-btn" disabled={!!zipping} onClick={()=>void zipAll()}>{zipping?<LoaderCircle className="spin" size={16}/>:<FolderDown size={16} aria-hidden/>}{zipping?`جارٍ التجهيز ${zipping}`:`تنزيل المجلد (${files.length})`}</button>}</>}
     view={shown&&<FileView store={store} file={shown} onClose={()=>setView(null)}/>}>
    {loading?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ قراءة المجلد…</p>:got?.error?<p className="notice" role="alert">{got.error}</p>
    :<FileRows label={'محتوى '+here} empty={q?'لا ملف بهذا الاسم. جرّب جزءاً آخر منه.':folders.length?'لا ملفات في هذا المجلد نفسه؛ مجلداته في القائمة.':'المجلد فارغ.'} rows={files.map(e=>({key:e.name,name:e.name,sub:size(e.size),when:e.modified?formatDate(new Date(e.modified).toISOString().slice(0,10)):'—',on:view?.name===e.name,onOpen:()=>setView(e),
      tools:canDownload()?<button type="button" className="dk-ic" aria-label={'تنزيل '+e.name} title="تنزيل" onClick={()=>{saveFile(store,item(e)).catch(x=>toast.error('تعذر التنزيل: '+(x as Error).message))}}><Download size={15}/></button>:undefined}))}/>}</FolderPane>}
  </FilesFrame>}
 if(!at.root)return <div className="file-explore">
  <p className="subtitle">اختر مجلداً لتتصفحه بكل مجلداته الفرعية.</p>
  <ul className="explore-roots" aria-label="المجلدات">{ROOT_KEYS.map(k=><li key={k}><button type="button" className="explore-root" disabled={!ready(k)} onClick={()=>go(k)}><FolderOpen size={22} aria-hidden/><b>{ROOTS[k].label}</b><small>{ready(k)?store.label(k):'لم يُحدد'}</small></button></li>)}</ul></div>;
 return <div className="file-explore">
  <nav className="explore-path" aria-label="المسار"><button type="button" className="text-link" onClick={()=>go(null)}>كل المجلدات</button>
   <ChevronLeft size={13} aria-hidden/><button type="button" className="text-link" onClick={()=>go(at.root)}>{ROOTS[at.root].label}</button>
   {at.dir.map((d,i)=><span key={i} className="explore-step"><ChevronLeft size={13} aria-hidden/>{i===at.dir.length-1?<b><bdi>{d}</bdi></b>:<button type="button" className="text-link" onClick={()=>go(at.root,at.dir.slice(0,i+1))}><bdi>{d}</bdi></button>}</span>)}</nav>
  <div className="explore-bar"><label className="field"><span>بحث في هذا المجلد</span><input value={q} onChange={e=>setQ(e.target.value)} placeholder="جزء من اسم ملف أو مجلد"/></label>
   <button type="button" className="btn" onClick={()=>setSort(sort==='name'?'date':'name')} title="ترتيب الملفات"><ArrowDownWideNarrow size={14}/> {sort==='name'?'بالاسم':'الأحدث أولاً'}</button>
   {canDownload()&&files.length>0&&<button type="button" className="btn" disabled={!!zipping} onClick={()=>void zipAll()}>{zipping?<LoaderCircle className="spin" size={14}/>:<FolderDown size={14}/>} {zipping?`جارٍ التجهيز ${zipping}`:`تنزيل ملفات هذا المجلد (${files.length})`}</button>}
   {!loading&&<span className="muted">{[folders.length?`${folders.length} مجلد`:'',filesAr(files.length)].filter(Boolean).join(' · ')}</span>}</div>
  {loading?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ قراءة المجلد…</p>
  :got?.error?<p className="notice" role="alert">{got.error}</p>
  :!folders.length&&!files.length?<Empty title={q?'لا شيء بهذا الاسم':'المجلد فارغ'} text={q?'جرّب جزءاً آخر من الاسم.':'لا ملفات ولا مجلدات فرعية هنا.'}/>
  :<ul className="story-list explore-list" aria-label={'محتوى '+(at.dir[at.dir.length-1]||ROOTS[at.root].label)}>
    {folders.map(e=><li key={'d'+e.name}><button type="button" className="story-row explore-row e-grey" onClick={()=>go(at.root,[...at.dir,e.name])}><span className="story-name"><FolderOpen size={15} aria-hidden/><b><bdi>{e.name}</bdi></b></span><span className="muted">مجلد</span><span/><span/></button></li>)}
    {files.map(e=><li key={'f'+e.name}><div className="story-row explore-row e-green"><span className="story-name"><button type="button" className="text-link" onClick={()=>{openFile(store,item(e)).catch(x=>toast.error('تعذر فتح الملف: '+(x as Error).message))}}><FileText size={14} aria-hidden/> <bdi>{e.name}</bdi></button></span>
     <span className="story-num">{e.modified?formatDate(new Date(e.modified).toISOString().slice(0,10)):'—'}</span><span className="muted">{size(e.size)}</span>
     <span className="row-actions">{canDownload()&&<button type="button" className="icon-btn" aria-label={'تنزيل '+e.name} title="تنزيل" onClick={()=>{saveFile(store,item(e)).catch(x=>toast.error('تعذر التنزيل: '+(x as Error).message))}}><Download size={14}/></button>}</span></div></li>)}
   </ul>}
 </div>;
}

/** Files downloaded as one zip named `zipName`, `onStep` told each file as it is read. */
async function zipDownload(store:Store,files:FileItem[],zipName:string,onStep:(n:number)=>void){
 requireDownload();
 const PizZip=(await import('pizzip')).default,zip=new PizZip();let n=0;
 for(const x of files){onStep(++n);
  // The same name in both of the case's folders (Al Jasim's and Wafi's): both kept.
  let name=x.name;for(let i=2;zip.file(name);i++)name=x.name.replace(/(\.[a-z0-9]{2,5})?$/i,e=>` (${i})${e}`);
  zip.file(name,new Uint8Array(await (await readFile(store,x)).arrayBuffer()),{binary:true})}
 saveBlob(zip.generate({type:'blob',mimeType:'application/zip',compression:'STORE',encodeFileName:zipFileName as never/* its types say Buffer; a byte string is what it reads */}),zipName+'.zip');
}
/**
 * An opened case folder: each file on one line with its date and size and whether its name ends with the code, opened,
 * downloaded or renamed from there (owner, 15 November 2026: «make use of this space by adding useful functions»); the
 * names that do not end with the code put right at once, and the whole folder downloaded as one zip.
 */
function CaseFolder({folder,also=[],store,canRename,onRenamed,frame}:{folder:Folder;also?:string[];store:Store;canRename:boolean;onRenamed:(from:string,to:string)=>void;/** In the new look: its head, beside the list. */frame?:{onBack:()=>void;line:ReactNode;title:ReactNode;sub:ReactNode;caseId?:string}}){
 const [view,setView]=useState(''),[place,setPlace]=useState<''|'jasim'|'wafi'>('');
 const [editing,setEditing]=useState<{name:string;value:string}|null>(null),[busy,setBusy]=useState(''),[slot,setSlot]=useState<Element|null>(null);
 // The folder's buttons sit at the end of its own line, above.
 useLayoutEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the place on the page exists only once it is drawn
  setSlot(document.querySelector(`.folder-tools-slot[data-slot="${CSS.escape(folder.name)}"]`))},[folder.name]);
 // A name ending with the case's Wafi code («و658») is in order in its Al Jasim folder.
 const files=folder.files||[],both=files.some(x=>placeOf(x)==='wafi'),misnamed=files.filter(x=>x.root==='cases'&&!endsWithCode(x.name,folder.name,also));
 async function rename(x:FileItem,value:string){const to=typedName(x.name,value);if(!to){toast.error('اكتب اسماً للملف.');return}
  if(to===x.name){setEditing(null);return}
  setBusy(x.name);try{const got=await store.rename!('cases',x.dir,x.name,to);onRenamed(x.name,got);setView(v=>v===[x.root,...x.dir,x.name].join('/')?[x.root,...x.dir,got].join('/'):v);setEditing(null);toast.success('أُعيدت تسمية الملف.')}catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 async function fixAll(){setBusy('*');let done=0;const failed:string[]=[];
  const got=await runBatch(store,misnamed.map(x=>({kind:'rename' as const,root:'cases' as const,dir:x.dir,from:x.name,to:suggestName(x.name,folder.name)})));
  got.forEach((r,i)=>{const x=misnamed[i];if(r.ok&&r.name){onRenamed(x.name,r.name);done++}else failed.push(`${x.name}: ${r.error}`)});
  setBusy('');if(done)toast.success(done===1?'صُحح اسم ملف واحد.':done===2?'صُحح اسما ملفين.':`صُححت أسماء ${filesAr(done)}.`);if(failed.length)toast.error(failed.join(' · '))}
 async function downloadAll(){setBusy('zip');try{await zipDownload(store,files,folder.name,n=>setBusy(`zip:${n}`))}catch(e){toast.error('تعذر تنزيل المجلد: '+(e as Error).message)}finally{setBusy('')}}
 const open=(x:FileItem)=>{openFile(store,x).catch(e=>toast.error('تعذر فتح الملف: '+(e as Error).message))};
 const rework=(x:FileItem)=>setEditing({name:x.name,value:(x.root!=='cases'||endsWithCode(x.name,folder.name,also)?x.name:suggestName(x.name,folder.name)).replace(/\.[a-z0-9]{2,5}$/i,'')});
 const btn=frame?'dk-btn':'btn';
 const fixB=canRename&&misnamed.length>0&&<button type="button" className={btn} disabled={!!busy} onClick={()=>void fixAll()} title="ينقل الكود إلى آخر كل اسم لا ينتهي به">{busy==='*'?<LoaderCircle className="spin" size={14}/>:<Wand2 size={14}/>} إصلاح الأسماء ({misnamed.length})</button>;
 const zipB=canDownload()&&files.length>0&&<button type="button" className={btn} disabled={!!busy} onClick={()=>void downloadAll()}>{busy.startsWith('zip')?<LoaderCircle className="spin" size={14}/>:<FolderDown size={14}/>} {busy.startsWith('zip:')?`جارٍ التجهيز ${busy.slice(4)} من ${files.length}…`:`تنزيل المجلد (${files.length})`}</button>;
 const nameForm=(x:FileItem)=><form className="case-file-rename" onSubmit={e=>{e.preventDefault();void rename(x,editing!.value)}}><input aria-label={'الاسم الجديد لـ '+x.name} value={editing!.value} onChange={e=>setEditing({name:x.name,value:e.target.value})} autoFocus disabled={busy===x.name}/>
      <button type="submit" className="icon-btn" aria-label="حفظ الاسم" title="حفظ الاسم" disabled={busy===x.name}>{busy===x.name?<LoaderCircle className="spin" size={14}/>:<Check size={15}/>}</button><button type="button" className="icon-btn" aria-label="إلغاء" title="إلغاء" onClick={()=>setEditing(null)}><X size={15}/></button></form>;
 if(frame){const id=(x:FileItem)=>[x.root,...x.dir,x.name].join('/'),shown=files.filter(x=>!place||(placeOf(x)==='wafi')===(place==='wafi')),at=files.find(x=>id(x)===view),wafis=files.filter(x=>placeOf(x)==='wafi').length,tab=(key:typeof place,label:string,count:number)=>({key,label,count,on:place===key,onPick:()=>setPlace(key)});
  return <FolderPane onBack={frame.onBack} line={frame.line} title={frame.title} sub={frame.sub} tabs={both?[tab('','الكل',files.length),tab('jasim',PLACE.jasim,files.length-wafis),tab('wafi',PLACE.wafi,wafis)]:undefined}
   acts={<>{frame.caseId&&<button type="button" className="dk-btn" onClick={()=>requestOpen({type:'case',id:frame.caseId!})}><Scale size={16} aria-hidden/>فتح القضية</button>}{fixB}{zipB}</>} view={at&&<FileView store={store} file={at} onClose={()=>setView('')} tools={canRename&&at.root==='cases'&&<button type="button" className="dk-ic" aria-label="إعادة تسمية" title="إعادة تسمية" disabled={!!busy} onClick={()=>rework(at)}><PencilLine size={16}/></button>}/>}>
   <FileRows label={'ملفات '+folder.name} empty="لا ملفات في هذا المجلد." rows={shown.map(x=>{const own=x.root==='cases',ok=!own||endsWithCode(x.name,folder.name,also);return {key:id(x),name:x.name,warn:!ok,on:id(x)===view,when:x.modified?formatDate(new Date(x.modified).toISOString().slice(0,10)):'—',onOpen:()=>setView(id(x)),
    sub:<>{both&&<><PlaceTag file={x}/> </>}{[ok?'':'الاسم لا ينتهي بالكود',size(x.size)].filter(Boolean).join(' · ')}</>,edit:own&&editing?.name===x.name?nameForm(x):undefined,
    tools:<>{canDownload()&&<button type="button" className="dk-ic" aria-label={'تنزيل '+x.name} title="تنزيل" onClick={()=>{saveFile(store,x).catch(e=>toast.error('تعذر تنزيل الملف: '+(e as Error).message))}}><Download size={15}/></button>}
     {canRename&&own&&<button type="button" className="dk-ic" aria-label={'إعادة تسمية '+x.name} title="إعادة تسمية" disabled={!!busy} onClick={()=>rework(x)}><PencilLine size={15}/></button>}</>}})}/></FolderPane>}
 return <div className="case-folder-open">
  {slot&&createPortal(<span className="case-folder-tools">
   {fixB}{zipB}
  </span>,slot)}
  {!files.length?<p className="day-empty">لا ملفات في هذا المجلد.</p>:<ul className="story-list case-files" aria-label={'ملفات '+folder.name}>{files.map(x=>{const own=x.root==='cases',ok=!own||endsWithCode(x.name,folder.name,also),edit=own&&editing?.name===x.name;
   return <li key={[x.root,...x.dir,x.name].join('/')}><div className={'story-row e-'+(ok?'green':'amber')}>
    <span className="story-name">{edit?nameForm(x)
     :<button type="button" className="text-link" onClick={()=>open(x)} title="فتح"><FileText size={14} aria-hidden/> <bdi>{x.name}</bdi></button>}</span>
    <span className="story-num">{x.modified?formatDate(new Date(x.modified).toISOString().slice(0,10)):'—'}</span>
    <span className="muted">{size(x.size)}</span>
    <span className={'line-story'+(ok?'':' file-misnamed')}>{both&&<PlaceTag file={x}/>}{!own?'':ok?'الاسم ينتهي بالكود':'لا ينتهي بالكود'}</span>
    <span className="row-actions">
     <button type="button" className="icon-btn" aria-label={'فتح '+x.name} title="فتح" onClick={()=>open(x)}><ExternalLink size={15}/></button>
     {canDownload()&&<button type="button" className="icon-btn" aria-label={'تنزيل '+x.name} title="تنزيل" onClick={()=>{saveFile(store,x).catch(e=>toast.error('تعذر تنزيل الملف: '+(e as Error).message))}}><Download size={15}/></button>}
     {canRename&&own&&<button type="button" className="icon-btn" aria-label={'إعادة تسمية '+x.name} title="إعادة تسمية" disabled={!!busy} onClick={()=>rework(x)}><PencilLine size={15}/></button>}
    </span></div></li>})}</ul>}
 </div>;
}

/** «أوامر الأداء»: a folder per company, each with how many orders it holds and when the newest came. */
function OrdersTab({store,canPrint,canRename,onHold}:{store:Store;canPrint:boolean;canRename:boolean;onHold:(on:boolean)=>void}){
 // A payment order renamed in its company's folder (owner, 23 November 2026: «add renaming … in awamer al adaa»).
 const [naming,setNaming]=useState<{folder:string;name:string;value:string}|null>(null),[renaming,setRenaming]=useState(false);
 async function rename(f:Folder,x:FileItem,value:string){const to=typedName(x.name,value);if(!to){toast.error('اكتب اسماً للملف.');return}
  if(to===x.name){setNaming(null);return}
  setRenaming(true);try{const got=await store.rename!('orders',x.dir,x.name,to);
   setFolders(fs=>fs&&fs.map(g=>g.name!==f.name?g:{...g,files:(g.files||[]).map(y=>y.name===x.name?{...y,name:got}:y)}));setView(v=>v===x.name?got:v);setNaming(null);toast.success('أُعيدت تسمية الملف.')}
  catch(e){toast.error((e as Error).message)}finally{setRenaming(false)}}
 const [folders,setFolders]=useState<Folder[]|null>(null),[open,setOpen]=useKeptState('files-orders-open',''),[now]=useState(()=>Date.now());
 const [busy,setBusy]=useState<{folder:string;what:string}|null>(null),[printing,setPrinting]=useKeptState('files-orders-printing','');
 // The open folder and its printing are kept if the page is drawn again; newer lists from the office change the numbers
 // in place (owner, 2 December 2026: «if numbers have change then only change those numbers rather than a full blown
 // reload»). Only a file being renamed holds them back.
 useEffect(()=>{onHold(!!naming);return()=>onHold(false)},[naming,onHold]);
 async function download(f:Folder){const files=f.files||[];setBusy({folder:f.name,what:'…'});try{await zipDownload(store,files,f.name,n=>setBusy({folder:f.name,what:`${n} من ${files.length}`}))}catch(e){toast.error('تعذر تنزيل المجلد: '+(e as Error).message)}finally{setBusy(null)}}
 useEffect(()=>{let live=true;folderSummaries(store,'orders',undefined,true).then(f=>{if(live)setFolders(f.sort((a,b)=>b.count-a.count))}).catch(e=>{if(live)setFolders([]);toast.error((e as Error).message)});return()=>{live=false}},[store]);
 // Each file's delivery recorded from the folder its order's PDF is in, oldest folders first (a later folder of orders
 // scanned again leaves the delivery they came in), where none is recorded yet (owner, 24 November 2026: the deliveries
 // as sections of التحصيل).
 useEffect(()=>{if(!folders?.length||!canRename)return;let live=true;void (async()=>{
  const records=await (collectionFiles??=departmentPages<CollectionRecord>('collections','records_page').then(r=>r.filter(x=>x.kind==='file'&&!x.archived))).catch(()=>null);
  if(!records||!live)return;
  const byAuto=new Map<string,CollectionRecord>();
  for(const r of records)if(!r.delivery)for(const a of [r.payload.orderAuto,r.payload.fileAutoNumber])if(/^\d{9}$/.test(String(a||'').trim()))byAuto.set(String(a).trim(),r);
  let set=0;
  for(const f of [...folders].sort((a,b)=>(a.latest||0)-(b.latest||0))){
   const ids=[...new Set((f.files||[]).filter(x=>/\.pdf$/i.test(x.name)).flatMap(x=>x.name.match(/(?<!\d)\d{9}(?!\d)/g)||[]).map(a=>byAuto.get(a)).filter((r):r is CollectionRecord=>!!r).map(r=>r.id))];
   if(!ids.length)continue;
   for(const a of byAuto.keys())if(ids.includes(byAuto.get(a)!.id))byAuto.delete(a);
   set+=await setDelivery(ids,f.name).catch(()=>0);
  }
  if(set&&live){collectionFiles=null;toast.message(`سُجّل التسليم لـ ${set} من ملفات التحصيل.`,{id:'deliveries'})}
 })();return()=>{live=false}},[folders,canRename]);
 const desk=useFilesDesk(),[view,setView]=useState('');
 if(!folders)return <Reading title="أوامر الأداء">جارٍ قراءة أوامر الأداء…</Reading>;
 const total=folders.reduce((n,f)=>n+f.count,0),most=Math.max(1,...folders.map(f=>f.count)),tones=['brand','blue','amber','green'] as const,top=folders.slice(0,4),week=now-7*86400000;
 const recent=folders.reduce((n,f)=>n+(f.files||[]).filter(x=>x.modified>=week).length,0);
 const summary=<PulseStrip label="ملخص أوامر الأداء">
   <PulseTile icon={<Building2 size={16} aria-hidden/>} title="أوامر الأداء" value={total} sub={`من ${folders.length} شركة`} parts={[...top.map((f,i)=>({label:f.name,value:f.count,tone:tones[i]})),...(folders.length>4?[{label:'الباقي',value:total-top.reduce((n,f)=>n+f.count,0),tone:'grey' as const}]:[])]}/>
   <PulseTile title="الوارد حديثاً" sub="آخر سبعة أيام" value={recent} parts={[{label:'هذا الأسبوع',value:recent,tone:'amber'},{label:'قبل ذلك',value:total-recent,tone:'grey'}]}/>
  </PulseStrip>;
 const nameForm=(f:Folder,x:FileItem,at:{folder:string;name:string;value:string})=><form className="case-file-rename" onSubmit={e=>{e.preventDefault();void rename(f,x,at.value)}}><input aria-label={'الاسم الجديد لـ '+x.name} value={at.value} onChange={e=>setNaming({...at,value:e.target.value})} autoFocus disabled={!!renaming}/>
      <button type="submit" className="icon-btn" aria-label="حفظ الاسم" disabled={!!renaming}>{renaming?<LoaderCircle className="spin" size={14}/>:<Check size={14}/>}</button><button type="button" className="icon-btn" aria-label="إلغاء" disabled={!!renaming} onClick={()=>setNaming(null)}><X size={14}/></button></form>;
 const zipOf=(f:Folder)=>{const mine=busy?.folder===f.name;return canDownload()&&f.count>0&&<button type="button" className={desk?'dk-btn':'btn'} disabled={!!busy} onClick={()=>void download(f)} title={'تنزيل ملفات '+f.name+' في ملف مضغوط واحد'}>{mine?<LoaderCircle className="spin" size={14}/>:<FolderDown size={14}/>} {mine?`جارٍ التجهيز ${busy!.what}`:`تنزيل (${f.count})`}</button>};
 const startNaming=(f:Folder,x:FileItem)=>setNaming({folder:f.name,name:x.name,value:x.name.replace(/\.[^.]+$/,'')});
 if(desk){const f=folders.find(x=>x.name===open),files=f?.files||[],at=files.find(x=>x.name===view),week7=files.filter(x=>x.modified>=week).length,pickFolder=(name:string)=>{setOpen(name);setView('');if(printing!==name)setPrinting('')};
  return <FilesFrame title="أوامر الأداء" count={total} open={!!f} onRest={()=>pickFolder('')} rest={summary} hint="اختر شركة من القائمة لعرض أوامرها."
   list={!folders.length?<p className="dk-none">لا شركات بعد. تُنشأ مجلدات الشركات عند حفظ أول أمر أداء لكل شركة من الوارد.</p>:<ul aria-label="شركات أوامر الأداء">{folders.map(x=><ListRow key={x.name} on={open===x.name} label={'ملفات '+x.name} title={<bdi>{x.name}</bdi>} sub={x.latest?'آخر ملف '+formatDate(new Date(x.latest).toISOString().slice(0,10)):'—'} side={filesAr(x.count)} onOpen={()=>pickFolder(x.name)}/>)}</ul>}>
   {f&&<FolderPane onBack={()=>pickFolder('')} line={<span>أوامر الأداء · {filesAr(f.count)}{week7?' · هذا الأسبوع: '+week7:''}</span>} title={<bdi>{f.name}</bdi>} acts={<>{canPrint&&f.count>0&&<button type="button" className={'dk-btn'+(printing===f.name?' solid':'')} aria-expanded={printing===f.name} onClick={()=>setPrinting(printing===f.name?'':f.name)}><Printer size={16} aria-hidden/>الحافظة والصحيفة</button>}{zipOf(f)}</>}
    view={at&&<FileView store={store} file={at} onClose={()=>setView('')} tools={canRename&&<button type="button" className="dk-ic" aria-label="إعادة تسمية" title="إعادة تسمية" disabled={renaming} onClick={()=>startNaming(f,at)}><PencilLine size={16}/></button>}/>}>
    {printing===f.name&&<FolderPapers folder={f} store={store} canSave={canRename} onClose={()=>setPrinting('')}/>}
    <SubFolders store={store} dir={[f.name]}/>
    <FileRows label={'ملفات '+f.name} empty="لا ملفات في هذا المجلد." rows={files.map(x=>({key:x.name,name:x.name,sub:size(x.size),on:x.name===view,when:formatDate(new Date(x.modified).toISOString().slice(0,10)),onOpen:()=>setView(x.name),
     edit:naming?.name===x.name&&naming.folder===f.name?nameForm(f,x,naming):undefined,tools:<>{canDownload()&&<button type="button" className="dk-ic" aria-label={'تنزيل '+x.name} title="تنزيل" onClick={()=>{saveFile(store,x).catch(e=>toast.error('تعذر تنزيل الملف: '+(e as Error).message))}}><Download size={15}/></button>}
      {canRename&&<button type="button" className="dk-ic" aria-label={'إعادة تسمية '+x.name} title="إعادة تسمية" disabled={renaming} onClick={()=>startNaming(f,x)}><PencilLine size={15}/></button>}</>}))}/></FolderPane>}
  </FilesFrame>}
 return <>
  {summary}
  {!folders.length?<Empty title="لا شركات بعد" text="تُنشأ مجلدات الشركات عند حفظ أول أمر أداء لكل شركة من الوارد."/>:<ul className="story-list order-folders" aria-label="شركات أوامر الأداء"><li className="story-head" aria-hidden><span>الشركة</span><span>الملفات</span><span>آخر ملف</span><span>باختصار</span><span/></li>
   {folders.map(f=>{const toggle=()=>setOpen(open===f.name?'':f.name),week7=(f.files||[]).filter(x=>x.modified>=week).length;return <li key={f.name}>
    {/* Each company's folder downloaded whole, and its files' bundles and claims printed, from its own line (owner, 19 November 2026). */}
    <div className={'story-row folder-line e-'+(f.count?'green':'grey')+(open===f.name||printing===f.name?' on':'')} onClick={toggle}>
    <span className="story-name"><button type="button" className="folder-toggle" aria-expanded={open===f.name} aria-label={'ملفات '+f.name} onClick={e=>{e.stopPropagation();toggle()}}><Building2 size={14} aria-hidden/><b><bdi>{f.name}</bdi></b></button></span>
    <span className="line-meter m-grey"><i aria-hidden><s className="t-brand" style={{width:f.count/most*100+'%'}}/></i><b>{f.count}</b></span>
    <span className="story-num">{f.latest?formatDate(new Date(f.latest).toISOString().slice(0,10)):'—'}</span>
    <span className="line-story">{filesAr(f.count)}{week7?' · هذا الأسبوع: '+week7:''}</span>
    <span className="row-actions" onClick={e=>e.stopPropagation()}>
     {zipOf(f)}
     {canPrint&&f.count>0&&<button type="button" className={'btn'+(printing===f.name?' primary':'')} aria-expanded={printing===f.name} onClick={()=>setPrinting(printing===f.name?'':f.name)}><Printer size={14}/> الحافظة والصحيفة</button>}
    </span></div>
    {printing===f.name&&<FolderPapers folder={f} store={store} canSave={canRename} onClose={()=>setPrinting('')}/>}
    {open===f.name&&<SubFolders store={store} dir={[f.name]}/>}
    {open===f.name&&<ul className="file-sublist" aria-label={'ملفات '+f.name}>{(f.files||[]).map(x=><li key={x.name}>{naming?.name===x.name&&naming.folder===f.name
     ?nameForm(f,x,naming)
     :<button type="button" className="text-link" onClick={()=>{openFile(store,x).catch(e=>toast.error('تعذر فتح الملف: '+(e as Error).message))}}><FileText size={13} aria-hidden/> <bdi>{x.name}</bdi></button>}
     <small className="muted">{formatDate(new Date(x.modified).toISOString().slice(0,10))}</small>
     {canRename&&naming?.name!==x.name&&<button type="button" className="icon-btn" aria-label={'إعادة تسمية '+x.name} title="إعادة تسمية" disabled={!!renaming} onClick={()=>startNaming(f,x)}><PencilLine size={13}/></button>}</li>)}</ul>}
   </li>})}</ul>}
 </>;
}

/**
 * The folders inside a delivery's folder («حافظة», «صحيفة دعوى», where its papers are saved), each opened to its files
 * (owner, 25 November 2026: «make see subfolders»).
 */
function SubFolders({store,dir}:{store:Store;dir:string[]}){
 const [subs,setSubs]=useState<string[]|null>(null),[open,setOpen]=useState(''),[files,setFiles]=useState<Record<string,FileItem[]>>({});
 useEffect(()=>{let live=true;foldersIn(store,'orders',dir).then(d=>{if(live)setSubs(d.sort((a,b)=>a.localeCompare(b,'ar')))}).catch(()=>{if(live)setSubs([])});return()=>{live=false}
 // eslint-disable-next-line react-hooks/exhaustive-deps -- the path's text, not a new list each time
 },[store,dir.join('/')]);
 async function toggle(name:string){
  if(open===name){setOpen('');return}
  setOpen(name);
  if(!files[name])setFiles(await filesIn(store,'orders',[...dir,name]).then(list=>({...files,[name]:list})).catch(e=>{toast.error((e as Error).message);return {...files,[name]:[]}}));
 }
 if(!subs?.length)return null;
 return <ul className="file-sublist file-subfolders" aria-label={'مجلدات داخل '+dir.at(-1)}>{subs.map(name=><li key={name}>
  <button type="button" className="text-link" aria-expanded={open===name} onClick={()=>void toggle(name)}>{open===name?<FolderOpen size={13} aria-hidden/>:<FolderTree size={13} aria-hidden/>} <bdi>{name}</bdi>{files[name]&&<small className="muted"> ({files[name].length})</small>}</button>
  {open===name&&(files[name]?<ul className="file-sublist" aria-label={'ملفات '+name}>{files[name].map(x=><li key={x.name}>
   <button type="button" className="text-link" onClick={()=>{openFile(store,x).catch(e=>toast.error('تعذر فتح الملف: '+(e as Error).message))}}><FileText size={13} aria-hidden/> <bdi>{x.name}</bdi></button>
   <small className="muted">{formatDate(new Date(x.modified).toISOString().slice(0,10))}</small></li>)}{!files[name].length&&<li className="muted">لا ملفات</li>}</ul>
   :<p className="day-empty" role="status"><LoaderCircle className="spin" size={13}/> جارٍ القراءة…</p>)}
 </li>)}</ul>;
}
