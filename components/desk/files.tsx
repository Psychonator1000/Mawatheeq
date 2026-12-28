'use client';
// «الملفات» in the look of the cases page (owner, 26 December 2026): the same red bar, the list on the right, what is
// opened beside it, and the paper itself on the left. Everything it does comes from departments/file-room.tsx; these are
// only its frames. One shape for all its sections, so moving between them changes what is listed and nothing else.
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowRight,ChartColumn,Download,ExternalLink,FileText,FolderOpen,LoaderCircle,Search,X} from 'lucide-react';
import {toast} from 'sonner';
import {canDownload,openFile,readFile,saveFile,type FileItem,type Store} from '@/lib/file-room';
import {usePhone} from '@/lib/use-look';
import {glide,gliding,opening} from '@/lib/glide';
import {useBack} from '@/lib/back';
import PdfFrame from '../departments/pdf-frame';

/** What every section shows alike: how the folders are reached (at the list's foot) and what needs the person's word. */
export type FilesDeskInfo={state:ReactNode;notes:ReactNode};
export const FilesDesk=createContext<FilesDeskInfo|null>(null);
/** Null where the look before this one is chosen. */
export const useFilesDesk=()=>useContext(FilesDesk);

export type FileSegment={key:string;label:string;count?:number;on:boolean;onPick:()=>void};
const n0=(n:number)=>n.toLocaleString('en');

