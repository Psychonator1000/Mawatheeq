import {useState} from 'react';
import {Check,FileText,LoaderCircle,X,Eye,Lightbulb} from 'lucide-react';
import {toast} from 'sonner';
import {departmentRequest} from '@/lib/local-auth';
import {type CollectionRecord,newDepartmentRecord} from '@/lib/departments';
import {COLLECTION_LABELS,missingFieldKeys} from '@/lib/collection-documents';
import {oddName,type DocumentData} from '@/lib/document-fields';
import {ORDER_FIELDS,clientNameOnFiles,existingOrderFile,fallbackClient,fieldsToCheck,filesPerClient,guessClient,orderSave} from '@/lib/order-import';
import {orderReading,patchOrder,useOrderReading,type OrderItem,type Only} from '@/lib/order-reading';

/**
 * The page of an order each field is read from: the request (page 1: the parties, the claim, the account, the demand's
 * date, the order's number under the judge's line), the court receipt (page 2: the order's number again, the fee) and the
 * account statement (page 4).
 */
const FIELD_PAGES:Partial<Record<keyof DocumentData,number[]>>={company:[1],defendant:[1],nationality:[1],address:[1],civilId:[1],account:[1],demandDate:[1],
 amount:[1,2],amountWords:[1,2],orderNumber:[1,2],receiptDate:[2],receiptNumber:[2],receiptFee:[2],statementDate:[4],phone:[4]};
import {EditorDialog} from './shared';

/** «أمر واحد», «أمرين», «3 أوامر», «11 أمراً»: the count of orders as Arabic says it. */
export const orders=(n:number)=>n===1?'أمر واحد':n===2?'أمرين':n<=10?`${n} أوامر`:`${n} أمراً`;

/** «من أوامر أداء (PDF)»: the chosen orders join the reading queue, which runs in the background. */
/**
 * A PDF named by the automatic number of a file that lacks a few fields is read from the pages those fields are on, not
 * whole (owner, 14 November 2026: «I have to rescan again»; 19 November 2026: three Stc files each missing one line the
 * reader slipped on, the order's number, the demand's date or the account). The rest of the order is read only if they
 * are not there.
 */
export const quickPlan=(files:CollectionRecord[])=>(file:File):Only|undefined=>{
 const auto=file.name.match(/(?<!\d)(\d{9})(?!\d)/)?.[1],have=auto&&files.find(f=>!f.archived&&(f.payload.orderAuto===auto||f.payload.fileAutoNumber===auto));
 if(!auto||!have)return undefined;
 const need=[...missingFieldKeys(have.payload).entries()].filter(([,kinds])=>kinds.includes('claim')).map(([k])=>k);
 // A misread name, or a nationality only the debtor's card may give: the whole order is read (owner, 25 November 2026).
 if(oddName(have.payload.defendant)||need.includes('nationality'))return undefined;
 const pages=need.map(k=>FIELD_PAGES[k as keyof DocumentData]);
 return need.length&&pages.every(Boolean)?{pages:[...new Set(pages.flat() as number[])].sort((a,b)=>a-b),auto,need}:undefined;
};

