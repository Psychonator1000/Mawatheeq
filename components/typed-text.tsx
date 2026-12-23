'use client';
import {useEffect,useState} from 'react';

const still=()=>typeof window!=='undefined'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** An answer written out word by word (owner, 24 December 2026: «can you add a typing animation»). The words still to come
 *  hold their place, so nothing below moves; a click shows it whole, and it never takes longer than a few seconds. */
export function TypedText({text,animate,onDone}:{text:string;animate:boolean;onDone?:()=>void}){
 const words=text.split(/(?<=\s)/),[n,setN]=useState(0),on=animate&&n<words.length&&!still();
 useEffect(()=>{
  if(!on)return;
  const every=Math.min(45,5000/words.length),start=performance.now()-n*every;
  const t=setInterval(()=>setN(Math.floor((performance.now()-start)/every)+1),30);
  return()=>clearInterval(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the pace is set once for a text
 },[on,text]);
 useEffect(()=>{if(animate&&!on)onDone?.()},[animate,on,onDone]);
 const paragraphs=text.split(/\n\s*\n/),starts=paragraphs.map((_,i)=>paragraphs.slice(0,i).reduce((s,p)=>s+p.split(/(?<=\s)/).length,0));
 return <div className={on?'typed on':'typed'} onClick={on?()=>setN(words.length):undefined}>{paragraphs.map((p,i)=>{
  const w=p.split(/(?<=\s)/),k=on?Math.max(0,Math.min(w.length,n-starts[i])):w.length;
  return <p key={i} dir="auto">{w.slice(0,k).join('')}{on&&k>0&&k<w.length&&<b className="typed-caret" aria-hidden/>}{k<w.length&&<span className="typed-rest">{w.slice(k).join('')}</span>}</p>})}</div>;
}
/** What is being read while the answer is awaited, one line after another, typed and wiped as it goes. */
export function WaitingLines({lines}:{lines:string[]}){
 const [at,setAt]=useState(0),quiet=still(),HOLD=34;
 useEffect(()=>{const t=setInterval(()=>setAt(x=>x+1),quiet?120:45);return()=>clearInterval(t)},[quiet]);
 // Each line for as long as it takes to type and be read; the last one stays, since it is what is still going on.
 let left=at,i=0;while(i<lines.length-1&&left>=lines[i].length+HOLD){left-=lines[i].length+HOLD;i++}
 const line=lines[i]||'';
 return <p className="typed-wait" dir="auto" role="status" aria-label={lines[lines.length-1]}><span aria-hidden>{quiet?line:line.slice(0,left)}<b className="typed-caret"/></span></p>;
}
