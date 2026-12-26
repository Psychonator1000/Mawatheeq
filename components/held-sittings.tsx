import {useState} from 'react';
import {toast} from 'sonner';
import {ArrowUpLeft,Check,Hourglass,LoaderCircle,Undo2,X} from 'lucide-react';
import {dailyRequest} from '@/lib/local-auth';
import {formatDate,todayISO} from '@/lib/domain';
import {shiftDays} from '@/lib/case-desk';
import {titled} from '@/lib/staff-accounts';
import {dropHeld,type HeldSitting} from '@/lib/report-waiting';

/** What saving a case with a sitting came to: refused, saved, or saved with the sitting left waiting to be confirmed. */
export type Saved=boolean|'held';
export const heldWhat=(h:HeldSitting)=>(h.kind==='موعد'?'موعد على جدول المكتب':h.kind==='قيد الدعوى'?'قيد الدعوى':h.kind)+(h.kind==='موعد'?'':' '+formatDate(h.date));
export const heldNext=(h:HeldSitting)=>h.next?(h.kind==='موعد'?'يوم ':'القادمة ')+formatDate(h.next)+(h.time?' · '+h.time:''):'لا جلسة تالية';

/** One's own sittings that wait for whoever confirms his reports, or came back with a word; nothing when there are none. */
export function HeldMine({rows,named=false}:{rows:HeldSitting[];/** Outside the case itself, each says its case. */named?:boolean}){
 const [busy,setBusy]=useState('');
 if(!rows.length)return null;
 const drop=async(h:HeldSitting)=>{setBusy(h.id);try{await dailyRequest('drop_sitting',{id:h.id});dropHeld(h.id);toast.success('سُحبت الجلسة')}catch(e){toast.error((e as Error).message)}finally{setBusy('')}};
 return <ul className="held-mine" aria-label="جلسات تنتظر الاعتماد">{rows.map(h=><li key={h.id} className={h.state}>{h.state==='returned'?<Undo2 size={15} aria-hidden/>:<Hourglass size={15} aria-hidden/>}
  <p><b>{named&&(h.code||h.client)?(h.code||h.client)+' · ':''}{heldWhat(h)}</b> {h.text&&<span>{h.text}</span>} <span>{heldNext(h)}</span>
   <small>{h.state==='returned'?<>أعادها {h.to?titled(h.to):'المسؤول'}: {h.note} <span>سجّلها من جديد بعد التعديل.</span></>:`تنتظر اعتماد ${h.to?titled(h.to):'المسؤول'}، ولا تظهر في القضية والرول قبله.`}</small></p>
  <button type="button" className="icon-btn" disabled={!!busy} aria-label={'سحب جلسة '+formatDate(h.date)} title="سحبها" onClick={()=>void drop(h)}>{busy===h.id?<LoaderCircle className="spin" size={15}/>:<X size={15}/>}</button></li>)}</ul>;
}

/** Confirmed into its case, or returned with a word; said in a message. */
export async function settleSitting(h:HeldSitting,action:'confirm'|'return',note=''){
 await dailyRequest(action+'_sitting',{id:h.id,...(action==='return'?{note}:{})});
 toast.success(action==='return'?'أُعيدت الجلسة إلى '+titled(h.name):'اعتُمدت الجلسة وسُجّلت'+(h.kind==='موعد'?' على جدول المكتب':' في القضية'));
}

/** A sitting waiting for this person, read and settled on its own line: what was decided, the next date, then the two buttons. */
export function WaitingSitting({h,onSettled,onOpen}:{h:HeldSitting;/** Nothing given: it could not be, and what waits is to be read again. */onSettled:(confirmed?:boolean)=>void;/** Only when this account opens the case. */onOpen?:()=>void}){
 const [note,setNote]=useState<string|null>(null),[busy,setBusy]=useState(false),who=titled(h.name),near=!!h.next&&h.next<=shiftDays(todayISO(),2);
 const act=async(action:'confirm'|'return')=>{setBusy(true);
  try{await settleSitting(h,action,note||'');onSettled(action==='confirm')}
  // Settled by someone else, or the case has one that day: said, and the list read again.
  catch(e){toast.error((e as Error).message,{duration:9000});setBusy(false);onSettled()}};
 return <li className="waiting-sitting" aria-label={`${heldWhat(h)} ${h.code}`}><div><b>{who}</b><span>{heldWhat(h)}</span>
   <span title={[h.client,h.opponent].filter(Boolean).join(' ضد ')}>{h.code||h.client||'قضية'}{h.client&&h.code?' · '+h.client:''}</span><span className={near?'near':''}>{heldNext(h)}</span>
   {note===null&&<i><button type="button" className="btn" disabled={busy} onClick={()=>setNote('')}><Undo2 size={14}/> إعادة</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void act('confirm')}>{busy?<LoaderCircle className="spin" size={14}/>:<Check size={14}/>} اعتماد</button></i>}</div>
  <p>{[h.text||'بلا قرار مكتوب',h.court].filter(Boolean).join(' · ')}{onOpen&&<button type="button" className="text-link" onClick={onOpen}><ArrowUpLeft size={13}/> فتح القضية</button>}</p>
  {note!==null&&<form onSubmit={e=>{e.preventDefault();void act('return')}}><input autoFocus aria-label="ما المطلوب تعديله؟" placeholder={'ما المطلوب من '+who+' تعديله؟'} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setNote(null)}}}/>
   <button type="button" className="btn" disabled={busy} onClick={()=>setNote(null)}>إلغاء</button><button className="btn primary" disabled={busy||!note.trim()}>{busy?<LoaderCircle className="spin" size={14}/>:<Undo2 size={14}/>} إعادة الجلسة</button></form>}</li>;
}
