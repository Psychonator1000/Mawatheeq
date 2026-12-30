'use client';
// The red bar of the cases and files pages (owner, 26 December 2026: «have the main icons show, then when you hover, you
// can expand these sections, if you move your mouse away, keep the expanded icons showing»). It is one bar throughout:
// pointing at it only makes it wider, so the names have room beside the icons, and a section unfolds under its own icon
// and stays unfolded after the mouse leaves. The bell and the other quiet icons are in one small box at the top left of every
// page, the bell first (owner, 28 December 2026: «boss wants notifications to be back to the top»), and the office's mark
// goes back to choosing a workspace («this should take me back to choosing workspace»).
import {useContext,useEffect,useLayoutEffect,useRef,useState,type ElementType,type ReactNode} from 'react';
import {ChevronDown,Menu,X} from 'lucide-react';
import {brandMarkSvg} from '@/lib/brand-mark';
import {usePhone} from '@/lib/use-look';
import {glide} from '@/lib/glide';
import {slideIn} from '@/lib/grow';
import {CLOSE_MENU} from './dress';
import {AccountContext} from '../account-menu';

export type BarItem={id:string;label:string;icon:ElementType;count?:number;alert?:boolean};
/** `home`: the page its icon opens. A section of one page has nothing to unfold. */
export type BarSection={key:string;label:string;icon:ElementType;home:string;items:BarItem[]};

const MARK=brandMarkSvg(),OPEN='mawatheeq.bar-open';
const readOpen=():string[]=>{try{const v=JSON.parse(localStorage.getItem(OPEN)||'[]');return Array.isArray(v)?v:[]}catch{return []}};
const badge=(n:number)=>n>99?'99+':n;