/** The head and its list on the right; `children` (what is open) or `rest` (the section's own numbers) beside it. */
export function FilesFrame({title,count,acts,find,segments,note,list,foot,open,onRest,rest,hint,children}:{
 title:string;count?:number;/** Quiet buttons at the head's end. */acts?:ReactNode;find?:{value:string;set:(v:string)=>void;label:string;placeholder:string};segments?:FileSegment[];
 /** What is being read now, over the list. */note?:ReactNode;list:ReactNode;/** The list's own button, under it. */foot?:ReactNode;
 open:boolean;onRest:()=>void;rest:ReactNode;/** Said over the numbers while nothing is open. */hint:string;children?:ReactNode}){
 const desk=useFilesDesk(),phone=usePhone(),box=useRef<HTMLDivElement>(null);
 useBack('file',open?'1':'',v=>{if(!v)glide(onRest,phone?'record':'inside',{whole:true,way:'prev'})},true);
 useEffect(()=>{box.current?.querySelector('li.on')?.scrollIntoView({block:'nearest'})},[open]);
 return <section className={'dk-cases dk-files'+(phone&&!open?'':' beside')} aria-label={title}>
  <div className="dk-lh"><header><h1>{title}</h1>{count!==undefined&&<b aria-live="polite">{n0(count)}</b>}<span className="dk-hi">
    {open&&<button type="button" className="dk-ic" aria-label="الملخص" title="الملخص" onClick={gliding(onRest,phone?'record':'inside',{whole:true,way:'prev'})}><ChartColumn size={17}/></button>}{acts}</span></header>
   {find&&<div className="dk-find"><Search size={16} aria-hidden/><input value={find.value} onChange={e=>find.set(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'&&find.value){e.stopPropagation();find.set('')}}} placeholder={find.placeholder} aria-label={find.label} autoComplete="off"/></div>}
   {segments&&<div className="dk-seg" role="group" aria-label={'تصفية '+title}>{segments.map(s=><button key={s.key} type="button" aria-pressed={s.on} onClick={s.onPick}>{s.label}{s.count!==undefined&&<span>{n0(s.count)}</span>}</button>)}</div>}</div>
  {phone&&!open&&<div className="dk-tl dk-sums">{rest}</div>}
  <div className="dk-chips">{phone&&!open&&desk?.notes}{note}</div>
  <div className="dk-list" ref={box}>{list}{foot}{desk?.state}</div>
  <div className="dk-slot">{(!phone||open)&&<div className="dk-room">{desk?.notes}{open?children:<div className="dk-rest"><p>{hint}</p>{rest}</div>}</div>}</div>
 </section>;
}

/** What is opened from the list: its name and buttons over its files, the file looked at on the left. */
export function FolderPane({onBack,line,title,sub,acts,tabs,note,children,view}:{onBack:()=>void;line?:ReactNode;title:ReactNode;sub?:ReactNode;acts?:ReactNode;tabs?:FileSegment[];note?:ReactNode;children?:ReactNode;view?:ReactNode}){
 return <article className="dk-pane dk-folder">
  <header className="dk-head"><button type="button" className="dk-ic dk-back" aria-label="رجوع إلى القائمة" onClick={gliding(onBack,'record')}><ArrowRight size={19}/></button>
   <div className="dk-who"><small>{line}</small><h1>{title}</h1>{sub&&<p>{sub}</p>}</div><span className="dk-acts">{acts}</span></header>
  <div className={'dk-tabs dk-file-tabs'+(note?' noted':'')}>{tabs?.map(t=><button key={t.key} type="button" className={'dk-tab'+(t.on?' cur':'')} aria-pressed={t.on} onClick={gliding(t.onPick,'inside')}>{t.label}{t.count!==undefined&&<span className="dk-n">{n0(t.count)}</span>}</button>)}{note&&<span className="dk-file-note">{note}</span>}</div>
  <div className={'dk-mid'+(view?' viewing':'')+(children?'':' alone')}>{children&&<div className="dk-body dk-file-body case-window">{children}</div>}{view}</div>
 </article>;
}

export type FileRow={key:string;name:string;sub?:ReactNode;warn?:boolean;when?:string;on?:boolean;folder?:boolean;onOpen:()=>void;/** Shown when the row is pointed at. */tools?:ReactNode;/** The name being changed, in place of the row. */edit?:ReactNode};
/** The files of what is open, each on two lines. */
export function FileRows({label,rows,empty='لا ملفات هنا.'}:{label:string;rows:FileRow[];empty?:string}){
 if(!rows.length)return <p className="dk-none">{empty}</p>;
 return <ul className="dk-rows" aria-label={label}>{rows.map(r=>{const Icon=r.folder?FolderOpen:FileText;return <li key={r.key} className={r.on?'on':''}>{r.edit?<div className="dk-row-edit">{r.edit}</div>:<>
  <button type="button" aria-current={r.on||undefined} onClick={gliding(r.onOpen,'inside',{way:r.folder?'next':undefined})}><Icon size={18} strokeWidth={1.6} aria-hidden/><span><b><bdi>{r.name}</bdi></b>{r.sub&&<small className={r.warn?'late':''}>{r.sub}</small>}</span>{r.when&&<time>{r.when}</time>}</button>
  {r.tools&&<span className="dk-row-tools">{r.tools}</span>}</>}</li>})}</ul>;
}

/** The paper itself: read once chosen, shown whole, opened in a window or downloaded from over it. */
export function FileView({store,file,onClose,tools,children}:{store:Store;file:FileItem;onClose?:()=>void;tools?:ReactNode;/** Over the paper (what it is to be named). */children?:ReactNode}){
 const key=[file.root,...file.dir,file.name].join('/'),[got,setGot]=useState<{key:string;url:string;error:string}|null>(null);
 useEffect(()=>{let live=true,url='';
  // Copied into memory first: a file renamed while it is shown stays shown.
  readFile(store,file).then(async f=>new Blob([await f.arrayBuffer()],{type:f.type||(/\.pdf$/i.test(file.name)?'application/pdf':'')})).then(b=>{if(!live)return;url=URL.createObjectURL(b);setGot({key,url,error:''})}).catch(e=>{if(live)setGot({key,url:'',error:(e as Error).message})});
  // Released a while after: the PDF viewer may still be reading it.
  return()=>{live=false;if(url)setTimeout(()=>URL.revokeObjectURL(url),30000)};
 // eslint-disable-next-line react-hooks/exhaustive-deps -- the file's own place, not a new object at each drawing
 },[store,key]);
 const at=got?.key===key?got:null,failed=(what:string)=>(e:unknown)=>{toast.error(what+(e as Error).message)};
 return <aside className="dk-view" aria-label={'عرض '+file.name}>
  <header><b title={file.name}><bdi>{file.name}</bdi></b><span>{tools}
   <button type="button" className="dk-ic" aria-label="فتح في نافذة" title="فتح في نافذة" onClick={()=>{openFile(store,file).catch(failed('تعذر فتح الملف: '))}}><ExternalLink size={16}/></button>
   {canDownload()&&<button type="button" className="dk-ic" aria-label="تنزيل" title="تنزيل" onClick={()=>{saveFile(store,file).catch(failed('تعذر تنزيل الملف: '))}}><Download size={16}/></button>}
   {onClose&&<button type="button" className="dk-ic" aria-label="إغلاق العرض" title="إغلاق العرض" onClick={onClose}><X size={16}/></button>}</span></header>
  {children}
  <div className="dk-paper">{!at?<p role="status"><LoaderCircle className="spin" size={14}/> جارٍ فتح الملف…</p>:at.error?<p role="alert">{at.error}</p>
   :/\.pdf$/i.test(file.name)?<PdfFrame title={'معاينة '+file.name} src={at.url+(canDownload()?'#navpanes=0&view=FitH':'')}/>
   :/\.(png|jpe?g)$/i.test(file.name)?<img className="file-preview" onContextMenu={canDownload()?undefined:e=>e.preventDefault()} alt={'معاينة '+file.name} src={at.url}/>
   :<p>لا معاينة لهذا النوع؛ افتحه في نافذة أو نزّله.</p>}</div>
 </aside>;
}
/** A row of the list on the right, as the cases' own rows. */
export function ListRow({on,label,title,sub,side,small,late=false,onOpen,expanded}:{on:boolean;label?:string;title:ReactNode;sub?:ReactNode;side?:ReactNode;small?:ReactNode;late?:boolean;onOpen:()=>void;expanded?:boolean}){
 return <li className={on?'on':''}><button type="button" aria-label={label} aria-current={on||undefined} aria-expanded={expanded} onClick={expanded===undefined?()=>opening(onOpen):onOpen}><span><b>{title}</b>{sub&&<small>{sub}</small>}</span>{(side||small)&&<span className="dk-when"><b>{side}</b>{small&&<small className={late?'late':''}>{small}</small>}</span>}</button></li>;
}
