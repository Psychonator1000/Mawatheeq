'use client';
// «تحضير الملفات» in the case window (owner, 9 December 2026): each kind of paper has its tab; a tab lists that kind's
// papers of the case and opens one to write. A note, once written, is sent straight to the secretaries' «ready to
// print» list (owner, 10 December 2026: «just like the hafza and mothakera but without their additional steps»), and
// what happened at the sitting is written on screen after it (in place of the blue handwriting) and saved into the
// case's sessions; the other papers go to be approved and reviewed, then the secretaries print them.
import {lazy,Suspense,useEffect,useState} from 'react';
import {ArrowDown,ArrowUp,CheckCheck,Eye,Gavel,LoaderCircle,Plus,Printer,RotateCcw,Save,Send,ShieldCheck,Trash2,X} from 'lucide-react';
import {toast} from 'sonner';
import {paperRequest,officeRequest} from '@/lib/local-auth';
import type {Saved} from './held-sittings';
import {getWordTemplate} from '@/lib/client-api';
import {paperDocx} from '@/lib/paper-word';
import {ACTION_LABEL,KIND_LABEL,STATUS_LABEL,STATUS_TONE,newFields,pagesLine,paperDate,paperFileName,paperNeeds,
 type Paper,type PaperFields,type PaperKind,type Party,type Person} from '@/lib/papers';
import {DECISIONS,EXPERT_DECISIONS,decisionOf,nextSessionTitle,nextVenue,sessionProcedure,type Venue} from '@/lib/sessions';
import {type CaseRecord,type Procedure,formatDate,todayISO} from '@/lib/domain';
import {LEVEL_TITLE,currentLevel} from '@/lib/case-stages';
import {paperFocus} from '@/lib/open-record';
import type {WorkItem} from '@/lib/office';
import {DateField} from './shared';
import Needs from './needs';
import type {WordItem} from './departments/word-preview';

const WordPreview=lazy(()=>import('./departments/word-preview'));

