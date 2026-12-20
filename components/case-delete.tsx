// Deleting a case for good, and the log of deleted cases (owner's boss, 20 December 2026: «add a delete option for a case to
// permanently delete it but add a reason behind deleting it and when»). Owners only; the reason is required and the case's
// code is typed to confirm; refused while money is recorded against the case; a whole copy is kept 30 days for «استعادة».
// Server: supabase/migrations/20270203000000_case_delete.sql.
import {useEffect,useState} from 'react';
import {LoaderCircle,RotateCcw,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from './ui/dialog';
import {caseDeleteRequest} from '@/lib/local-auth';
import {officeTime} from './office-shared';

type Check={blocked:string[];work:number;papers:number;files:number;comments:number};
type Deleted={id:string;caseId:string;code:string;client:string;opponent:string;reason:string;by:string;at:string;canRestore:boolean;until:string|null;restoredAt:string|null;restoredBy:string|null};

/** «حذف القضية نهائياً» in the case window, for the office's owners. */
export function CaseDeleteButton({caseId,code,onDeleted}:{caseId:string;code:string;onDeleted:()=>void}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="btn danger" onClick={()=>setOpen(true)}><Trash2/> حذف القضية نهائياً</button>
  {open&&<DeleteDialog caseId={caseId} code={code} onClose={()=>setOpen(false)} onDeleted={()=>{setOpen(false);onDeleted()}}/>}</>;
}

function DeleteDialog({caseId,code,onClose,onDeleted}:{caseId:string;code:string;onClose:()=>void;onDeleted:()=>void}){
 const [check,setCheck]=useState<Check|null>(null),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let live=true;caseDeleteRequest<Check>('check',{id:caseId}).then(c=>{if(live)setCheck(c)},e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[caseId]);
 async function remove(){setBusy(true);setError('');
  try{await caseDeleteRequest('delete',{id:caseId,reason,confirm});toast.success(`حُذفت القضية ${code}. يمكن استعادتها خلال 30 يوماً من «القضايا المحذوفة».`);onDeleted()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const goes=check?[check.work&&`${check.work} مهمة وجلسة`,check.papers&&`${check.papers} ورقة`,check.files&&`${check.files} ملف مرفق`,check.comments&&`${check.comments} تعليق`].filter(Boolean):[];
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog case-delete-dialog">
  <DialogHeader><DialogTitle>حذف القضية {code} نهائياً</DialogTitle><DialogDescription>تُحذف القضية وما يخصها وحدها، ويبقى سجل الحذف بسببه ووقته ومن حذفها. تبقى نسخة كاملة 30 يوماً يمكن استعادتها خلالها من «القضايا المحذوفة»، ثم لا يبقى إلا سطر السجل.</DialogDescription></DialogHeader>
  {!check&&!error&&<p role="status"><LoaderCircle className="spin" size={15}/> جارٍ الفحص…</p>}
  {check&&check.blocked.length>0&&<p className="notice" role="alert">لا تُحذف هذه القضية وعليها: {check.blocked.join('، ')}. احذف ذلك أو انقله إلى قضية أخرى أولاً.</p>}
  {check&&!check.blocked.length&&<form className="case-delete-form" onSubmit={e=>{e.preventDefault();void remove()}}>
   <p className="muted">يُحذف معها: {goes.length?goes.join('، '):'لا شيء غير بيانات القضية'}، وسجل تعديلاتها. يبقى ملفها الورقي في الأرشيف دون ربط.</p>
   <label className="field"><span>سبب الحذف</span><textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} rows={3} autoFocus placeholder="مثال: أُدخلت القضية مرتين بالخطأ"/></label>
   <label className="field"><span>للتأكيد اكتب كود القضية: <b dir="ltr">{code}</b></span><input value={confirm} onChange={e=>setConfirm(e.target.value)} dir="ltr" autoComplete="off"/></label>
   <div className="actions"><button type="submit" className="btn danger-solid" disabled={busy||reason.trim().length<3||confirm.trim()!==code}>{busy?<LoaderCircle className="spin" size={15}/>:<Trash2 size={15}/>} حذف نهائياً</button><button type="button" className="btn" disabled={busy} onClick={onClose}>إلغاء</button></div>
  </form>}
  {error&&<p className="notice" role="alert">{error}</p>}
 </DialogContent></Dialog>;
}

/** «القضايا المحذوفة»: what was deleted, why, by whom and when; restored within 30 days. Owners only. */
export function DeletedCases(){
 const [rows,setRows]=useState<Deleted[]|null>(null),[busy,setBusy]=useState('');
 const load=()=>caseDeleteRequest<Deleted[]>('list').then(setRows,e=>{setRows([]);toast.error((e as Error).message)});
 useEffect(()=>{void load()},[]);
 async function restore(d:Deleted){if(!confirm(`استعادة القضية ${d.code} وكل ما حُذف معها؟`))return;setBusy(d.id);
  try{await caseDeleteRequest('restore',{id:d.id});toast.success(`استُعيدت القضية ${d.code}.`);await load()}catch(e){toast.error((e as Error).message)}finally{setBusy('')}}
 return <section className="panel deleted-cases"><h2>القضايا المحذوفة</h2><p className="panel-note">ما حُذف نهائياً وسببه ووقته ومن حذفه. تُستعاد القضية خلال 30 يوماً من حذفها.</p>
  {!rows?<p role="status">جارٍ التحميل…</p>:!rows.length?<p className="muted">لم تُحذف أي قضية.</p>:<div className="table-wrap"><table className="office-table"><thead><tr><th>القضية</th><th>الموكل / الخصم</th><th>السبب</th><th>حذفها</th><th>الوقت</th><th/></tr></thead><tbody>
   {rows.map(d=><tr key={d.id}><td><b dir="ltr">{d.code}</b></td><td>{d.client}{d.opponent?' ضد '+d.opponent:''}</td><td>{d.reason}</td><td>{d.by}</td><td>{officeTime(d.at)}</td>
    <td>{d.restoredAt?<small className="muted">استُعيدت {officeTime(d.restoredAt)}{d.restoredBy?' · '+d.restoredBy:''}</small>:d.canRestore?<button type="button" className="btn" disabled={!!busy} onClick={()=>void restore(d)} title={d.until?'حتى '+officeTime(d.until):undefined}>{busy===d.id?<LoaderCircle className="spin" size={14}/>:<RotateCcw size={14}/>} استعادة</button>:<small className="muted">مضت 30 يوماً</small>}</td></tr>)}
  </tbody></table></div>}</section>;
}
