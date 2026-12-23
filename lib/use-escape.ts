import {useEffect,useRef} from 'react';

/** Escape leaves a full page (mail, the assistant). Whatever is open above it, a window or a list, takes the key first. */
export function useEscape(active:boolean,leave:()=>void){
 const run=useRef(leave);useEffect(()=>{run.current=leave});
 useEffect(()=>{if(!active)return;
  const key=(e:KeyboardEvent)=>{if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;e.preventDefault();run.current()};
  addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[active]);
}
