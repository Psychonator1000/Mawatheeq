'use client';
import {useState} from 'react';
import {Pencil,Trash2,Check,X} from 'lucide-react';
import {formatDate,type Procedure} from '@/lib/domain';
import {isSession} from '@/lib/sessions';
import {Field,DateField} from './shared';

/**
 * The procedures recorded in a case, newest first. Whoever holds «تعديل وحذف الجلسات والإجراءات» may change or
 * remove an entry; the change is saved in the case at once. Sessions are changed from the «الجلسات» tab, where
 * removing one also cancels the hearing it scheduled.
 */
export default function ProcedureLog({procedures,canManage,busy,lawyers,onUpdate}:{procedures:Procedure[];canManage:boolean;busy:boolean;lawyers:string[];onUpdate:(id:string,p:Procedure|null)=>Promise<boolean>}){
 const [editing,setEditing]=useState<Procedure|null>(null);
 async function save(){if(!editing||!editing.text.trim())return;if(await onUpdate(editing.id,{...editing,text:editing.text.trim()}))setEditing(null)}
 async function remove(p:Procedure){if(window.confirm(`حذف هذا الإجراء من السجل نهائياً؟\n\n${formatDate(p.date)} — ${p.text}`))await onUpdate(p.id,null)}
 if(!procedures.length)return <div className="timeline"><p className="muted">لا توجد إجراءات مسجلة بعد.</p></div>;
 return <div className="timeline">{[...procedures].reverse().map(p=>editing?.id===p.id?
  <div className="timeline-item editing" key={p.id}><div className="form-grid tab-proc">
   <DateField label="تاريخ الإجراء" value={editing.date} onChange={v=>setEditing(e=>e&&{...e,date:v})}/>
   <Field label="المسؤول" value={editing.lawyer||''} onChange={v=>setEditing(e=>e&&{...e,lawyer:v})} suggestions={lawyers}/>
   <Field label="تفاصيل الإجراء" value={editing.text} onChange={v=>setEditing(e=>e&&{...e,text:v})} wide multiline/>
   <DateField label="موعد المتابعة" value={editing.followup||''} onChange={v=>setEditing(e=>e&&{...e,followup:v})}/></div>
   <div className="actions" style={{marginTop:10}}><button type="button" className="btn primary" disabled={busy||!editing.text.trim()} onClick={()=>void save()}><Check/> حفظ التعديل</button><button type="button" className="btn" disabled={busy} onClick={()=>setEditing(null)}><X/> إلغاء</button></div></div>
  :<div className="timeline-item" key={p.id}>{canManage&&!isSession(p)&&<span className="row-actions proc-actions"><button type="button" className="icon-btn" title="تعديل الإجراء" aria-label={'تعديل إجراء '+formatDate(p.date)} disabled={busy||!!editing} onClick={()=>setEditing({...p})}><Pencil size={15}/></button><button type="button" className="icon-btn danger" title="حذف الإجراء" aria-label={'حذف إجراء '+formatDate(p.date)} disabled={busy||!!editing} onClick={()=>void remove(p)}><Trash2 size={15}/></button></span>}
   <small>{formatDate(p.date)} {p.lawyer&&' · '+p.lawyer}</small><p>{p.text}</p>{p.kind&&<small>{p.kind} · </small>}{p.source&&<small>{p.source}</small>}{p.followup&&<small style={{display:'block'}}>موعد المتابعة: {formatDate(p.followup)}</small>}</div>)}</div>;
}
