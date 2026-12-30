'use client';
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {Download,ExternalLink,FileImage,FileSpreadsheet,FileText,FolderOpen,HardDrive,LoaderCircle,PictureInPicture2,RefreshCw,Search,Upload,X} from 'lucide-react';
import {toast} from 'sonner';
import {caseFileRequest,fileRequest,filesRequest} from '@/lib/local-auth';
import {PAPER_TITLE,isSittingPaper,openPaper} from '@/lib/sitting-papers';
import {formatSize,guessCategory,type CaseFile} from '@/lib/case-files';
import {normalizeSearch} from '@/lib/case-browse';
import type {FileItem,Store} from '@/lib/file-room';
import {cachedAccess} from '@/lib/boot-cache';
import {mayDownload} from '@/lib/view-map';
import {floating,fileKey as key} from '@/lib/floating-files';
import PdfPages from './pdf-pages';
import {placeOf,type CasePart,type Home} from '@/lib/case-folders';
import PlaceTag from './place-tag';
import {officeSince} from '@/lib/office-watch';

type State={step:'looking'}|{step:'away';/** Said of the office computer, when one is known. */office?:string}|{step:'found';folders:string[];jasim:Reading;wafi:Reading;files:FileItem[]};
type Reading='reading'|'read'|'missing';
type Kind='pdf'|'image'|'word'|'excel'|'text'|'other';
export type Shown={item:FileItem;kind:Kind;url?:string;blob?:Blob;rows?:string[][];sheets?:string[];sheet?:number;text?:string;error?:string;loading?:boolean;read?:(i:number)=>string[][]};

const kindOf=(name:string):Kind=>/\.pdf$/i.test(name)?'pdf':/\.(png|jpe?g|gif|webp|bmp)$/i.test(name)?'image':/\.docx$/i.test(name)?'word':/\.(xlsx|xlsm|xls|csv)$/i.test(name)?'excel':/\.(txt|log)$/i.test(name)?'text':'other';
const typeOf=(name:string)=>({pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',bmp:'image/bmp'} as Record<string,string>)[(/\.([a-z0-9]+)$/i.exec(name)?.[1]||'').toLowerCase()]||'application/octet-stream';
const iconFor=(name:string)=>{const k=kindOf(name);return k==='image'?FileImage:k==='excel'?FileSpreadsheet:FileText};
const day=(t:number)=>t?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuwait',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(t)):'';
/** A file read whole and made ready to show; its address, when it has one, is let go by whoever shows it. */
export async function readShown(store:Store,item:FileItem,have?:Blob):Promise<Shown>{
 const kind=kindOf(item.name),b=have||await (await import('@/lib/file-room')).readWhole(store,item);
 const next:Shown={item,kind,blob:b};
 if(kind==='pdf'||kind==='image')return {...next,url:URL.createObjectURL(new Blob([b],{type:typeOf(item.name)}))};
 if(kind==='text')return {...next,text:new TextDecoder().decode(await b.slice(0,400_000).arrayBuffer())};
 if(kind==='excel'){const X=await import('xlsx');const wb=X.read(await b.arrayBuffer(),{type:'array'});
  const rows=(i:number)=>(X.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[i]],{header:1,blankrows:false,defval:''}) as unknown[][]).slice(0,500).map(r=>r.map(c=>String(c??'')));
  return {...next,sheets:wb.SheetNames,sheet:0,rows:rows(0),read:rows}}
 return next;
}

/**
 * The case's papers, all of them on the office's network share (owner, 7 December 2026: «just remove this old part then
 * and switch it with the current one with all the abilities to see pdfs or any file on the side»): the case's folder in
 * «ملفات القضايا» (its code, or a folder carrying its code or numbers) listed with a search and kinds read from the
 * names, the chosen paper shown beside the list (PDF, pictures, Word, Excel, text), and new papers saved straight into
 * that folder under the office's naming («name code.pdf»). Papers kept in the database before (the old upload area)
 * are offered once to move into the folder, then taken out of the database. Its papers in Wafi's folder stand in the same
 * list, each marked with the place it came from (owner, 23 December 2026: «the cumulative files of both in one window»).
 */