export default function DeskBar({label,sections,foot,here,go,bell,tools,account}:{label:string;sections:BarSection[];
 /** The page kept at the bar's foot («الإعدادات»). */ foot?:BarItem;
 /** The page shown now. */ here:string;go:(id:string)=>void;
 /** What rings: first in the box at the top, and the only one there on a phone. */ bell?:ReactNode;
 /** Search, the chat and the other quiet icons. */ tools:ReactNode;account:ReactNode}){
 const phone=usePhone(),leave=useContext(AccountContext)?.onSwitchWorkspace,top=useRef<HTMLDivElement>(null);
 // The first line of every page leaves the box its room.
 useEffect(()=>{const el=top.current,host=el?.parentElement;if(!el||!host)return;const tell=()=>host.style.setProperty('--top-w',el.offsetWidth+'px'),watch=new ResizeObserver(tell);tell();watch.observe(el);return()=>watch.disconnect()},[]);
 const [open,setOpen]=useState<string[]>(readOpen),[keys,setKeys]=useState(false),[menu,setMenu]=useState(false);
 const bar=useRef<HTMLElement>(null);useLayoutEffect(()=>{if(menu)slideIn(bar.current?.querySelector<HTMLElement>('.dk-in'))},[menu]);
 // A page opened over the others from the open menu takes the menu's place, with the bar at the screen's foot again.
 useEffect(()=>{const on=()=>setMenu(false);addEventListener(CLOSE_MENU,on);return()=>removeEventListener(CLOSE_MENU,on)},[]);
 // With as many sections as the books have, unfolding one folds the others, so all of them stay in sight.
 const alone=sections.length>8;
 const fold=(key:string,shut:boolean)=>setOpen(o=>{const next=[...o.filter(k=>k!==key&&(shut||!alone||!sections.some(s=>s.key===k))),...(shut?[]:[key])];try{localStorage.setItem(OPEN,JSON.stringify(next))}catch{/* this visit only */}return next});
 const visit=(id:string)=>glide(()=>{setMenu(false);go(id)});
 const main=(s:BarSection)=>{const at=s.items.some(i=>i.id===here),many=s.items.length>1,un=many&&(menu||open.includes(s.key)),alerts=s.items.reduce((n,i)=>n+(i.alert&&i.count||0),0);
  // The icon opens the section's page and unfolds it; pressed again on that page, it folds.
  const press=()=>{if(many&&!menu){if(!un)fold(s.key,false);else if(here===s.home){fold(s.key,true);return}}visit(s.home)};
  return <div key={s.key} className={'dk-sec'+(at?' at':'')+(un?' open':'')}>
   <div className="dk-main"><button type="button" className="dk-go" onClick={press} aria-current={here===s.home?'page':undefined}><s.icon size={20} strokeWidth={1.7} aria-hidden/><b className="dk-nm">{s.label}</b>{alerts>0&&<em>{badge(alerts)}</em>}</button>
    {many&&<button type="button" className="dk-arr" aria-expanded={un} aria-label={(un?'طي ':'فتح ')+s.label} onClick={()=>fold(s.key,un)}><ChevronDown size={16} aria-hidden/></button>}</div>
   {many&&<div className="dk-subs" inert={!un}><div>{s.items.map(i=><button key={i.id} type="button" title={i.label} className={i.id===here?'cur':''} aria-current={i.id===here?'page':undefined} onClick={()=>visit(i.id)}><i.icon size={16} strokeWidth={1.7} aria-hidden/><b>{i.label}</b>{!!i.count&&<em className={i.alert?'al':''}>{i.count.toLocaleString('en')}</em>}</button>)}</div></div>}
  </div>};
 // Reached with the keyboard, the bar widens as it does under the mouse.
 return <><nav className={'dk-bar'+(alone?' many':'')+(keys?' wide':'')+(menu?' menu':'')} aria-label={label} ref={bar}
  onFocus={e=>{if((e.target as HTMLElement).matches(':focus-visible'))setKeys(true)}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setKeys(false)}} onKeyDown={e=>{if(e.key==='Escape'&&menu)setMenu(false)}}>
  <div className="dk-in"><span className="dk-calli" aria-hidden/>{leave?<button type="button" className="dk-logo" aria-label="اختيار مساحة العمل" title="اختيار مساحة العمل" onClick={leave} dangerouslySetInnerHTML={{__html:MARK}}/>:<span className="dk-logo" role="img" aria-label="مواثيق" dangerouslySetInnerHTML={{__html:MARK}}/>}
   <button type="button" className="dk-close" aria-label="إغلاق القائمة" onClick={()=>setMenu(false)}><X size={20}/></button>
   <div className="dk-secs">{sections.map(main)}</div>
   <div className="dk-low">{phone&&<div className="dk-quiet" onClick={()=>setMenu(false)}>{tools}</div>}
    {foot&&<div className={'dk-sec'+(here===foot.id?' at':'')}><div className="dk-main"><button type="button" className="dk-go" onClick={()=>visit(foot.id)} aria-current={here===foot.id?'page':undefined}><foot.icon size={20} strokeWidth={1.7} aria-hidden/><b className="dk-nm">{foot.label}</b></button></div></div>}
    <div className="dk-me">{account}</div></div></div>
  {/* On a phone the bar lies at the foot of the screen, and the rest opens over the page. */}
  <div className="dk-strip">{sections.slice(0,4).map(s=>{const n=s.items.reduce((t,i)=>t+(i.alert&&i.count||0),0);return <button key={s.key} type="button" className={s.items.some(i=>i.id===here)?'on':''} onClick={()=>visit(s.home)}><s.icon size={20} strokeWidth={1.7} aria-hidden/>{s.label}{n>0&&<em>{badge(n)}</em>}</button>})}
   <button type="button" className={sections.slice(0,4).some(s=>s.items.some(i=>i.id===here))?'':'on'} aria-expanded={menu} onClick={()=>setMenu(true)}><Menu size={20} strokeWidth={1.7} aria-hidden/>القائمة</button></div>
 </nav>
 <div className="dk-top dk-quiet" ref={top}>{bell}{!phone&&tools}</div></>;
}
