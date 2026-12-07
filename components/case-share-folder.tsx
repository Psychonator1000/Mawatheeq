'use client';
import {useEffect,useState} from 'react';
import {Download,FileText,FolderOpen,HardDrive,LoaderCircle,RefreshCw,X} from 'lucide-react';
import {toast} from 'sonner';
import {filesRequest} from '@/lib/local-auth';
import {formatSize} from '@/lib/case-files';
import type {FileItem,Store} from '@/lib/file-room';

type State={step:'looking'}|{step:'away'}|{step:'none';code:string}|{step:'found';folders:string[];files:Record<string,FileItem[]>};

/**
 * The case's own folder on the office's network share (owner, 7 December 2026: «connect each case to its correct file
 * in the pc share»): «ملفات القضايا» is read through the files program, this browser's allowed folders or an office
 * computer answering from afar, and the folder of the case's code (or one carrying its code or numbers) is shown with
 * its papers. Nothing is written: the papers open here or download.
 */
export default function CaseShareFolder({code,autoNumber,caseNumber}:{code:string;autoNumber:string;caseNumber:string}){
 const [state,setState]=useState<State>({step:'looking'}),[store,setStore]=useState<Store|null>(null),[round,setRound]=useState(0);
 const [view,setView]=useState<{name:string;url:string}|null>(null),[opening,setOpening]=useState('');
 useEffect(()=>{let live=true;
  (async()=>{
   const fr=await import('@/lib/file-room');
   const s=await fr.reachFiles((a,d)=>filesRequest(a,d),'cases').catch(()=>null);
   if(!live)return;if(!s){setState({step:'away'});return}
   setStore(s);
   const names=await fr.caseFolderNames(s,round>0);
   const folders=fr.caseFolderMatches(names,{code,autoNumber,caseNumber}).slice(0,4);
   if(!folders.length){if(live)setState({step:'none',code});return}
   const files:Record<string,FileItem[]>={};
   for(const f of folders)files[f]=await fr.filesIn(s,'cases',[f]).catch(()=>[]);
   if(live)setState({step:'found',folders,files});
  })().catch(()=>{if(live)setState({step:'away'})});
  return()=>{live=false}},[code,autoNumber,caseNumber,round]);
 useEffect(()=>()=>{if(view)URL.revokeObjectURL(view.url)},[view]);

 async function open(item:FileItem){
  if(!store||opening)return;setOpening(item.name);
  try{const fr=await import('@/lib/file-room');
   if(!/\.(pdf|png|jpe?g)$/i.test(item.name)){await fr.saveFile(store,item);return}
   const b=await fr.readWhole(store,item),type=/\.pdf$/i.test(item.name)?'application/pdf':/\.png$/i.test(item.name)?'image/png':'image/jpeg';
   setView(v=>{if(v)URL.revokeObjectURL(v.url);return{name:item.name,url:URL.createObjectURL(new Blob([b],{type}))}});
  }catch(e){toast.error('تعذر فتح الملف: '+(e as Error).message)}finally{setOpening('')}
 }
 async function save(item:FileItem){if(!store)return;try{await (await import('@/lib/file-room')).saveFile(store,item)}catch(e){toast.error('تعذر تنزيل الملف: '+(e as Error).message)}}

 const total=state.step==='found'?Object.values(state.files).reduce((n,l)=>n+l.length,0):0;
 return <section className="share-folder" aria-label="ملف القضية على شبكة المكتب">
  <header className="share-folder-head"><HardDrive size={17} aria-hidden/><div><b>ملف القضية على شبكة المكتب</b>
   <small>{state.step==='looking'?'جارٍ البحث في «ملفات القضايا»…':state.step==='away'?'لا يصل هذا الجهاز إلى مجلدات المكتب الآن':state.step==='none'?`لا يوجد مجلد باسم الكود ${state.code||'—'} أو برقم القضية`:`${state.folders.length===1?'مجلد واحد':state.folders.length+' مجلدات'} · ${total} ${total===1?'ملف':'ملفات'}`}</small></div>
   <button type="button" className="icon-btn" title="إعادة البحث" aria-label="إعادة البحث في مجلدات المكتب" disabled={state.step==='looking'} onClick={()=>{setState({step:'looking'});setRound(r=>r+1)}}>{state.step==='looking'?<LoaderCircle className="spin" size={15}/>:<RefreshCw size={15}/>}</button></header>
  {state.step==='away'&&<p className="muted share-folder-note">شغّل «برنامج الملفات» على جهاز المكتب، أو اسمح بمجلداته من صفحة «الملفات»، ثم أعد البحث.</p>}
  {state.step==='found'&&<div className="share-folder-body">
   <ul className="share-folder-list">{state.folders.map(f=><li key={f}>
    <p className="share-folder-name"><FolderOpen size={14} aria-hidden/><bdi>ملفات القضايا / {f}</bdi>{f!==code&&<span className="tag">مطابق بالاسم</span>}</p>
    {!state.files[f].length?<p className="muted">المجلد فارغ.</p>:<ol>{state.files[f].map(x=><li key={x.name} className={view?.name===x.name?'on':''}>
     <button type="button" className="case-file-open" onClick={()=>void open(x)} aria-label={'عرض '+x.name}>{opening===x.name?<LoaderCircle className="spin" size={14}/>:<FileText size={14}/>}<bdi>{x.name}</bdi></button>
     <small className="mono">{formatSize(x.size)}</small>
     <button type="button" className="icon-btn" title="تنزيل" aria-label={'تنزيل '+x.name} onClick={()=>void save(x)}><Download size={14}/></button>
    </li>)}</ol>}
   </li>)}</ul>
   {view&&<aside className="share-folder-view" aria-label={'عرض '+view.name}><header><b><bdi>{view.name}</bdi></b><button type="button" className="icon-btn" aria-label="إغلاق العرض" onClick={()=>setView(null)}><X size={15}/></button></header>
    {/\.pdf$/i.test(view.name)?<iframe src={view.url} title={view.name}/>:<img src={view.url} alt={view.name}/>}</aside>}
  </div>}
 </section>;
}
