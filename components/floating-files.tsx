'use client';
import {useEffect,useRef,useState,type PointerEvent as Pointer} from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,ChevronUp} from 'lucide-react';
import {toast} from 'sonner';
import {floating,placed,screenInPage,useFloating,type FloatingFile} from '@/lib/floating-files';
import {Viewer,readShown,type Shown} from './case-share-folder';

/** The case's open floating files, over every section of its window; they close with it. See lib/floating-files.ts. */
export default function FloatingFiles({caseId,desk=false}:{caseId:string;/** In the new look's dress (components/desk.css). */desk?:boolean}){
 const files=useFloating().filter(f=>f.caseId===caseId),[moving,setMoving]=useState(false),any=files.length>0;
 useEffect(()=>()=>floating.leave(caseId),[caseId]);
 useEffect(()=>{if(!any)return;
  // A click inside a PDF goes to the browser's own viewer: the page only learns of it by losing the focus to it. A viewer also takes the
  // focus by itself when its file finishes loading, so only the window under the pointer comes forward.
  const blur=()=>setTimeout(()=>{const w=document.activeElement?.closest<HTMLElement>('.float-file');if(w?.dataset.file&&(w.matches(':hover')||matchMedia('(hover:none)').matches))floating.raise(w.dataset.file)});
  const fit=()=>{const {z,vw,vh}=screenInPage();document.querySelectorAll<HTMLElement>('.float-file').forEach(el=>{const r=el.getBoundingClientRect(),p=placed({x:r.left/z,y:r.top/z,w:r.width/z,h:Number(el.dataset.h)},vw,vh);floating.change(el.dataset.file!,p)})};
  addEventListener('blur',blur);addEventListener('resize',fit);return()=>{removeEventListener('blur',blur);removeEventListener('resize',fit)}},[any]);
 if(!any)return null;
 return createPortal(<div className={'float-files'+(desk?' dk-float':'')+(moving?' moving':'')} dir="rtl">{files.map(f=><FloatingWindow key={f.id} f={f} onMoving={setMoving}/>)}</div>,document.body);
}
function FloatingWindow({f,onMoving}:{f:FloatingFile;onMoving:(on:boolean)=>void}){
 const [shown,setShown]=useState<Shown>({item:f.item,kind:'other',loading:true}),box=useRef<HTMLElement>(null);
 const {item,store,blob}=f;
 useEffect(()=>{let live=true,url:string|undefined;
  readShown(store,item,blob).then(s=>{if(live){url=s.url;setShown(s)}else if(s.url)URL.revokeObjectURL(s.url)}).catch(e=>{if(live)setShown({item,kind:'other',error:(e as Error).message})});
  return()=>{live=false;if(url)URL.revokeObjectURL(url)}},[store,item,blob]);
 useEffect(()=>{box.current?.focus({preventScroll:true})},[]);
 async function save(){try{await (await import('@/lib/file-room')).saveFile(store,item)}catch(e){toast.error('تعذر تنزيل الملف: '+(e as Error).message)}}
 /** Dragged by its title bar, or sized by a lower corner; the files under the pointer are held still meanwhile. */
 function drag(e:Pointer<HTMLElement>,how:'move'|'left'|'right'){
  if(e.button!==0||(how==='move'&&(e.target as Element).closest('button,a')))return;
  e.preventDefault();const el=e.currentTarget,id=e.pointerId,at={x:e.clientX,y:e.clientY},was=f,{z,vw,vh}=screenInPage();el.setPointerCapture(id);onMoving(true);floating.raise(f.id);
  const move=(m:PointerEvent)=>{const dx=(m.clientX-at.x)/z,dy=(m.clientY-at.y)/z;
   if(how==='move'){floating.change(f.id,placed({...was,x:was.x+dx,y:was.y+dy},vw,vh));return}
   // The opposite edge stays where it is.
   const room=how==='right'?vw-8-was.x:was.x+was.w-8,w=Math.min(Math.max(280,was.w+(how==='right'?dx:-dx)),room),h=Math.min(Math.max(200,was.h+dy),vh-8-was.y);
   floating.change(f.id,{w,h,x:how==='right'?was.x:was.x+was.w-w})};
  const end=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',end);el.removeEventListener('pointercancel',end);onMoving(false)};
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
 }
 return <section ref={box} className={'float-file case-docs'+(f.small?' small':'')} role="dialog" aria-label={'ملف عائم: '+item.name} tabIndex={-1} data-file={f.id} data-h={f.h}
  style={{left:f.x,top:f.y,width:f.w,height:f.small?undefined:f.h,zIndex:f.z}} onPointerDownCapture={()=>floating.raise(f.id)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();floating.close(f.id)}}}>
  <Viewer shown={shown} onClose={()=>floating.close(f.id)} onSave={()=>void save()} onSheet={i=>setShown(v=>v.read?{...v,sheet:i,rows:v.read(i)}:v)} onGrab={e=>drag(e,'move')} onHead={()=>floating.change(f.id,{small:!f.small})}
   extra={<button type="button" className="icon-btn" title={f.small?'توسيع':'طيّ'} aria-label={f.small?'توسيع الملف العائم':'طيّ الملف العائم'} aria-expanded={!f.small} onClick={()=>floating.change(f.id,{small:!f.small})}>{f.small?<ChevronDown size={15}/>:<ChevronUp size={15}/>}</button>}/>
  {!f.small&&(['right','left'] as const).map(s=><span key={s} className={'float-size '+s} aria-hidden onPointerDown={e=>drag(e,s)}/>)}
 </section>;
}