export default function CaseShareFolder({caseId,code,wafi,autoNumber,caseNumber,canEdit,onCount}:{caseId:string;code:string;wafi:string;autoNumber:string;caseNumber:string;canEdit:boolean;onCount?:(n:number)=>void}){
 const [state,setState]=useState<State>({step:'looking'}),[store,setStore]=useState<Store|null>(null),[round,setRound]=useState(0);
 const [shown,setShown]=useState<Shown|null>(null),[query,setQuery]=useState(''),[category,setCategory]=useState('');
 const [adding,setAdding]=useState(''),[dragging,setDragging]=useState(false),[old,setOld]=useState<CaseFile[]>([]),[moving,setMoving]=useState('');
 const picker=useRef<HTMLInputElement>(null);
 useEffect(()=>{let live=true;
  (async()=>{
   const fr=await import('@/lib/file-room');
   const s=await fr.reachFiles((a,d)=>filesRequest(a,d),'cases').catch(()=>null);
   if(!live)return;
   // Not reached from here, or no «الملفات» for this account: the case's own papers alone, as the server allows (lib/case-folders.ts).
   const folders=await import('@/lib/case-folders'),call=<T,>(a:string,d?:Record<string,unknown>)=>filesRequest<T>(a,d);
   const own=s?null:await folders.casePapers(call,caseId).catch(()=>null);
   if(!live)return;const use=s||own?.store;if(!use){
    // An account with «الملفات» and no office computer linked at all is told how to set one up; anyone else, since when it is away.
    const office=!own?undefined:own.on?'جهاز المكتب متصل، لكنه لا يصل إلى مجلد القضايا الآن':own.seen?'جهاز المكتب غير متصل منذ '+officeSince(own.seen):cachedAccess()?.sections.includes('files')?undefined:'جهاز المكتب غير متصل الآن';
    setState({step:'away',office});return}
   setStore(use);
   // Al Jasim's folder and Wafi's, each shown as soon as it is read, in one list (lib/case-folders.ts).
   const {casePart,shareNames}=folders,keys={code,wafi,autoNumber,caseNumber},none:CasePart={folders:[],files:[]};
   // What came so far of each, and whether it is all of it.
   const got:Record<Home,CasePart>={jasim:none,wafi:none},how:Record<Home,Reading>={jasim:'reading',wafi:'reading'};
   const show=()=>{if(!live)return;
    const files=[...got.jasim.files,...got.wafi.files].sort((a,b)=>b.modified-a.modified||a.name.localeCompare(b.name,'ar'));
    setState({step:'found',folders:got.jasim.folders,jasim:how.jasim,wafi:how.wafi,files})};
   show();
   await Promise.all((['jasim','wafi'] as const).map(async h=>{
    try{got[h]=own?await own.part(h):await casePart(use,h,keys,round>0,p=>{got[h]=p;show()});how[h]='read'}catch{how[h]='missing'}
    show()}));
   if(how.jasim==='missing'&&how.wafi==='missing')throw new Error('away');
   if(s&&how.jasim==='read'&&how.wafi==='read')void shareNames(s,call).catch(()=>undefined);
  })().catch(()=>{if(live)setState({step:'away'})});
  return()=>{live=false}},[code,wafi,autoNumber,caseNumber,round,caseId]);
 useEffect(()=>{if(state.step==='found')onCount?.(state.files.length)},[state,onCount]);
 // Papers still kept in the database from the old upload area: only to move them into the folder.
 useEffect(()=>{let live=true;caseFileRequest<{files:CaseFile[]}>('list',{caseId}).then(r=>{if(live)setOld(r.files)}).catch(()=>undefined);return()=>{live=false}},[caseId,round]);
 useEffect(()=>()=>{if(shown?.url)URL.revokeObjectURL(shown.url)},[shown?.url]);

 const files=useMemo(()=>state.step==='found'?state.files:[],[state]);
 const counts=useMemo(()=>{const m=new Map<string,number>();for(const f of files){const c=guessCategory(f.name);m.set(c,(m.get(c)||0)+1)}return m},[files]);
 const list=useMemo(()=>{const q=normalizeSearch(query);return files.filter(f=>(!category||guessCategory(f.name)===category)&&(!q||normalizeSearch(f.name).includes(q)))},[files,category,query]);
 const many=state.step==='found'&&state.folders.length>1,wafiCount=files.filter(f=>placeOf(f)==='wafi').length,both=wafiCount>0;
 // Added into Al Jasim's folder, so not before it is known which one that is.
 const writable=canEdit&&!!store?.writes&&!!store.write&&state.step==='found'&&state.jasim==='read';
 const reading=state.step==='found'&&(state.jasim==='reading'||state.wafi==='reading');
 const target=state.step==='found'&&state.folders[0]?state.folders[0]:code.trim();

 async function open(item:FileItem){
  if(!store)return;const kind=kindOf(item.name);
  setShown({item,kind,loading:true});
  try{const next=await readShown(store,item);
   setShown(v=>v?.item===item?next:v);
  }catch(e){setShown(v=>v?.item===item?{item,kind,error:(e as Error).message}:v)}
 }
 /** In a window of its own, kept over the case while its other sections are filled. */
 function float(item:FileItem){if(!store)return;
  const tabs=document.querySelector('.dk-pane .dk-tabs')?.getBoundingClientRect(),foot=document.querySelector('.dk-strip')?.getBoundingClientRect().height||0;
  floating.open({caseId,item,store,blob:shown&&key(shown.item)===key(item)?shown.blob:undefined},tabs&&{top:tabs.bottom,foot})}
 async function save(item:FileItem){if(!store)return;try{await (await import('@/lib/file-room')).saveFile(store,item)}catch(e){toast.error('تعذر تنزيل الملف: '+(e as Error).message)}}
 /** A name not yet in the folder: «name code.pdf», then «name code (2).pdf». */
 async function freeName(name:string,taken:Set<string>){
  const fr=await import('@/lib/file-room');
  const base=fr.endsWithCode(name,code)||!code?fr.safeName(name.replace(/\.[a-z0-9]{2,5}$/i,''))+(name.match(/\.[a-z0-9]{2,5}$/i)?.[0]||''):fr.suggestName(name,code);
  const e=base.match(/\.[a-z0-9]{2,5}$/i)?.[0]||'',stem=base.slice(0,base.length-e.length);
  let n=base;for(let i=2;taken.has(n.toLowerCase());i++)n=`${stem} (${i})${e}`;
  taken.add(n.toLowerCase());return n;
 }
 async function add(chosen:File[]|FileList){
  const all=Array.from(chosen).filter(f=>f.size>0);if(!all.length||!store?.write||adding)return;
  if(!target){toast.error('لا يوجد كود للقضية لتسمية مجلدها.');return}
  const taken=new Set(files.filter(f=>f.root==='cases'&&f.dir.join('/')===target).map(f=>f.name.toLowerCase()));let ok=0;const failed:string[]=[];
  for(const f of all){setAdding(f.name);
   try{const name=await freeName(f.name,taken);const r=await store.write('cases',[target],name,f,false);if(r.written)ok++;else failed.push(f.name)}
   catch(e){failed.push(f.name+' ('+(e as Error).message+')')}}
  setAdding('');
  if(ok)toast.success(ok===1?`حُفظ الملف في «ملفات القضايا / ${target}»`:`حُفظت ${ok} ملفات في «ملفات القضايا / ${target}»`);
  if(failed.length)toast.error('لم تُحفظ: '+failed.join('، '));
  setRound(r=>r+1);
 }
 async function moveOld(old:CaseFile[]){
  if(!store?.write||moving||!target)return;
  const taken=new Set(files.filter(f=>f.root==='cases'&&f.dir.join('/')===target).map(f=>f.name.toLowerCase()));let ok=0;
  for(const f of old){setMoving(f.title||f.name);
   try{const r=await fileRequest('case_download',{id:f.id});if(!r.url)throw new Error('لا رابط');
    const res=await fetch(r.url);if(!res.ok)throw new Error('تعذر تنزيله');const blob=await res.blob();
    if(blob.size!==f.size)throw new Error('لم يصل كاملاً');
    const e=f.name.match(/\.[a-z0-9]{2,5}$/i)?.[0]||'',name=await freeName((f.title||f.name.replace(/\.[a-z0-9]{2,5}$/i,''))+e,taken);
    const w=await store.write('cases',[target],name,blob,false);if(!w.written)throw new Error('لم يُكتب');
    await fileRequest('case_delete',{id:f.id});ok++;
   }catch(e){toast.error(`لم يُنقل «${f.title||f.name}»: ${(e as Error).message}`);break}}
  setMoving('');if(ok)toast.success(`نُقل ${ok} من ${old.length} إلى «ملفات القضايا / ${target}»`);setRound(r=>r+1);
 }

 // What a lawyer photographed in court stands apart from what the old upload area left behind.
 const papers=old.filter(isSittingPaper),kept=old.filter(f=>!isSittingPaper(f));
 const mover=(list:CaseFile[])=><button type="button" className="btn" disabled={!!moving} onClick={()=>void moveOld(list)}>{moving?<><LoaderCircle className="spin" size={15}/> <bdi>{moving}</bdi></>:'نقلها إلى مجلد القضية'}</button>;
 return <section className={'share-folder case-docs'+(dragging?' over':'')} aria-label="مستندات القضية على شبكة المكتب"
  onDragOver={writable?e=>{e.preventDefault();setDragging(true)}:undefined} onDragLeave={writable?e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragging(false)}:undefined}
  onDrop={writable?e=>{e.preventDefault();setDragging(false);if(e.dataTransfer.files.length)void add(e.dataTransfer.files)}:undefined}>
  <header className="share-folder-head"><HardDrive size={17} aria-hidden/><div><b>مستندات القضية</b>
   <small>{state.step==='looking'?'جارٍ البحث في «ملفات القضايا»…':state.step==='away'?(state.office||'لا يصل هذا الجهاز إلى مجلدات المكتب الآن'):<>{state.folders.length?<bdi>ملفات القضايا / {state.folders.join('، ')}</bdi>:state.jasim==='reading'?'جارٍ قراءة مجلد الجاسم…':state.jasim==='missing'?'تعذرت قراءة مجلد الجاسم':`لا يوجد بعد مجلد باسم الكود ${code||'—'} في «ملفات القضايا»`} · {files.length} {files.length===1?'ملف':'ملفات'}{wafiCount>0&&<> ({files.length-wafiCount} من الجاسم، {wafiCount} من الوافي)</>}
    {state.wafi==='reading'?' · جارٍ قراءة مجلد الوافي…':state.wafi==='missing'?' · تعذرت قراءة مجلد الوافي':!wafi?' · لا كود وافي مسجل للقضية (ترقيم 2)':''}</>}</small></div>
   {writable&&state.step==='found'&&<><button type="button" className="btn primary" disabled={!!adding} onClick={()=>picker.current?.click()}>{adding?<><LoaderCircle className="spin" size={15}/> جارٍ الحفظ…</>:<><Upload size={15}/> إضافة مستندات</>}</button>
    <input ref={picker} type="file" multiple hidden aria-label="اختيار ملفات للقضية" onChange={e=>{if(e.target.files)void add(e.target.files);e.target.value=''}}/></>}
   <button type="button" className="icon-btn" title="إعادة البحث" aria-label="إعادة البحث في مجلدات المكتب" disabled={state.step==='looking'||reading} onClick={()=>{setState({step:'looking'});setRound(r=>r+1)}}>{state.step==='looking'||reading?<LoaderCircle className="spin" size={15}/>:<RefreshCw size={15}/>}</button></header>
  {state.step==='away'&&<p className="muted share-folder-note">{state.office?'تصل مستندات القضية من جهاز في المكتب. أعد البحث عندما يعود.':'شغّل «برنامج الملفات» على جهاز المكتب، أو اسمح بمجلداته من صفحة «الملفات»، ثم أعد البحث.'}</p>}
  {papers.length>0&&<p className="share-folder-old papers" role="status"><b>{papers.length===1?'صورة ورقة جلسة':'صور أوراق الجلسات'}</b>
   <span>{papers.map(f=><button type="button" key={f.id} className="btn ghost" title={'فتح '+f.title} onClick={()=>void openPaper(f.id).catch(e=>toast.error((e as Error).message))}><FileImage size={15}/> {f.title.replace(PAPER_TITLE,'').trim().replace(/^(\d+)-(\d+)-(\d+)/,'$1/$2/$3')}</button>)}</span>{writable&&mover(papers)}</p>}
  {kept.length>0&&<p className="share-folder-old" role="status"><b>{kept.length} {kept.length===1?'مستند قديم محفوظ':'مستندات قديمة محفوظة'} في قاعدة البيانات</b><span>تُنقل إلى مجلد القضية على الشبكة ثم تُحذف من قاعدة البيانات.</span>
   {writable?mover(kept):<small className="muted">يتم النقل من جهاز يصل إلى مجلدات المكتب.</small>}</p>}
  {state.step==='found'&&<div className="share-folder-body">
   <section className="share-folder-list" aria-label="ملفات القضية">
    <label className="case-files-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث في أسماء الملفات" aria-label="بحث في مستندات القضية"/></label>
    {counts.size>1&&<div className="case-files-cats" role="tablist" aria-label="أنواع المستندات">
     <button type="button" role="tab" aria-selected={!category} className={'chip'+(category?'':' active')} onClick={()=>setCategory('')}>الكل <b>{files.length}</b></button>
     {[...counts].sort((a,b)=>b[1]-a[1]).map(([c,n])=><button key={c} type="button" role="tab" aria-selected={category===c} className={'chip'+(category===c?' active':'')} onClick={()=>setCategory(category===c?'':c)}>{c} <b>{n}</b></button>)}</div>}
    {!files.length?<p className="muted case-files-empty"><FolderOpen size={18}/> {reading?'جارٍ قراءة مجلدات القضية…':state.folders.length?'مجلد القضية فارغ.':'لا توجد مستندات للقضية بعد.'}{writable&&!reading?' اسحب الملفات إلى هنا أو اضغط «إضافة مستندات».':''}</p>
    :!list.length?<p className="muted case-files-empty">لا توجد ملفات مطابقة.</p>
    :<ol>{list.map(x=>{const Icon=iconFor(x.name);return <li key={key(x)} className={shown&&key(shown.item)===key(x)?'on':''}>
     <button type="button" className="case-file-open" onClick={()=>void open(x)} aria-label={'عرض '+x.name}><Icon size={15}/><span><bdi>{x.name}</bdi><small>{day(x.modified)}{day(x.modified)?' · ':''}{formatSize(x.size)}{both&&<> <PlaceTag file={x}/></>}{many&&x.root==='cases'?<> · <bdi>{x.dir.join('/')}</bdi></>:null}</small></span></button>
     <button type="button" className="icon-btn" title="فتح في نافذة عائمة" aria-label={'فتح في نافذة عائمة: '+x.name} onClick={()=>float(x)}><PictureInPicture2 size={14}/></button>
     {mayDownload(cachedAccess())&&<button type="button" className="icon-btn" title="تنزيل" aria-label={'تنزيل '+x.name} onClick={()=>void save(x)}><Download size={14}/></button>}
    </li>})}</ol>}
    {dragging&&<p className="share-folder-drop"><Upload size={18}/> أفلت الملفات لحفظها في «ملفات القضايا / {target}»</p>}
   </section>
   <Viewer shown={shown} extra={shown&&<button type="button" className="icon-btn" title="فتح في نافذة عائمة" aria-label="فتح في نافذة عائمة" onClick={()=>{float(shown.item);setShown(null)}}><PictureInPicture2 size={15}/></button>} onClose={()=>setShown(null)} onSave={save} onSheet={i=>setShown(v=>v?.read?{...v,sheet:i,rows:v.read(i)}:v)}/>
  </div>}
 </section>;
}

