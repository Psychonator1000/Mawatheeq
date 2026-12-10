import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {AArrowDown,AArrowUp,Download,FileText,FolderDown,LoaderCircle,Printer} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '../ui/dialog';
import {saveBlob} from '../shared';
import {collectWord,openWord,printWords,renderWord,resizeText,safeFileName,wordBlob,type WordDoc} from '@/lib/word-preview';
import {zipFileName} from '@/lib/zip-names';

/** label: what the paper is, when it is neither the collections' claim nor bundle (a «تحضير الملفات» paper). */
export type WordItem={id:string;name:string;kind:'claim'|'bundle';blob:Blob;label?:string};
const KIND_LABEL={claim:'صحيفة الدعوى',bundle:'حافظة مستندات'};
/** The word each paper's file name ends with, and the folder its batch downloads into (owner, 11 November 2026). */
export const PAPER={bundle:'حافظة',claim:'صحيفة دعوى'} as const;
/** «اسم المدين - الرقم الآلي - حافظة»: the name and the number side by side, so a file is found by either (owner, 14 November 2026). */
export const paperName=(who:string,kind:'claim'|'bundle',number='')=>[who,number.trim(),PAPER[kind]].filter(Boolean).join(' - ');

/** Each paper's file name (without «.docx»); a name used twice gets «(2)», «(3)»… so no download replaces another. */
export function fileNames(items:WordItem[],names:Record<string,string>){
 const seen=new Map<string,number>();
 return Object.fromEntries(items.map(it=>{const base=safeFileName(names[it.id]??it.name),key=base.toLowerCase(),n=(seen.get(key)||0)+1;seen.set(key,n);return [it.id,n>1?`${base} (${n})`:base]}));
}

/**
 * The papers as they will print, before anything is downloaded: each one is drawn as its Word page and its text can be
 * corrected right on the page. Each paper is named before it is downloaded (the opposite party's name unless changed);
 * what downloads is the clean Word file with the corrections in it.
 */
// `onFinal`: the papers as downloaded or printed (corrected, under the names given here), for saving them in their
// delivery's folder too (owner, 25 November 2026: «so these doesn't save into the same folder?»); `extra`: what that
// saving asks or says, shown in this window.
// `folders`: where `onFinal` saves them, said in this window, with a button to save there alone (owner, 25 November 2026:
// «how do I know which button to press that will put them in their own folders inside the main folder?»).
/** `viewOnly`, when given, is why the paper may only be looked at here: no printing or download (a case paper not yet
 * ready; the secretaries print it from «جاهزة للطباعة»). */
