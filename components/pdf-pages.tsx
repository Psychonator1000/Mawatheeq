'use client';
import {useEffect,useRef,useState} from 'react';
import {LoaderCircle} from 'lucide-react';

/**
 * A PDF drawn page by page inside Mawatheeq, for an account that may read the office's files but not save them: the
 * browser's own viewer carries its download and print buttons (owner, 23 December 2026). Pages are drawn as they come
 * into view, and let go when far away, so a long scan stays light.
 */
export default function PdfPages({src,title}:{src:string;title:string}){
 const host=useRef<HTMLDivElement>(null),[state,setState]=useState<'loading'|'ready'|'failed'>('loading');
 useEffect(()=>{let live=true,stop=()=>{};const box=host.current!;
  (async()=>{
   const {openPdf}=await import('@/lib/pdf-reader');
   const task=await openPdf(await (await fetch(src)).blob());
   stop=()=>{void task.destroy().catch(()=>{})};if(!live){stop();return}
   const pdf=await task.promise;if(!live)return;
   const drawing=new Map<Element,{cancel:()=>void}>();
   const seen=new IntersectionObserver(async entries=>{for(const e of entries){const c=e.target as HTMLCanvasElement;
    if(!e.isIntersecting){drawing.get(c)?.cancel();drawing.delete(c);c.width=c.height=0;continue}
    if(drawing.has(c))continue;let off=false;drawing.set(c,{cancel:()=>{off=true}});
    try{const page=await pdf.getPage(Number(c.dataset.page));if(off||!live)continue;
     const base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.max(1,c.clientWidth)*Math.min(2,devicePixelRatio||1)/base.width});
     c.width=Math.round(viewport.width);c.height=Math.round(viewport.height);
     const job=page.render({canvasContext:c.getContext('2d')!,viewport,canvas:c,background:'#ffffff'});drawing.set(c,{cancel:()=>{off=true;job.cancel()}});
     await job.promise}catch{/* scrolled past while drawing */}}},{root:box,rootMargin:'600px 0px'});
   const before=stop;stop=()=>{seen.disconnect();drawing.forEach(d=>d.cancel());before()};
   for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n);if(!live)return;const v=page.getViewport({scale:1}),c=document.createElement('canvas');
    // Drawn left to right, as a PDF places its letters: under the page's own direction typed Arabic came out broken apart.
    c.dir='ltr';c.dataset.page=String(n);c.style.aspectRatio=`${v.width} / ${v.height}`;c.width=c.height=0;c.setAttribute('role','img');c.setAttribute('aria-label',`${title}، صفحة ${n} من ${pdf.numPages}`);box.append(c);seen.observe(c);if(n===1)setState('ready')}
  })().catch(()=>{if(live)setState('failed')});
  return()=>{live=false;stop();box.replaceChildren()}},[src,title]);
 return <div className="pdf-pages" onContextMenu={e=>e.preventDefault()}>
  {state==='loading'&&<p className="muted" role="status"><LoaderCircle className="spin" size={15}/> جارٍ فتح الملف…</p>}
  {state==='failed'&&<p className="notice" role="alert">تعذر عرض هذا المستند.</p>}
  <div ref={host} className="pdf-pages-list" tabIndex={0} aria-label={title}/>
 </div>;
}
