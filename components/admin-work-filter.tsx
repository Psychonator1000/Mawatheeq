'use client';
import {useEffect,useRef,useState} from 'react';
import {ClipboardList,X} from 'lucide-react';
import {ADMIN_STATUSES} from '@/lib/domain';
import type {CaseFilters} from '@/lib/case-browse';
import {Choice,DateField} from './shared';

/**
 * «أعمال إدارية» beside the register's lists (owner, 8 December 2026: «add مؤجل - منجز - غير منجز as a filter and add a
 * filter button in main page for it to search for a range in dates»): the cases with an administrative work of the
 * status chosen, dated between the two dates chosen.
 */
export default function AdminWorkFilter({filters,onChange}:{filters:CaseFilters;onChange:(key:keyof CaseFilters,value:string)=>void}){
 const [open,setOpen]=useState(false),box=useRef<HTMLDivElement>(null);
 const set=[filters.adminStatus,filters.adminFrom,filters.adminTo].filter(Boolean).length;
 useEffect(()=>{if(!open)return;const close=(e:MouseEvent)=>{const t=e.target as Element;if(box.current&&!box.current.contains(t)&&!t.closest?.('[data-radix-popper-content-wrapper],.date-popover,[role=listbox]'))setOpen(false)};
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};document.addEventListener('mousedown',close);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',esc)}},[open]);
 return <div className="admin-filter" ref={box}>
  <button type="button" className={'btn more-filters'+(set?' on':'')} aria-expanded={open} onClick={()=>setOpen(o=>!o)}><ClipboardList size={15}/> أعمال إدارية{set?` (${set})`:''}</button>
  {open&&<div className="admin-filter-pop" role="dialog" aria-label="تصفية الأعمال الإدارية">
   <label className="field"><span>الحالة</span><Choice value={filters.adminStatus||''} empty="كل الحالات" label="حالة العمل" onChange={v=>onChange('adminStatus',v)} options={[...ADMIN_STATUSES]}/></label>
   <DateField label="من تاريخ" value={filters.adminFrom||''} onChange={v=>onChange('adminFrom',v)}/>
   <DateField label="إلى تاريخ" value={filters.adminTo||''} onChange={v=>onChange('adminTo',v)}/>
   <div className="admin-filter-foot">{!!set&&<button type="button" className="text-link" onClick={()=>{onChange('adminStatus','');onChange('adminFrom','');onChange('adminTo','')}}><X size={13}/> مسح</button>}
    <button type="button" className="btn primary" onClick={()=>setOpen(false)}>تم</button></div>
  </div>}
 </div>;
}