export default function WordPreview({items,onClose,onPrinted,onFinal,extra,folders,viewOnly}:{items:WordItem[];onClose:()=>void;onPrinted?:(list:WordItem[])=>void;onFinal?:(list:WordItem[])=>void;extra?:ReactNode;folders?:string;viewOnly?:string}){
 const [current,setCurrent]=useState(items[0]?.id||''),[names,setNames]=useState<Record<string,string>>(()=>Object.fromEntries(items.map(i=>[i.id,i.name])));
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[edited,setEdited]=useState<Set<string>>(new Set());
 const docs=useRef(new Map<string,WordDoc>()),shown=useRef(''),area=useRef<HTMLDivElement>(null),body=useRef<HTMLDivElement>(null);
 const item=items.find(i=>i.id===current)||items[0],many=items.length>1;
 // The corrections on the page drawn now go into its Word file (before another paper is drawn, and before downloading).
 const keep=()=>{const d=docs.current.get(shown.current);if(d&&body.current)collectWord(d,body.current)};
 // Another paper: the corrections on this one are kept first.
 const pick=(id:string)=>{if(id===shown.current)return;keep();setLoading(true);setError('');setCurrent(id)};
 useEffect(()=>{
  if(!item)return;let live=true;
  (async()=>{
   let d=docs.current.get(item.id);
   if(!d){d=await openWord(item.blob);docs.current.set(item.id,d)}
   if(!live||!body.current)return;
   renderWord(d,body.current);shown.current=item.id;
  })().catch(e=>{if(live)setError((e as Error).message)}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[item?.id]);
 // The page is scaled down to fit the window's width (never a sideways scroll).
 useLayoutEffect(()=>{
  const box=area.current,page=body.current;if(!box||!page)return;
  const fit=()=>{const w=parseFloat(page.querySelector<HTMLElement>('.wd-sheet')?.style.width||'')||794;page.style.zoom=String(Math.min(1,(box.clientWidth-8)/(w+32)))};
  const ro=new ResizeObserver(fit);ro.observe(box);fit();return()=>ro.disconnect();
 },[loading]);
 const final=fileNames(items,names);
 const blobOf=(it:WordItem)=>{const d=docs.current.get(it.id);return d?wordBlob(d):it.blob};
 const finalOf=(list:WordItem[])=>list.map(it=>({...it,name:final[it.id],blob:blobOf(it)}));
 async function download(list:WordItem[]){
  setBusy(true);
  try{
   keep();
   // A paper downloaded or sent to the printer counts as printed (owner, 23 November 2026).
   if(list.length===1){saveBlob(blobOf(list[0]),final[list[0].id]+'.docx');toast.success('نُزّل ملف Word.');onPrinted?.(list);onFinal?.(finalOf(list));return}
   // Several papers download as one folder (a .zip) named after the paper: «حافظة»; with both papers, a folder for each.
   const PizZip=(await import('pizzip')).default,zip=new PizZip(),both=new Set(list.map(it=>it.kind)).size>1;
   for(const it of list)zip.file((both?PAPER[it.kind]+'/':'')+final[it.id]+'.docx',new Uint8Array(await blobOf(it).arrayBuffer()),{binary:true});
   saveBlob(zip.generate({type:'blob',mimeType:'application/zip',compression:'STORE',encodeFileName:zipFileName as never/* its types say Buffer; a byte string is what it reads */}),(both?`${PAPER.bundle} و${PAPER.claim.split(' ')[0]}`:PAPER[list[0].kind])+'.zip');
   toast.success(`نُزّل ${list.length} ملفات Word في مجلد واحد.`);onPrinted?.(list);onFinal?.(finalOf(list));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 // The text selected on the page (or the whole paper) one point larger or smaller; drawn again at once, the same text
 // still selected so another click goes on from there.
 function resize(step:number){
  const d=docs.current.get(shown.current),page=body.current;if(!d||!page)return;
  keep();
  const sel=window.getSelection(),inPage=!!sel&&!sel.isCollapsed&&page.contains(sel.anchorNode);
  const picked=inPage?[...new Set(Array.from(page.querySelectorAll<HTMLElement>('[data-t]')).filter(el=>sel!.containsNode(el,true)).map(el=>Number(el.dataset.t)))]:null;
  resizeText(d,page,picked&&picked.length?picked:null,step);
  renderWord(d,page);
  setEdited(s=>s.has(shown.current)?s:new Set(s).add(shown.current));
  if(picked?.length){const spans=Array.from(page.querySelectorAll<HTMLElement>('[data-t]')).filter(el=>picked.includes(Number(el.dataset.t)));
   if(spans.length){const r=document.createRange();r.setStartBefore(spans[0]);r.setEndAfter(spans[spans.length-1]);sel!.removeAllRanges();sel!.addRange(r)}}
 }
 // Straight to the printer, as drawn here (with the corrections), one paper or all of them.
 async function print(list:WordItem[]){
  setBusy(true);
  try{
   keep();
   const ready:WordDoc[]=[];
   for(const it of list){let d=docs.current.get(it.id);if(!d){d=await openWord(it.blob);docs.current.set(it.id,d)}ready.push(d)}
   await printWords(ready);onPrinted?.(list);onFinal?.(finalOf(list));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <Dialog open onOpenChange={o=>{if(!o&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog word-preview-dialog" onOpenAutoFocus={e=>e.preventDefault()}>
  <DialogHeader><DialogTitle><FileText size={18} aria-hidden/> {viewOnly?'معاينة الورقة':'معاينة Word قبل التنزيل'}</DialogTitle>
   <DialogDescription>{viewOnly||<>{many?`${items.length} مستندات. `:''}انقر على أي نص في الصفحة لتعديله، ثم اطبعه مباشرة أو نزّله نظيفاً كما تراه. الحقول الفارغة نقاط تُكتب باليد.</>}</DialogDescription></DialogHeader>
  <div className={'word-preview'+(many?' many':'')}>
   {many&&<ol className="word-preview-list" aria-label="المستندات">{items.map(it=><li key={it.id} className={it.id===item?.id?'on':''}>
    <button type="button" onClick={()=>pick(it.id)} aria-current={it.id===item?.id}><b><bdi>{final[it.id]}</bdi></b><small>{it.label||KIND_LABEL[it.kind]}{edited.has(it.id)?' · معدّل':''}</small></button></li>)}</ol>}
   <div className="word-preview-main">
    <label className="field word-preview-name"><span>اسم ملف Word</span><span className="word-preview-name-row"><input aria-label="اسم ملف Word" value={names[item?.id]??''} maxLength={120} onChange={e=>{const v=e.target.value;setNames(n=>({...n,[item.id]:v}))}} placeholder="اسم الملف"/><em>.docx</em></span></label>
    <div className="word-preview-tools" role="toolbar" aria-label="حجم الخط">
     <button type="button" className="btn" disabled={busy||loading} onMouseDown={e=>e.preventDefault()} onClick={()=>resize(-1)} title="حدد نصاً لتصغيره وحده، أو صغّر الصفحة كلها"><AArrowDown size={16}/> تصغير الخط</button>
     <button type="button" className="btn" disabled={busy||loading} onMouseDown={e=>e.preventDefault()} onClick={()=>resize(1)} title="حدد نصاً لتكبيره وحده، أو كبّر الصفحة كلها"><AArrowUp size={16}/> تكبير الخط</button>
     <small className="muted">حدد نصاً لتغيير حجمه وحده؛ بلا تحديد يتغير حجم الصفحة كلها.</small>
    </div>
    <div className="word-preview-area" ref={area} onInput={()=>setEdited(s=>s.has(item.id)?s:new Set(s).add(item.id))}
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();document.execCommand('insertLineBreak')}}}>
     {loading&&<p className="word-preview-wait" role="status"><LoaderCircle className="spin" size={16}/> جارٍ تجهيز المعاينة…</p>}
     {error&&<p className="notice" role="alert">{error}</p>}
     <div ref={body} className="word-preview-page" aria-label={'معاينة '+(final[item?.id]||'')}/>
    </div>
   </div>
  </div>
  {folders&&onFinal&&<p className="muted word-preview-folders">{folders}</p>}
  {extra}
  <div className="actions word-preview-actions">
   {!viewOnly&&<>
   <button className="btn" disabled={busy||loading} onClick={()=>void print(many?items:[item])}><Printer size={16}/> {many?`طباعة الكل (${items.length})`:'طباعة'}</button>
   {many&&<button className="btn" disabled={busy||loading} onClick={()=>void print([item])}>طباعة هذا فقط</button>}
   {many?<><button className="btn primary" disabled={busy||loading} onClick={()=>void download(items)}><Download size={16}/> تنزيل الكل ({items.length})</button><button className="btn" disabled={busy||loading} onClick={()=>void download([item])}>تنزيل هذا الملف فقط</button></>
    :<button className="btn primary" disabled={busy||loading} onClick={()=>void download(items)}><Download size={16}/> تنزيل Word</button>}
   {folders&&onFinal&&<button className="btn" disabled={busy||loading} onClick={()=>{keep();onFinal(finalOf(many?items:[item]))}} title="يحفظ الأوراق في مجلد التسليم دون تنزيلها أو طباعتها"><FolderDown size={16}/> حفظ في مجلد التسليم فقط{many?` (${items.length})`:''}</button>}
   </>}
   <button className="btn" disabled={busy} onClick={onClose}>إغلاق</button></div>
 </DialogContent></Dialog>;
}
