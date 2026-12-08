'use client';
import {useEffect,useRef,useState} from 'react';
import {ChevronDown,FolderInput} from 'lucide-react';

/**
 * The register's import and export buttons, folded under one button so the page's actions stay on one line beside its
 * title (owner, 8 December 2026: «one line»). The buttons stay mounted while folded, so a dialog one of them opened
 * stays open after the list closes.
 */
export default function MoreActions({label='استيراد وتصدير',children}:{label?:string;children:React.ReactNode}){
 const [open,setOpen]=useState(false),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const close=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false)};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};document.addEventListener('mousedown',close);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',esc)}},[open]);
 return <div className="more-actions" ref={box}>
  <button type="button" className="btn" aria-expanded={open} aria-haspopup="true" onClick={()=>setOpen(o=>!o)}><FolderInput/> {label}<ChevronDown className="more-chevron"/></button>
  <div className="more-actions-pop" hidden={!open} onClick={e=>{if((e.target as Element).closest('button'))setOpen(false)}}>{children}</div>
 </div>;
}
