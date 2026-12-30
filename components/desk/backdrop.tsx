import {useEffect,useRef} from 'react';
import {Ambient,watchFrames} from '../ambient';
import {backdropMode,createBackdrop,type FxState} from '../motion-fx';

/**
 * The moving background behind the new look's pages (owner's boss, 30 December 2026: «he wants the animations back in the
 * background», «same with the red bar»). Of the theme's effects this one alone: nothing follows the pointer, and no button,
 * card or line moves under it. The calligraphy, the usual one, is two pictures shifted by the browser, with no drawing loop.
 */
export default function DeskBackdrop(){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const root=document.documentElement,reduced=matchMedia('(prefers-reduced-motion: reduce)'),behind=canvas.current!.parentElement!;
  let frame=0,x=-999,y=-999,on=false,unwatch:(()=>void)|undefined;
  // «مستوى الحركة» on «كاملة»: the background follows the mouse; on «هادئة» it only drifts.
  const follows=()=>root.hasAttribute('data-drift')&&!reduced.matches&&root.dataset.perf!=='lite';
  const fx:FxState={mode:'',motion:'',reduced:false,pointerX:-999,pointerY:-999,pointerOn:false,scrollV:0};
  const drawn=createBackdrop(canvas.current!,()=>{fx.mode=backdropMode();fx.motion=follows()?'full':root.dataset.motion||'calm';fx.reduced=reduced.matches||root.dataset.perf==='lite';fx.pointerX=x;fx.pointerY=y;fx.pointerOn=on;return fx});
  // Set only on what shifts: the background and the calligraphy of the red bar.
  const paint=()=>{frame=0;for(const el of [behind,document.querySelector<HTMLElement>('.dk-calli')])if(el){el.style.setProperty('--ax',(x/innerWidth).toFixed(4));el.style.setProperty('--ay',(y/innerHeight).toFixed(4))}};
  const move=(e:PointerEvent)=>{on=e.pointerType==='mouse'&&follows();if(!on)return;x=e.clientX;y=e.clientY;if(!frame&&!document.hidden)frame=requestAnimationFrame(paint)};
  const press=(e:PointerEvent)=>{if(follows()&&!e.button)drawn.pulse(e.clientX,e.clientY)},leave=()=>{on=false};
  const sync=()=>{drawn.sync();if(!unwatch&&backdropMode()!=='none')unwatch=watchFrames([canvas.current])};sync();
  addEventListener('pointermove',move,{passive:true});addEventListener('pointerdown',press,{passive:true});document.addEventListener('pointerleave',leave);addEventListener('mawatheeq-appearance',sync);reduced.addEventListener('change',sync);
  return()=>{drawn.stop();unwatch?.();cancelAnimationFrame(frame);removeEventListener('pointermove',move);removeEventListener('pointerdown',press);document.removeEventListener('pointerleave',leave);removeEventListener('mawatheeq-appearance',sync);reduced.removeEventListener('change',sync)};
 },[]);
 return <Ambient canvas={canvas}/>;
}