/** The chosen paper beside the list: PDFs and pictures as they are, Word laid out as it prints, Excel as a table, text as text. */
export function Viewer({shown,onClose,onSave,onSheet,extra,onGrab,onHead}:{/** More buttons, before the others. */extra?:ReactNode;/** A floating file's title bar: dragged, and folded by a double click. */onGrab?:(e:PointerEvent<HTMLElement>)=>void;onHead?:()=>void;shown:Shown|null;onClose:()=>void;onSave:(f:FileItem)=>void;onSheet:(i:number)=>void}){
 const host=useRef<HTMLDivElement>(null),area=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(shown?.kind!=='word'||!shown.blob||!host.current)return;let live=true;const el=host.current;
  (async()=>{const {openWord}=await import('@/lib/word-preview'),{renderDocument}=await import('@/lib/word-render');const d=await openWord(shown.blob!);if(live)renderDocument(d.zip,d.dom,d.texts,el)})()
   .catch(()=>{if(live)el.textContent='تعذر عرض ملف Word هذا. '+(mayDownload(cachedAccess())?'نزّله لفتحه في Word.':'')});
  return()=>{live=false;el.replaceChildren()}},[shown]);
 // A Word page is scaled to the viewer's width (never a sideways scroll).
 useLayoutEffect(()=>{const box=area.current,page=host.current;if(!box||!page||shown?.kind!=='word')return;
  const fit=()=>{const w=parseFloat(page.querySelector<HTMLElement>('.wd-sheet')?.style.width||'')||794;page.style.zoom=String(Math.min(1,(box.clientWidth-16)/(w+16)))};
  const ro=new ResizeObserver(fit),mo=new MutationObserver(fit);ro.observe(box);mo.observe(page,{childList:true});fit();return()=>{ro.disconnect();mo.disconnect()}},[shown]);
 if(!shown)return <aside className="case-files-preview empty share-folder-view"><FolderOpen size={28}/><p>اختر ملفاً من القائمة لعرضه هنا.</p></aside>;
 const {item,kind}=shown,saves=mayDownload(cachedAccess());
 return <aside className="case-files-preview share-folder-view" aria-label={'عرض '+item.name}>
  <header onPointerDown={onGrab} onDoubleClick={onHead}><div><b title={item.name}><bdi>{item.name}</bdi></b><small>{guessCategory(item.name)} · {formatSize(item.size)}</small></div>
   <span>{extra}{saves&&shown.url&&<a className="icon-btn" href={shown.url} target="_blank" rel="noopener noreferrer" title="فتح في نافذة جديدة" aria-label="فتح في نافذة جديدة"><ExternalLink size={15}/></a>}
    {saves&&<button type="button" className="icon-btn" title="تنزيل" aria-label="تنزيل المستند" onClick={()=>onSave(item)}><Download size={15}/></button>}
    <button type="button" className="icon-btn" title="إغلاق العرض" aria-label="إغلاق العرض" onClick={onClose}><X size={15}/></button></span></header>
  {shown.sheets&&shown.sheets.length>1&&<nav className="share-sheet-tabs" aria-label="أوراق الملف">{shown.sheets.map((s,i)=><button key={s+i} type="button" className={'chip'+(shown.sheet===i?' active':'')} onClick={()=>onSheet(i)}><bdi>{s}</bdi></button>)}</nav>}
  <div ref={area} className={'case-files-frame kind-'+kind}>
   {shown.error?<p className="notice">{shown.error}</p>
   :shown.loading?<p className="muted"><LoaderCircle className="spin" size={15}/> جارٍ فتح الملف…</p>
   :kind==='pdf'&&!saves?shown.url&&<PdfPages src={shown.url} title={item.name}/>
   :kind==='pdf'?<iframe src={onGrab?shown.url&&shown.url+'#navpanes=0&view=FitH':shown.url} title={item.name}/>
   :kind==='image'?<img src={shown.url} alt={item.name} draggable={saves} onContextMenu={saves?undefined:e=>e.preventDefault()}/>
   :kind==='word'?<div className="share-word" ref={host}/>
   :kind==='excel'?<div className="share-sheet"><table><tbody>{(shown.rows||[]).map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} dir="auto">{c}</td>)}</tr>)}</tbody></table>{!shown.rows?.length&&<p className="muted">الورقة فارغة.</p>}</div>
   :kind==='text'?<pre className="share-text" dir="auto">{shown.text}</pre>
   :<div className="case-files-noview"><FileText size={30}/><p>لا يمكن عرض هذا النوع داخل البرنامج.</p>{saves&&<button type="button" className="btn" onClick={()=>onSave(item)}><Download size={15}/> تنزيل الملف</button>}</div>}
  </div>
 </aside>;
}
