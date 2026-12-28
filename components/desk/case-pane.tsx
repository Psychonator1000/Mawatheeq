'use client';
// The open case in the new cases page: a header line, one row of tabs, and under it only what the tab holds changes
// (owner, 26 December 2026: «pressing on sittings didn't keep the same consistency, it just jumped to a different shape»).
// Everything it does comes from case-detail.tsx; this is only its frame.
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode,type Ref} from 'react';
import {createPortal} from 'react-dom';
import {ArrowRight,Check,ChevronDown,ChevronLeft,ChevronRight,Gavel,LoaderCircle,MoreHorizontal,Maximize2,PanelLeft,Printer,Save,Undo2,X,type LucideIcon} from 'lucide-react';
import {Tabs,TabsList,TabsTrigger} from '@/components/ui/tabs';
import type {Step} from '../case-progress';
import type {CaseStage} from '@/lib/case-stages';
import {setDeskCase,useDeskCase} from '@/lib/desk-case';
import {usePhone} from '@/lib/use-look';
import {glide,gliding} from '@/lib/glide';
import Pop from './pop';

export type PaneTab=[id:string,label:string,icon:LucideIcon,count?:number];
/** The tabs shown by name, in the order they are used; the rest stand under «المزيد», the papers under their own. */
const FIRST=['case','sessions','files','execution','history','finance','papers','discussion','timeline'];
const SHORT:Record<string,string>={case:'البيانات',history:'الأعمال الإدارية'};