export type PapersMeta={manager:boolean;canEdit:boolean;approver:Person|null;reviewer:Person|null};
/** The paper as a Word file in the office's layout. */
export async function paperWord(p:{id:string;kind:PaperKind;fields?:PaperFields;sittingDate?:string|null}):Promise<WordItem>{
 const PizZip=(await import('pizzip')).default,tpl=await getWordTemplate('bundle');
 const bytes=paperDocx(PizZip as never,tpl,p.kind,p.fields!);
 return {id:p.id,name:paperFileName(p),kind:'bundle',label:KIND_LABEL[p.kind],blob:new Blob([bytes as BlobPart],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})};
}
const when=(iso:string)=>{const d=new Date(iso);return Number.isNaN(+d)?'':new Intl.DateTimeFormat('ar-KW',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'}).format(d)};

/** Names with their roles, one line each, added and removed in place. */
function Parties({label,value,onChange,disabled}:{label:string;value:Party[];onChange:(v:Party[])=>void;disabled:boolean}){
 const set=(i:number,k:keyof Party,v:string)=>onChange(value.map((p,j)=>j===i?{...p,[k]:v}:p));
 return <fieldset className="paper-parties" disabled={disabled}><legend>{label}</legend>
  {value.map((p,i)=><div className="paper-party" key={i}><input aria-label={label+' — الاسم '+(i+1)} placeholder="الاسم" value={p.name} onChange={e=>set(i,'name',e.target.value)}/>
   <input aria-label={label+' — الصفة '+(i+1)} placeholder="الصفة" value={p.role} onChange={e=>set(i,'role',e.target.value)}/>
   {value.length>1&&<button type="button" className="icon-btn" aria-label={'حذف '+(p.name||'السطر')} title="حذف" onClick={()=>onChange(value.filter((_,j)=>j!==i))}><X size={14}/></button>}</div>)}
  <button type="button" className="text-link" onClick={()=>onChange([...value,{name:'',role:value.at(-1)?.role||''}])}><Plus size={13}/> إضافة اسم</button>
 </fieldset>;
}
const Text=({label,value,onChange,rows=2,wide=rows>1,placeholder=''}:{label:string;value:string;onChange:(v:string)=>void;rows?:number;wide?:boolean;placeholder?:string})=>
 <label className={'field'+(wide?' wide':'')}><span>{label}</span>{rows>1?<textarea rows={rows} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>:<input value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/>}</label>;

export default function CasePapers({kind,c,papers,meta,userName,people,canSchedule,assigneeId,work,onPapers,onRecordSession,onUpdateSession,onOfficeChanged}:{
 kind:PaperKind;c:CaseRecord;papers:Paper[];meta:PapersMeta;userName:string;people:Person[];canSchedule:boolean;assigneeId:string;work:WorkItem[];
 onPapers:(next:Paper[])=>void;onRecordSession:(p:Procedure)=>Promise<Saved>;onUpdateSession:(id:string,p:Procedure)=>Promise<Saved>;onOfficeChanged:()=>void}){
 const mine=papers.filter(p=>p.kind===kind);
 const [openId,setOpenId]=useState<string>(()=>{const f=paperFocus.id;if(f&&mine.some(p=>p.id===f)){paperFocus.id='';return f}return mine[0]?.id||''});
 const open=mine.find(p=>p.id===openId);
 const [draft,setDraft]=useState<{fields:PaperFields;title:string;sittingDate:string}|null>(null);
 const [busy,setBusy]=useState(''),[preview,setPreview]=useState<WordItem|null>(null),[returning,setReturning]=useState(''),[asking,setAsking]=useState(false);
 // The open paper's contents being written; reloaded when another paper opens or a newer copy arrives.
 useEffect(()=>{setDraft(open?.fields?{fields:structuredClone(open.fields),title:open.title,sittingDate:open.sittingDate||open.fields.sittingDate||''}:null)},[open?.id,open?.revision]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!open&&mine[0])setOpenId(mine[0].id)},[mine.length]);// eslint-disable-line react-hooks/exhaustive-deps
 const put=(p:Paper)=>onPapers(papers.some(x=>x.id===p.id)?papers.map(x=>x.id===p.id?p:x):[p,...papers]);
 const level=currentLevel(c);
 const nextSitting=()=>{const w=work.filter(x=>x.caseId===c.id&&x.kind==='hearing'&&x.status!=='done'&&x.status!=='cancelled'&&x.dueDate>=todayISO()).sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0];return w?.dueDate||''};
 async function create(){
  setBusy('create');
  try{const fields=newFields(kind,{...c,clientEntityName:c.clientEntityName},level,nextSitting());
   if(kind==='note')fields.attendedBy='';
   const p=await paperRequest<Paper>('save',{paper:{caseId:c.id,kind,title:fields.title,sittingDate:fields.sittingDate,fields}});
   put(p);setOpenId(p.id);toast.success(kind==='note'?'أُنشئت النوتة؛ أرسلها للطباعة حين تكتمل':'أُنشئت المسودة')}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 const dirty=!!open&&!!draft&&(JSON.stringify(draft.fields)!==JSON.stringify(open.fields)||draft.title!==open.title||(draft.sittingDate||'')!==(open.sittingDate||''));
 async function save(quiet=false):Promise<Paper|null>{
  if(!open||!draft)return null;if(!dirty)return open;
  setBusy('save');
  try{const p=await paperRequest<Paper>('save',{was:open.status,paper:{id:open.id,revision:open.revision,title:draft.title,sittingDate:draft.sittingDate,fields:{...draft.fields,sittingDate:draft.sittingDate}}});
   put(p);if(!quiet)toast.success(p.status!==open.status&&p.status==='draft'?'حُفظت، وعادت مسودة لتُعتمد من جديد':'حُفظت الورقة');return p}
  catch(e){toast.error((e as Error).message);return null}finally{setBusy('')}
 }
 async function step(action:'send'|'approve'|'review'|'return'|'printed',note=''){
  if(!open)return;const saved=await save(true);if(!saved)return;
  setBusy(action);
  try{const p=await paperRequest<Paper>(action,{id:saved.id,revision:saved.revision,note});put(p);
   toast.success({send:p.kind==='note'?'أُرسلت للطباعة؛ تظهر للسكرتارية':'أُرسلت إلى '+(p.approver?.name||'المعتمد')+' لاعتمادها',approve:'اعتُمدت وأُرسلت إلى '+(p.reviewer?.name||'المراجع')+' لمراجعتها',review:'رُوجعت وأصبحت جاهزة للطباعة؛ تظهر للسكرتارية',return:'أُعيدت إلى كاتبها مع ملاحظتك',printed:'سُجلت طباعتها'}[action]);setReturning('')}
  catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function assign(k:'approver'|'reviewer',id:string){
  if(!open)return;setBusy('assign');
  try{put(await paperRequest<Paper>('assign',{id:open.id,[k]:id}))}catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function remove(){
  if(!open||!confirm('حذف هذه الورقة نهائياً؟'))return;setBusy('delete');
  try{await paperRequest('delete',{id:open.id});onPapers(papers.filter(p=>p.id!==open.id));setOpenId('')}catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 async function showWord(){
  if(!open||!draft)return;setBusy('word');
  try{setPreview(await paperWord({id:open.id,kind,fields:{...draft.fields,sittingDate:draft.sittingDate},sittingDate:draft.sittingDate}))}catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 // The sitting's result goes into the case's sessions: a new session the first time, the same one when changed later;
 // the next sitting is put on the office's calendar, as «تسجيل جلسة» does.
 async function recordResult(){
  if(!open||!draft)return;const f=draft.fields,venue=(f.venue==='إدارة الخبراء'?'إدارة الخبراء':'المحكمة') as Venue;
  const details=[f.sessionNotes&&'ملاحظات: '+f.sessionNotes,f.opponentsPresent&&'حضر من الخصوم: '+f.opponentsPresent,f.ourSubmissions&&'قدمنا: '+f.ourSubmissions,f.theirSubmissions&&'قدم الخصوم: '+f.theirSubmissions,f.attendedBy&&'الحاضر: '+f.attendedBy].filter(Boolean).join(' · ');
  const input={date:draft.sittingDate,venue,court:String(c.court||''),decision:f.decision||'',details,nextDate:f.nextDate||'',nextTime:'',recordedBy:userName};
  const existing=f.sessionId&&c.procedures.find(p=>p.id===f.sessionId);
  const proc=sessionProcedure(input,existing?existing.id:undefined);
  setBusy('session');
  try{
   const ok=existing?await onUpdateSession(existing.id,proc):await onRecordSession(proc);if(!ok)return;
   const fields={...f,sessionId:proc.id};
   const p=await paperRequest<Paper>('save',{paper:{id:open.id,revision:open.revision,title:draft.title,sittingDate:draft.sittingDate,fields:{...fields,sittingDate:draft.sittingDate}}});put(p);
   if(!existing&&canSchedule){
    if(ok!=='held')for(const w of work.filter(w=>w.caseId===c.id&&w.kind==='hearing'&&w.dueDate===input.date&&w.status!=='done'&&w.status!=='cancelled'))
     await officeRequest('save_work',{item:{...w,status:'done',completionNote:proc.text}}).catch(()=>undefined);
    if(proc.followup){const next=nextVenue(input);
     await officeRequest('save_work',{item:{id:crypto.randomUUID(),revision:0,caseId:c.id,title:nextSessionTitle(input,LEVEL_TITLE[level],c),kind:'hearing',dueDate:proc.followup,dueTime:'',assigneeId,
      priority:decisionOf(input.venue,input.decision)?.next==='judgment'?'urgent':'normal',status:'open',location:next==='إدارة الخبراء'?'إدارة الخبراء':input.court,notes:'القرار السابق: '+proc.text,completionNote:''}})
      .catch(e=>toast.error('سُجلت الجلسة، لكن تعذر إضافة الجلسة التالية: '+(e as Error).message));}
    onOfficeChanged();
   }
   if(ok!=='held')toast.success(existing?'عُدلت الجلسة في سجل القضية':'سُجلت الجلسة في سجل القضية'+(proc.followup?' والجلسة التالية '+formatDate(proc.followup):''));
  }catch(e){toast.error((e as Error).message)}finally{setBusy('')}
 }
 const set=<K extends keyof PaperFields>(k:K,v:PaperFields[K])=>setDraft(d=>d&&{...d,fields:{...d.fields,[k]:v}});
 const f=draft?.fields;
 const status=open?.status;
 // Every paper is printed by the secretaries (owner, 10 December 2026: «all here applies for the secretaire»): until it is
 // ready to print, the case window only shows it.
 const printable=status==='ready'||status==='printed';
 // Who may write now (the server checks the same): anyone on the case for a note; the case's people for a draft, the
 // approver or reviewer at their turn, the managers always. Writing after approval sends it back to be approved again.
 const canWrite=!!open&&(kind==='note'||meta.canEdit||meta.manager||(status==='approval'&&open.approver?.name===userName)||(status==='review'&&open.reviewer?.name===userName));
 // Who approves and reviews: the writer chooses while it is a draft (owner, 10 December 2026), a manager at any time.
 const canAssign=meta.manager||(status==='draft'&&canWrite&&people.length>0);
 const myTurn=(who:Person|null)=>meta.manager||who?.name===userName;
 const needs=f?paperNeeds(kind,f):[];
 const label=KIND_LABEL[kind];
 return <div className="case-papers">
  <aside className="paper-list" aria-label={'أوراق: '+label}>
   <button type="button" className="btn primary" disabled={!!busy||(kind!=='note'&&!meta.canEdit)} onClick={()=>void create()}>{busy==='create'?<LoaderCircle className="spin" size={15}/>:<Plus size={15}/>} {kind==='note'?'نوتة جديدة':'إنشاء '+label}</button>
   {kind!=='note'&&!meta.canEdit&&<Needs items={['حسابك للقراءة فقط؛ إنشاء الأوراق لمن يعدّل القضايا']}/>}
   {mine.length?<ul>{mine.map(p=><li key={p.id}><button type="button" className={'paper-line'+(p.id===openId?' on':'')} aria-current={p.id===openId} onClick={()=>{if(dirty&&!confirm('لم تُحفظ تغييراتك. الانتقال دون حفظ؟'))return;setOpenId(p.id)}}>
    <b>{p.kind==='note'?'جلسة '+(p.sittingDate?paperDate(p.sittingDate):'بلا تاريخ'):p.title||label}</b>
    <small>{p.createdBy.name} · {when(p.updatedAt)}</small><span className={'tag '+STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</span></button></li>)}</ul>
    :<p className="muted">لا توجد أوراق من هذا النوع بعد.</p>}
  </aside>
  {open&&f&&draft?<section className="paper-edit" aria-label={label}>
   <header className="paper-bar">
    <div className="paper-state"><span className={'tag '+STATUS_TONE[open.status]}>{STATUS_LABEL[open.status]}</span>
     {kind!=='note'&&<span className="paper-who">المعتمد: {canAssign?<select aria-label="المعتمد" value={open.approver?.id||''} disabled={!!busy} onChange={e=>void assign('approver',e.target.value)}><option value="">—</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>:<b>{open.approver?.name||meta.approver?.name||'—'}</b>}
      {' · '}المراجع: {canAssign?<select aria-label="المراجع" value={open.reviewer?.id||''} disabled={!!busy} onChange={e=>void assign('reviewer',e.target.value)}><option value="">—</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>:<b>{open.reviewer?.name||meta.reviewer?.name||'—'}</b>}</span>}
     {open.lastNote?.action==='return'&&open.status==='draft'&&<span className="paper-returned" role="note">أعادها {open.lastNote.by}: {open.lastNote.note}</span>}</div>
    <div className="paper-actions">
     {canWrite&&<button type="button" className="btn" disabled={!dirty||!!busy} onClick={()=>void save()}>{busy==='save'?<LoaderCircle className="spin" size={15}/>:<Save size={15}/>} حفظ</button>}
     <button type="button" className="btn" disabled={!!busy} onClick={()=>void showWord()} title={printable?'معاينة الورقة كما تُطبع، ثم الطباعة أو تنزيل Word':'معاينة الورقة كما تُطبع؛ تطبعها السكرتارية حين تصبح جاهزة للطباعة'}>{busy==='word'?<LoaderCircle className="spin" size={15}/>:<Eye size={15}/>} {printable?'معاينة وطباعة':'معاينة'}</button>
     {kind==='note'&&status==='draft'&&canWrite&&<button type="button" className="btn primary" disabled={!!busy} title="تظهر للسكرتارية في «جاهزة للطباعة»" onClick={()=>void step('send')}><Send size={15}/> إرسال للطباعة</button>}
     {kind!=='note'&&status==='draft'&&canWrite&&<button type="button" className="btn primary" disabled={!!busy||needs.length>0} onClick={()=>void step('send')}><Send size={15}/> إرسال للاعتماد</button>}
     {status==='approval'&&myTurn(open.approver)&&<button type="button" className="btn primary" disabled={!!busy} onClick={()=>void step('approve')}><ShieldCheck size={15}/> اعتماد</button>}
     {status==='review'&&myTurn(open.reviewer)&&<button type="button" className="btn primary" disabled={!!busy} onClick={()=>void step('review')}><CheckCheck size={15}/> تمت المراجعة</button>}
     {((status==='approval'&&myTurn(open.approver))||(status==='review'&&myTurn(open.reviewer)))&&<button type="button" className="btn" disabled={!!busy} onClick={()=>setAsking(true)}><RotateCcw size={15}/> إعادة للتعديل</button>}
     {status==='ready'&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void step('printed')}><Printer size={15}/> تمت الطباعة</button>}
     {(meta.manager||(open.mine&&(status==='draft'||kind==='note')))&&<button type="button" className="icon-btn danger" aria-label="حذف الورقة" title="حذف الورقة" disabled={!!busy} onClick={()=>void remove()}><Trash2 size={15}/></button>}
    </div>
    {kind!=='note'&&status==='draft'&&<Needs items={needs.map(n=>'اكتب '+n)}/>}
    {asking&&<div className="paper-return"><input autoFocus aria-label="ما يحتاج تعديله" placeholder="ما الذي يحتاج تعديله؟" value={returning} onChange={e=>setReturning(e.target.value)}/>
     <button type="button" className="btn" disabled={!returning.trim()||!!busy} onClick={()=>{setAsking(false);void step('return',returning)}}>إعادة</button><button type="button" className="btn" onClick={()=>{setAsking(false);setReturning('')}}>إلغاء</button></div>}
   </header>
   <fieldset className="paper-form" disabled={!canWrite||!!busy}>
    {kind!=='note'&&<Text label="عنوان الورقة" rows={1} wide={false} value={draft.title} onChange={v=>{setDraft(d=>d&&{...d,title:v,fields:{...d.fields,title:v}})}}/>}
    {kind!=='contract'&&<DateField label={kind==='note'?'تاريخ الجلسة':'الجلسة المحددة لنظرها'} value={draft.sittingDate} onChange={v=>setDraft(d=>d&&{...d,sittingDate:v||''})}/>}
    <Parties label={kind==='note'?'الموكل':kind==='contract'?'الطرف الأول':kind==='bundle'?'مقدمة من':kind==='memo'?'مقدمة من':'بناءً على طلب'} value={f.from} onChange={v=>set('from',v)} disabled={!canWrite}/>
    <Parties label={kind==='note'?'الخصم':kind==='contract'?'الطرف الثاني':kind==='bundle'||kind==='memo'?'ضد':'المعلن إليهم'} value={f.against} onChange={v=>set('against',v)} disabled={!canWrite}/>
    {kind!=='note'&&kind!=='contract'&&<div className="paper-ref"><label className="field"><span>في</span><select value={f.refKind} onChange={e=>set('refKind',e.target.value)}>{['الدعوى','الاستئناف','الاستئنافين','الطعن','التظلم'].map(x=><option key={x}>{x}</option>)}</select></label>
     <Text label="رقم" rows={1} wide={false} value={f.refNumber} onChange={v=>set('refNumber',v)}/><Text label="لسنة" rows={1} wide={false} value={f.refYear} onChange={v=>set('refYear',v)}/><Text label="الدائرة" rows={1} wide={false} value={f.refCourt} onChange={v=>set('refCourt',v)}/></div>}
    {kind==='note'&&<><Text label="موضوع الدعوى" rows={1} value={f.subject||''} onChange={v=>set('subject',v)}/><Text label="قرار آخر جلسة" rows={1} value={f.lastDecision||''} onChange={v=>set('lastDecision',v)}/>
     <Text label="الطلبات" rows={3} value={f.requests||''} onChange={v=>set('requests',v)} placeholder="ما نطلبه في الجلسة"/>
     <section className="paper-after" aria-label="بعد الجلسة"><h4><Gavel size={15}/> بعد الجلسة</h4><small className="muted">يُكتب هنا بدل الكتابة باليد، ثم يُحفظ في جلسات القضية.</small>
      <div className="paper-after-grid"><Text label="ملاحظات الجلسة" value={f.sessionNotes||''} onChange={v=>set('sessionNotes',v)}/><Text label="حضر من الخصوم" rows={1} value={f.opponentsPresent||''} onChange={v=>set('opponentsPresent',v)}/>
       <Text label="ملاحظات الإعلان" rows={1} value={f.noticeNotes||''} onChange={v=>set('noticeNotes',v)}/><Text label="ما قدم منا" rows={1} value={f.ourSubmissions||''} onChange={v=>set('ourSubmissions',v)}/>
       <Text label="ما قدم من الخصوم" rows={1} value={f.theirSubmissions||''} onChange={v=>set('theirSubmissions',v)}/>
       <label className="field"><span>الجهة</span><select value={f.venue||'المحكمة'} onChange={e=>set('venue',e.target.value)}><option>المحكمة</option><option>إدارة الخبراء</option></select></label>
       <label className="field"><span>القرار</span><input list={'paper-decisions-'+open.id} value={f.decision||''} onChange={e=>set('decision',e.target.value)}/><datalist id={'paper-decisions-'+open.id}>{(f.venue==='إدارة الخبراء'?EXPERT_DECISIONS:DECISIONS).map(d=><option key={d.label} value={d.label}/>)}</datalist></label>
       <DateField label="الجلسة التالية" value={f.nextDate||''} onChange={v=>set('nextDate',v||'')}/>
       <Text label="شكراً للزميل الحاضر أ/" rows={1} wide={false} value={f.attendedBy||''} onChange={v=>set('attendedBy',v)} placeholder={userName}/></div>
      <div className="paper-after-foot"><button type="button" className="btn primary" disabled={!!busy||!draft.sittingDate||!f.decision?.trim()||(decisionOf(f.venue||'المحكمة',f.decision||'')?.next!=='none'&&!!decisionOf(f.venue||'المحكمة',f.decision||'')&&!f.nextDate)} onClick={()=>void recordResult()}>{busy==='session'?<LoaderCircle className="spin" size={15}/>:<Gavel size={15}/>} {f.sessionId?'تحديث الجلسة في سجل القضية':'حفظ النتيجة في جلسات القضية'}</button>
       <Needs items={[!draft.sittingDate&&'تاريخ الجلسة',!f.decision?.trim()&&'القرار',decisionOf(f.venue||'المحكمة',f.decision||'')?.next!=='none'&&!!decisionOf(f.venue||'المحكمة',f.decision||'')&&!f.nextDate&&'تاريخ الجلسة التالية']}/></div>
     </section></>}
    {kind==='bundle'&&<BundleRows rows={f.rows||[]} onChange={rows=>set('rows',rows)} line={f.pagesLine||''} onLine={v=>set('pagesLine',v)}/>}
    {(kind==='claim'||kind==='appeal'||kind==='cassation')&&<><Text label="الموضوع (أعلى الصحيفة)" rows={1} value={f.subject||''} onChange={v=>set('subject',v)}/>
     <Text label="بيانات الطالب (العنوان، الرقم المدني…)" value={f.fromDetails||''} onChange={v=>set('fromDetails',v)}/><Text label="بيانات المعلن إليهم (العناوين…)" value={f.againstDetails||''} onChange={v=>set('againstDetails',v)}/>
     <Text label="المحكمة المكلف بالحضور أمامها" rows={1} value={f.hearingCourt||''} onChange={v=>set('hearingCourt',v)}/></>}
    {kind!=='note'&&kind!=='bundle'&&<Sections value={f.sections||[]} onChange={v=>set('sections',v)}/>}
    {kind!=='note'&&kind!=='bundle'&&<Text label={kind==='contract'?'أحكام ختامية (اختياري)':'بناءً عليه (الطلبات الختامية)'} rows={3} value={f.closing||''} onChange={v=>set('closing',v)} placeholder={kind==='memo'?'نلتمس الحكم…':'تُكتب جملة الإعلان والتكليف بالحضور تلقائياً إن تُركت فارغة'}/>}
    {kind!=='note'&&<div className="paper-sign"><Text label="التوقيع" rows={1} wide={false} value={f.signRole} onChange={v=>set('signRole',v)}/><Text label="الاسم" rows={1} wide={false} value={f.signer} onChange={v=>set('signer',v)}/></div>}
   </fieldset>
   {!!open.log?.length&&<details className="paper-log"><summary>سجل الورقة ({open.log.length})</summary><ol>{open.log.map((l,i)=><li key={i}><b>{l.by}</b> {ACTION_LABEL[l.action]||l.action} · {when(l.at)}{l.note?<q>{l.note}</q>:null}</li>)}</ol></details>}
  </section>:<p className="muted paper-empty">{mine.length?'اختر ورقة لعرضها.':'أنشئ '+label+' من الزر أعلاه؛ تُملأ بيانات القضية تلقائياً ويمكن تعديل كل شيء.'}</p>}
  {preview&&<Suspense fallback={null}><WordPreview items={[preview]} viewOnly={printable?undefined:'معاينة فقط: تُطبع الورقة لدى السكرتارية بعد إرسالها'+(kind==='note'?' للطباعة':' واعتمادها ومراجعتها')+'، حين تظهر لهم في «جاهزة للطباعة».'} onClose={()=>setPreview(null)} onPrinted={()=>{if(open&&open.status==='ready')void step('printed')}}/></Suspense>}
 </div>;
}

/** The bundle's numbered lines: written, added, moved and removed in place. */
function BundleRows({rows,onChange,line,onLine}:{rows:{date:string;subject:string;pages:string}[];onChange:(r:{date:string;subject:string;pages:string}[])=>void;line:string;onLine:(v:string)=>void}){
 const set=(i:number,k:'date'|'subject'|'pages',v:string)=>onChange(rows.map((r,j)=>j===i?{...r,[k]:v}:r));
 const move=(i:number,d:number)=>{const n=[...rows];const [x]=n.splice(i,1);n.splice(i+d,0,x);onChange(n)};
 const auto=pagesLine(rows);
 return <div className="paper-rows wide"><table className="office-table"><thead><tr><th>رقم</th><th>تاريخ المستند</th><th>موضوع المستند</th><th>عدد الأوراق</th><th><span className="sr-only">ترتيب وحذف</span></th></tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}><td className="mono">{i+1}</td><td><DateField label={'تاريخ المستند '+(i+1)} value={r.date} onChange={v=>set(i,'date',v||'')}/></td>
   <td><textarea rows={2} aria-label={'موضوع المستند '+(i+1)} value={r.subject} onChange={e=>set(i,'subject',e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&e.ctrlKey){e.preventDefault();onChange([...rows.slice(0,i+1),{date:'',subject:'',pages:''},...rows.slice(i+1)])}}}/></td>
   <td><input inputMode="numeric" aria-label={'عدد أوراق المستند '+(i+1)} value={r.pages} onChange={e=>set(i,'pages',e.target.value)}/></td>
   <td className="row-actions"><button type="button" className="icon-btn" aria-label="لأعلى" disabled={i===0} onClick={()=>move(i,-1)}><ArrowUp size={14}/></button><button type="button" className="icon-btn" aria-label="لأسفل" disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={14}/></button>
    <button type="button" className="icon-btn danger" aria-label={'حذف المستند '+(i+1)} onClick={()=>onChange(rows.filter((_,j)=>j!==i))}><Trash2 size={14}/></button></td></tr>)}</tbody></table>
  <div className="paper-rows-foot"><button type="button" className="btn" onClick={()=>onChange([...rows,{date:'',subject:'',pages:''}])}><Plus size={15}/> سطر جديد</button><small className="muted">Ctrl+Enter في الموضوع يضيف سطراً بعده.</small>
   <label className="field"><span>السطر الختامي</span><input value={line} placeholder={auto} onChange={e=>onLine(e.target.value)}/></label></div></div>;
}
/** A memo's or statement's headed sections. */
function Sections({value,onChange}:{value:{heading:string;text:string}[];onChange:(v:{heading:string;text:string}[])=>void}){
 const set=(i:number,k:'heading'|'text',v:string)=>onChange(value.map((s,j)=>j===i?{...s,[k]:v}:s));
 const move=(i:number,d:number)=>{const n=[...value];const [x]=n.splice(i,1);n.splice(i+d,0,x);onChange(n)};
 return <div className="paper-sections wide">{value.map((s,i)=><div className="paper-section" key={i}>
  <div className="paper-section-head"><input aria-label={'عنوان القسم '+(i+1)} placeholder="عنوان القسم (الوقائع، الدفاع…)" value={s.heading} onChange={e=>set(i,'heading',e.target.value)}/>
   <button type="button" className="icon-btn" aria-label="لأعلى" disabled={i===0} onClick={()=>move(i,-1)}><ArrowUp size={14}/></button><button type="button" className="icon-btn" aria-label="لأسفل" disabled={i===value.length-1} onClick={()=>move(i,1)}><ArrowDown size={14}/></button>
   <button type="button" className="icon-btn danger" aria-label={'حذف القسم '+(s.heading||i+1)} onClick={()=>onChange(value.filter((_,j)=>j!==i))}><Trash2 size={14}/></button></div>
  <textarea rows={6} aria-label={'نص '+(s.heading||'القسم '+(i+1))} value={s.text} onChange={e=>set(i,'text',e.target.value)}/></div>)}
  <button type="button" className="btn" onClick={()=>onChange([...value,{heading:'',text:''}])}><Plus size={15}/> قسم جديد</button></div>;
}
