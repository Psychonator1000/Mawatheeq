'use client';
// Every workspace in the look of the cases page (owner, 26 December 2026: «continue the overhaul throughout the entire
// app. they don't need to follow how the cases look, just the design … button positions must be accurate to an easy work
// environment»). The workspace's own pages stand on the red bar, so a page draws no tabs of its own: it tells the bar
// where it is, how many wait on each page, and how to go. In the look before, nothing holds the bar and the page keeps
// its tabs.
import {createContext,useContext,useLayoutEffect,useRef,type ElementType,type MouseEvent,type ReactNode} from 'react';
import {ArrowLeftRight,BadgeDollarSign,Banknote,BarChart3,BookCopy,Building2,CalendarCheck2,CalendarClock,CalendarOff,ClipboardList,DoorOpen,Fingerprint,FolderSearch,FolderTree,HandCoins,History,Inbox,
 CalendarDays,ListChecks,MapPin,MessagesSquare,NotebookText,PhoneCall,Printer,Scale,SlidersHorizontal,Users,Wallet} from 'lucide-react';
import type {Department} from '@/lib/departments';
import type {BarSection} from './bar';

const one=(id:string,label:string,icon:ElementType):BarSection=>({key:id,label,icon,home:id,items:[{id,label,icon}]});
/** The pages of each workspace, in the order its day goes. The accounting books add their own groups (books.tsx). */
export const DESK_PAGES:Record<Department,BarSection[]>={
 secretary:[one('desk','المواعيد',ListChecks),one('print','الطباعة',Printer)],
 collections:[one('files','الملفات',Wallet),one('due','المتابعات',PhoneCall),one('payments','التحصيلات',HandCoins),one('print','الطباعة',Printer)],
 accounting:[one('books','الدفاتر',NotebookText),one('ledger','الحركات',BadgeDollarSign),one('payroll','الرواتب',Banknote)],
 hr:[one('employee','الموظفون',Users),one('leave','الإجازات',CalendarOff),one('attendance','الحضور',CalendarCheck2),one('pay','الرواتب',Banknote),one('devices','الأجهزة',Fingerprint),one('settings','الدوام',SlidersHorizontal)],
 archive:[one('files','الملفات',BookCopy),one('dispatch','التسليم',ClipboardList),one('custody','العهدة',ArrowLeftRight),one('requests','الطلبات',Inbox),one('locations','الخريطة',MapPin),one('log','السجل',History)],
 reception:[one('moves','الحركة',DoorOpen),one('bookings','الحجوزات',CalendarClock),one('consult','الاستشارات',MessagesSquare),one('report','التقرير',BarChart3)],
 files:[one('inbox','الوارد',Inbox),one('daily','المسح اليومي',CalendarDays),one('cases','ملفات القضايا',Scale),one('orders','أوامر الأداء',Building2),one('explore','استكشاف',FolderSearch),one('setup','المجلدات',FolderTree)],
};

export type DeskPages={here:string;go:(id:string)=>void;
 /** How many wait on a page; `alert` marks what someone must act on. */ counts?:Record<string,{n:number;alert?:boolean}>;
 /** Pages this account or this office does not have. */ hide?:string[];
 /** The bar's sections, when they are not the workspace's own list above. */ sections?:BarSection[]};
export const DeskFrame=createContext<((p:DeskPages)=>void)|null>(null);

/** Tells the red bar the workspace's pages. True in the look of the cases page: the page then draws no tabs. */
export function useDeskPages(p:DeskPages):boolean{
 const set=useContext(DeskFrame),last=useRef(p);
 const key=JSON.stringify([p.here,p.counts,p.hide,p.sections?.map(s=>[s.key,s.label,s.home,s.items.map(i=>[i.id,i.label,i.count,i.alert])])]);
 // Told before the page is drawn: the bar and the page change in one movement, and it knows which way (lib/glide.ts).
 useLayoutEffect(()=>{last.current=p});
 useLayoutEffect(()=>{set?.({...last.current,go:id=>last.current.go(id)})},[set,key]);
 return !!set;
}
/** The sections as the bar draws them: this workspace's, less what is hidden, with their counts. */
export function barOf(workspace:Department,p:DeskPages|null):BarSection[]{
 return (p?.sections||DESK_PAGES[workspace]).map(s=>({...s,items:s.items.filter(i=>!p?.hide?.includes(i.id)).map(i=>{const c=p?.counts?.[i.id];return c?{...i,count:c.n,alert:c.alert}:i})})).filter(s=>s.items.length);
}

/** A page's name at its head, as large as the cases page's, with how many it shows. In the look before: the workspace's name. */
export function DeskTitle({desk,classic,title,count,icon}:{desk:boolean;classic:ReactNode;title:string;count?:number|string;icon?:ReactNode}){
 if(!desk)return <h2>{classic}</h2>;
 return <h1 className="dk-wt">{icon}{title}{count!==undefined&&<b>{typeof count==='number'?count.toLocaleString('en'):count}</b>}</h1>;
}

/** A click anywhere on a line opens it, as on the cases page: the line's own «فتح …» button is pressed for it. Buttons,
 *  links and tick boxes on the line keep their own work, and so does selecting its words. */
export function openRow(e:MouseEvent<HTMLElement>){
 const on=e.target as HTMLElement;if(on.closest('button,a,input,label,select,textarea,summary,[role=button],[role=option]')||String(getSelection()||''))return;
 const row=on.closest<HTMLElement>('tr,.story-row');if(!row||!e.currentTarget.contains(row)||row.classList.contains('clickable')||row.classList.contains('work-row'))return;
 row.querySelector<HTMLButtonElement>('.row-open')?.click();
}