export default function OrderImport({files=[]}:{files?:CollectionRecord[]}){
 const only=quickPlan(files);
 function pick(chosen:FileList|null){
  const pdfs=[...(chosen||[])].filter(f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf');
  if(!pdfs.length){toast.error('اختر ملفات PDF لأوامر الأداء.');return}
  orderReading.start(pdfs,only);
  const quick=pdfs.filter(f=>only(f)).length;
  toast.success(`بدأت قراءة ${orders(pdfs.length)} في الخلفية${quick?`، منها ${quick} تُقرأ من صفحات ما ينقصها وحدها`:''}. يمكنك متابعة عملك.`);
 }
 return <label className="btn"><FileText size={16}/> من أوامر أداء (PDF)<input type="file" accept="application/pdf,.pdf" multiple className="upload-input" aria-label="ملفات PDF لأوامر الأداء" onChange={e=>{pick(e.target.files);e.target.value=''}}/></label>;
}

/**
 * The reading's bar on the page (how far it has got, stop, review) and the review of the orders read: their fields shown
 * for checking (doubtful ones marked), and the files created only when the person confirms. An order whose automatic
 * number is already on a file completes that file's empty fields instead.
 */
export function OrderReadingPanel({files,clients,onDone}:{files:CollectionRecord[];clients:{id:string;name:string}[];onDone:()=>void}){
 const {items,running,open}=useOrderReading();
 const [saving,setSaving]=useState(false);
 // A file already made for this order (from the client's list of orders) is completed rather than made again.
 // Without the automatic number (the scan missed it), the same payment order for the same debtor is that file too: it
 // made a second file for one order once (owner, 14 November 2026: «so that we don't find dups»).
 const existingFile=(d?:DocumentData)=>existingOrderFile(d,files);
 const existing=(d?:DocumentData)=>!!existingFile(d);
 // What reading the order again would add to the file it completes: only its empty fields (owner, 14 November 2026: «any
 // file that exists fully should be skipped»). A complete file is left as it is, with nothing saved.
 const adds=(have:CollectionRecord,payload:CollectionRecord['payload'])=>Object.keys(payload).filter(k=>JSON.stringify(payload[k as keyof typeof payload])!==JSON.stringify(have.payload[k as keyof typeof have.payload])).length;
 const fieldsAr=(n:number)=>n===1?'حقلاً واحداً':n===2?'حقلين':n%100>=3&&n%100<=10?`${n} حقول`:`${n} حقلاً`;
 // The client is taken from the file this order completes, or guessed from the creditor's name, until it is chosen; an
 // order whose creditor the scan could not read goes to the client of the others (owner, 14 November 2026: «make a
 // fall back to the correct client name so that we don't find dups»).
 const held=filesPerClient(files);
 const guessed=(i:OrderItem)=>existingFile(i.data)?.payload.clientEntityId||guessClient(i.data?.company||'',clients,held);
 const clientOf=(i:OrderItem)=>i.client??(guessed(i)||fallbackClient(items.filter(x=>x.status==='ready'&&!x.client).map(guessed),held));
 // With a client, the creditor is written as that client's other files write it («… ( Stc)»), never as the scan read it.
 // A file read from one page shows the saved file's details with what that page added.
 const shown=(i:OrderItem):DocumentData|undefined=>{
  const have=i.only&&i.data?existingFile(i.data):undefined;
  const d=i.data&&have?{...i.data,...Object.fromEntries(ORDER_FIELDS.map(([k])=>[k,String(i.data![k]??'').trim()||String(have.payload[k as keyof typeof have.payload]??'')])),phone:i.data.phone||String(have.payload.phone||'')}:i.data;
  const name=d&&clientNameOnFiles(clientOf(i),files,clients);return d&&name?{...d,company:name}:d};
 const ready=items.filter(i=>i.status==='ready'&&!i.skip),done=items.filter(i=>i.status==='ready'||i.status==='failed').length;
 const reading=items.filter(i=>i.status==='reading'),current=reading[0],waiting=items.filter(i=>i.status==='waiting').length;
 const overall=items.length?Math.round((done+reading.reduce((t,i)=>t+i.progress/100,0))/items.length*100):0;
 async function create(){
  setSaving(true);const failed:string[]=[],saved:string[]=[];let made=0,unchanged=0;
  for(const i of ready){
   // The client's own details (civil and commercial register numbers, e-mail) are the same on every file: they come
   // from the latest file of the same client, so nobody types them again.
   const out=orderSave(shown(i)!,'أمر أداء (PDF): '+i.file.name,clientOf(i),files,clients);
   try{
    if(!out){unchanged++;saved.push(i.id);continue}
    if(out.have)await departmentRequest('save_record',{workspace:'collections',record:{...out.have,payload:out.payload}});
    else await departmentRequest('save_record',{workspace:'collections',record:newDepartmentRecord('collections','file',out.payload)});
    made++;saved.push(i.id)}
   catch(e){failed.push(`${i.file.name}: ${(e as Error).message}`)}
  }
  setSaving(false);orderReading.remove(saved);if(made)onDone();
  if(made)toast.success(`حُفظ ${made} ملف تحصيل. اطبعها من «طباعة الحافظة والدعوى».`);
  if(unchanged)toast.success(`${unchanged===1?'ملف واحد كان':unchanged===2?'ملفان كانا':unchanged%100>=3&&unchanged%100<=10?unchanged+' ملفات كانت':unchanged+' ملفاً كان'} مكتملاً فلم يتغير.`);
  if(failed.length)toast.error(failed.join(' · '));
 }
 if(!items.length)return null;
 const allDone=!running&&!waiting;
 return <>
  <div className="order-reading" role="status" aria-label="قراءة أوامر الأداء">
   <div className="order-reading-text">{running?<LoaderCircle className="spin" size={15}/>:<FileText size={15}/>}
    <b>{allDone?`اكتملت قراءة ${items.length===1?'أمر الأداء':orders(items.length)}`:`قراءة أوامر الأداء: ${done} من ${items.length}`}</b>
    <small>{current?(reading.length>1?`يقرأ ${orders(reading.length)} معاً: ${reading.map(i=>i.file.name).join('، ')}`:`${current.file.name} · ${current.message}`):allDone?`جاهز للمراجعة: ${ready.length}${items.some(i=>i.status==='failed')?` · تعذرت القراءة: ${items.filter(i=>i.status==='failed').length}`:''}`:waiting?'متوقفة':''}</small></div>
   <div className="order-reading-bar" aria-hidden><i style={{width:overall+'%'}}/></div>
   <div className="order-reading-acts">
    <button type="button" className="btn primary" disabled={!ready.length&&!items.some(i=>i.status==='failed')} onClick={()=>orderReading.open(true)}><Eye size={14}/> مراجعة وحفظ{ready.length?` (${ready.length})`:''}</button>
    {running?<button type="button" className="btn" onClick={()=>orderReading.stop()}><X size={14}/> إيقاف</button>
     :waiting?<button type="button" className="btn" onClick={()=>orderReading.resume()}>متابعة القراءة</button>
     :<button type="button" className="btn" onClick={()=>orderReading.remove()} title="إزالة الأوامر المقروءة دون حفظ">تجاهل</button>}
   </div>
  </div>
  {open&&<EditorDialog title="ملفات تحصيل من أوامر الأداء" description={(running?`القراءة مستمرة في الخلفية (${done} من ${items.length}). `:'')+'راجع الحقول المظللة قبل الحفظ؛ الأمر الذي له ملف بالرقم الآلي نفسه يكمّل الحقول الفارغة في ذلك الملف فقط.'} busy={saving} onClose={()=>orderReading.open(false)}>
   <div className="order-import">
    {items.map(i=>{const d=shown(i),check=d?fieldsToCheck(d):[],dup=existing(d),linked=!!(d&&clientOf(i)&&clientNameOnFiles(clientOf(i),files,clients));
     return <section key={i.id} className={'order-card'+(i.skip?' skipped':'')} aria-label={i.file.name}>
      <header className="order-card-head"><b>{i.file.name}</b>
       {i.status==='reading'&&<span className="tag" role="status"><LoaderCircle className="spin" size={13}/> {i.message} ({Math.round(i.progress)}%)</span>}
       {i.status==='waiting'&&<span className="tag">بانتظار القراءة</span>}
       {i.status==='failed'&&<><span className="tag red" role="alert">تعذرت القراءة: {i.error}</span><button type="button" className="btn" onClick={()=>orderReading.retry(i.id)}>إعادة القراءة</button><button type="button" className="btn" title="يقرأ صفحات الأمر من صورها على جهاز المساعد، ثم تراجعها هنا قبل الحفظ" onClick={()=>void orderReading.assist(i.id)}><Lightbulb size={14}/> اقرأه بالمساعد</button></>}
       {i.status==='ready'&&(dup?(()=>{const have=existingFile(d)!,o=orderSave(shown(i)!,'',clientOf(i),files,clients),n=o?adds(have,o.payload as CollectionRecord['payload']):0;return n?<span className="tag">يكمّل الملف الموجود بهذا الرقم الآلي: يضيف {fieldsAr(n)}</span>:(()=>{
        // «مكتمل» only for a file that can be printed; otherwise the reading added nothing and the file still lacks something (owner, 14 November 2026).
        const lacks=[...missingFieldKeys(have.payload).entries()].filter(([,kinds])=>kinds.includes('claim')).map(([k])=>k==='amountWords'?'المبلغ كتابة':COLLECTION_LABELS[k]||k);
        return lacks.length?<span className="tag amber" title="اكتب الناقص في الحقول أدناه ثم احفظ">لا جديد في هذه القراءة · ينقص الملف: {lacks.join('، ')}</span>:<span className="tag green">مكتمل · لن يتغير شيء</span>})()})():check.length?<span className="tag amber">{check.length} حقل للمراجعة</span>:<span className="tag green">جاهز</span>)}
       {i.status==='ready'&&<label className="checkbox-line"><input type="checkbox" checked={!i.skip} onChange={e=>patchOrder(i.id,{skip:!e.target.checked})}/> {dup?'إكمال الملف':'إنشاء ملف'}</label>}
      </header>
      {d&&!i.skip&&<div className="order-fields">
       <label className="field"><span>الموكل</span><select value={clientOf(i)} onChange={e=>patchOrder(i.id,{client:e.target.value})} aria-label={'الموكل · '+i.file.name}><option value="">بلا ربط</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
       {ORDER_FIELDS.map(([k,label])=><label key={k} className={'field'+(check.includes(k)?' needs-check':'')+(k==='address'?' wide':'')}><span>{label}</span>
        <input value={String(d[k]??'')} dir={/Date$|amount|Fee|Auto|civilId|account|receiptNumber|orderNumber/.test(k)?'ltr':undefined} aria-label={label+' · '+i.file.name}
         readOnly={k==='company'&&linked} title={k==='company'&&linked?'يُكتب كما في ملفات الموكل المختار. غيّر «الموكل» لتغييره.':undefined}
         onChange={e=>patchOrder(i.id,{data:{...i.data!,[k]:e.target.value}})}/></label>)}
      </div>}
     </section>})}
   </div>
   <div className="actions">
    <button className="btn primary" disabled={saving||!ready.length} onClick={()=>void create()}>{saving?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>} حفظ {ready.length} ملف</button>
    {running&&<button className="btn" onClick={()=>orderReading.stop()}><X size={16}/> إيقاف القراءة</button>}
    <button className="btn" disabled={saving} onClick={()=>orderReading.open(false)}>{running?'متابعة العمل والقراءة مستمرة':'إغلاق'}</button>
   </div>
  </EditorDialog>}
 </>;
}
