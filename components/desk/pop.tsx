'use client';
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {unfold} from '@/lib/grow';

/**
 * A small menu under its button. What it holds stays mounted while it is folded, so a dialog opened from it stays open
 * after the menu closes. Pressing a button in it closes it, unless `stay` (a panel of filters).
 */
export default function Pop({button,label,className='',children,side='end',stay=false,on=false,disabled=false}:{button:ReactNode;label?:string;className?:string;children:ReactNode;side?:'start'|'end';stay?:boolean;/** Something in it is in use. */on?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false),box=useRef<HTMLSpanElement>(null);
 useEffect(()=>{if(!open)return;
  const close=(e:MouseEvent)=>{const t=e.target as Element;if(box.current&&!box.current.contains(t)&&!t.closest?.('[data-radix-popper-content-wrapper],.date-popover,.filter-select-list,[role=listbox],[role=dialog]'))setOpen(false)};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!document.querySelector('[role=alertdialog]')){e.stopPropagation();setOpen(false)}};document.addEventListener('mousedown',close);document.addEventListener('keydown',esc,true);
  return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',esc,true)}},[open]);
 useLayoutEffect(()=>{if(open)unfold(box.current?.querySelector<HTMLElement>(':scope>.dk-menu')||null,innerWidth<=900)},[open]);
 return <span className="dk-pop" ref={box} data-open={open||undefined}>
  <button type="button" className={className+(on?' on':'')} aria-label={label} title={label} aria-expanded={open} aria-haspopup="true" disabled={disabled} onClick={()=>setOpen(o=>!o)}>{button}</button>
  <span className={'dk-menu '+side+(stay?' sheet':'')} hidden={!open} onClick={e=>{if(!stay&&(e.target as Element).closest('button'))setOpen(false)}}>{children}</span></span>;
}