export default function CasePane({boxRef,line,title,opponent,steps,other,onStage,tabs,tab,setTab:turn,children,notices,info,menu,lastly,dirty,fresh,busy,canEdit,mark,review,onSession,onPrint,onSave,onUndo,onClose,nav,go}:{
 boxRef:Ref<HTMLElement>;line:ReactNode;title:string;opponent:string;steps:Step[];/** Said instead of the steps for a judgment outside the three courts. */other:string;onStage:(s:CaseStage)=>void;
 tabs:PaneTab[];tab:string;setTab:(t:string)=>void;children:ReactNode;notices:ReactNode;info:ReactNode;menu:ReactNode;/** Archiving and deleting, last in the menu. */lastly:ReactNode;
 dirty:boolean;/** A case not saved yet. */fresh:boolean;busy:boolean;canEdit:boolean;/** The advisor's «مراجعة واعتماد»; for the others, its small mark beside the name. */review?:ReactNode;mark?:ReactNode;onSession?:()=>void;onPrint:()=>void;onSave:()=>void;onUndo:()=>void;onClose:()=>void;
 nav?:{index:number;total:number;prev?:unknown;next?:unknown};go:(dir:'prev'|'next')=>void}){
 const setTab=gliding(turn,'inside');
 const place=useDeskCase(),[host]=useState(()=>{const d=document.createElement('div');d.className='dk-host';return d});
 const slot=place.page||place.over,over=!place.page,[details,setDetails]=useState(false),body=useRef<HTMLDivElement>(null);
 // The holder moves as it is to wherever the case shows, so nothing in it is built again.
 useLayoutEffect(()=>{slot?.append(host)},[slot,host]);
 useLayoutEffect(()=>()=>{host.remove()},[host]);
 // Each tab starts at its top.
 useEffect(()=>{body.current?.scrollTo({top:0})},[tab]);
 // A frame too narrow for every name keeps the first ones in sight and puts the last under «المزيد»; a phone slides the row instead.
 const [spare,setSpare]=useState(0),phone=usePhone();
 useEffect(()=>{const look=new ResizeObserver(()=>{const w=host.clientWidth;if(w)setSpare(w<740?3:w<900?2:0)});look.observe(host);return()=>look.disconnect()},[host]);
 const shown=phone?FIRST:FIRST.slice(0,FIRST.length-spare).concat(spare>2?['papers']:[]);
 const papers=tabs.filter(([id])=>id.startsWith('paper-')),named=shown.map(id=>tabs.find(t=>t[0]===id)).filter((t):t is PaneTab=>!!t),rest=tabs.filter(t=>!shown.includes(t[0])&&!t[0].startsWith('paper-'));
 const pick=(list:PaneTab[])=>list.map(([id,label,Icon,n])=><button key={id} type="button" className={id===tab?'cur':''} onClick={()=>setTab(id)}><Icon size={16} aria-hidden/>{label}{n?<em>{n}</em>:null}</button>);
 const under=(name:string,list:PaneTab[],side:'start'|'end'='start')=>{if(!list.length)return null;const cur=list.find(t=>t[0]===tab);return <Pop key={name} className={'dk-tab'+(cur?' cur':'')} button={<>{cur?cur[1]:name}<ChevronDown size={13} aria-hidden/></>} side={side}>{pick(list)}</Pop>};
 const at=FIRST.indexOf('papers'),before=named.filter(t=>FIRST.indexOf(t[0])<at),after=named.filter(t=>FIRST.indexOf(t[0])>at);
 const word=([id,label,,n]:PaneTab)=><TabsTrigger key={id} value={id} className="dk-tab">{SHORT[id]||label}{n?<span className="dk-n" aria-label={`(${n})`}>{n}</span>:null}</TabsTrigger>;
 return createPortal(<article className={'dk-pane'+(over?' over':'')} ref={boxRef} data-record-window tabIndex={-1} dir="rtl" aria-label={'ملف القضية: '+title}>
  <header className="dk-head">
   {!over&&<button type="button" className="dk-ic dk-back" aria-label="رجوع إلى القائمة" onClick={onClose}><ArrowRight size={19}/></button>}
   {(over||place.wide)&&<button type="button" className="dk-ic" aria-label={over?'رجوع':'إظهار القائمة'} title={over?'رجوع':'إظهار القائمة'} onClick={over?onClose:()=>glide(()=>setDeskCase({wide:false}),'record')}><ArrowRight size={17}/></button>}
   <div className="dk-who"><small>{line}</small><h1>{mark}{title}</h1><p>ضد {opponent}</p></div>
   {other?<p className="dk-other">{other}</p>:<ol className="dk-steps" aria-label="تقدم القضية">{steps.map(s=>{const inner=<><i aria-hidden>{s.state==='done'&&<Check size={11}/>}</i><b>{s.label}</b><small>{s.state==='current'||s.state==='late'?s.note||s.value:s.value}</small></>,hint=[s.value,s.note].filter(Boolean).join(' · ');
    return <li key={s.label} className={s.state} title={hint}>{s.stage?<button type="button" aria-label={'فتح سجل '+s.label} onClick={()=>onStage(s.stage!)}>{inner}</button>:inner}</li>})}</ol>}
   <span className="dk-acts">{review}{onSession&&<button type="button" className="dk-btn" onClick={onSession}><Gavel size={16} aria-hidden/>تسجيل جلسة</button>}
    {over&&nav&&nav.total>1&&<span className="dk-step" role="group" aria-label="التنقل بين القضايا"><button type="button" className="dk-ic" disabled={!nav.prev} aria-label="السابقة" title="القضية السابقة (Alt →)" aria-keyshortcuts="Alt+ArrowRight" onClick={()=>go('prev')}><ChevronRight size={17}/></button><button type="button" className="dk-ic" disabled={!nav.next} aria-label="التالية" title="القضية التالية (Alt ←)" aria-keyshortcuts="Alt+ArrowLeft" onClick={()=>go('next')}><ChevronLeft size={17}/></button></span>}
    <button type="button" className="dk-ic dk-print" aria-label="طباعة الملف" title="طباعة الملف" onClick={onPrint}><Printer size={17}/></button>
    <button type="button" className={'dk-ic'+(details?' on':'')} aria-label="التفاصيل" title="التفاصيل" aria-pressed={details} onClick={()=>glide(()=>setDetails(d=>!d),'inside')}><PanelLeft size={17}/></button>
    <Pop className="dk-ic" label="المزيد" button={<MoreHorizontal size={17}/>}>{menu}<button type="button" className="dk-phone" onClick={onPrint}><Printer/>طباعة الملف</button><hr/>{!over&&<>{nav&&nav.total>1&&<><button type="button" disabled={!nav.prev} aria-keyshortcuts="Alt+ArrowRight" onClick={()=>go('prev')}><ChevronRight/>القضية السابقة</button><button type="button" disabled={!nav.next} aria-keyshortcuts="Alt+ArrowLeft" onClick={()=>go('next')}><ChevronLeft/>القضية التالية</button></>}{!place.wide&&<button type="button" className="dk-desk" onClick={()=>glide(()=>setDeskCase({wide:true}),'record')}><Maximize2/>توسيع القضية</button>}</>}{lastly}<hr/><button type="button" onClick={onClose}><X/>إغلاق القضية</button></Pop></span>
  </header>
  <Tabs value={tab} onValueChange={setTab} dir="rtl" className="dk-tabs-frame">
   <div className="dk-tabs"><TabsList className="dk-tablist" aria-label="أقسام ملف القضية">{before.map(word)}</TabsList>{under('تحضير الأوراق',papers)}<TabsList className="dk-tablist" aria-label="بقية أقسام الملف">{after.map(word)}</TabsList>{under('المزيد',rest,'end')}</div>
   <div className="dk-mid"><div className={'dk-body case-window'+(tab==='files'?' files':'')} ref={body}>{notices}{children}</div>{details&&<aside className="dk-info" aria-label="تفاصيل القضية">{info}</aside>}</div>
  </Tabs>
  {canEdit&&(dirty||fresh)&&<footer className="dk-save"><button type="button" className="dk-btn solid" onClick={onSave} disabled={busy}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>}{fresh?'حفظ القضية':'حفظ التغييرات'}</button>
   {!fresh&&<button type="button" className="dk-btn" disabled={busy} onClick={onUndo}><Undo2 size={15}/>تراجع</button>}<span>{fresh?'قضية جديدة لم تُحفظ بعد':'تغييرات لم تُحفظ بعد'}</span></footer>}
 </article>,host);
}
