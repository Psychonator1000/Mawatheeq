'use client';
import {useEffect,useState} from 'react';
import {suggestions} from '@/lib/choices';
import CircuitField from './circuit-field';
import {CalendarDays,CalendarPlus,Gavel,Image as ImageIcon,Pencil,Scale,Trash2} from 'lucide-react';
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle} from '@/components/ui/alert-dialog';
import {toast} from 'sonner';
import {type CaseRecord,type Procedure,formatDate,todayISO} from '@/lib/domain';
import {DECISIONS,EXPERT_DECISIONS,VENUES,decisionOf,isSession,nextSessionTitle,nextVenue,sessionInput,sessionProcedure,type SessionInput,type Venue} from '@/lib/sessions';
import {firstSittingDate} from '@/lib/first-sitting';
import {LEVEL_TITLE,currentLevel,placeOf,stagesOf} from '@/lib/case-stages';
import {officeRequest} from '@/lib/local-auth';
import {openPaper,sittingPapers} from '@/lib/sitting-papers';
import type {CaseFile} from '@/lib/case-files';
import type {WorkItem} from '@/lib/office';
import {Field,DateField,Choice} from './shared';
import {FilterBox} from './filter-select';
import Needs from './needs';
import {useReportDesk} from '@/lib/report-waiting';
import {HeldMine,type Saved} from './held-sittings';

export type SessionGroup={id:string;title:string;sessions:Procedure[]};
/** The sessions, newest first; those of each degree under its name once the case has been through more than one. */
export function SessionTable({groups,papers=[],onEdit,onDelete,editingId}:{groups:SessionGroup[];/** Photos of the sittings' papers, each shown beside its day. */papers?:CaseFile[];onEdit?:(p:Procedure)=>void;onDelete?:(p:Procedure)=>void;editingId?:string}){
 if(!groups.some(g=>g.sessions.length))return <p className="muted">لا توجد جلسات مسجلة في هذه الدرجة بعد.</p>;
 return <div className="table-wrap"><table className="office-table session-table"><thead><tr><th>تاريخ الجلسة</th><th>الجهة</th><th>الدائرة والقاعة / الخبير</th><th>القرار</th><th>الجلسة التالية</th><th>سجّلها</th>{onEdit&&<th><span className="sr-only">إجراءات</span></th>}</tr></thead>
  {groups.map(g=><tbody key={g.id}>{groups.length>1&&<tr className="session-degree"><th colSpan={onEdit?7:6} scope="rowgroup">{g.title} ({g.sessions.length})</th></tr>}{!g.sessions.length&&<tr><td colSpan={onEdit?7:6} className="muted">لا توجد جلسات مسجلة في هذه الدرجة بعد.</td></tr>}{[...g.sessions].sort((a,b)=>b.date.localeCompare(a.date)).map(s=><tr key={s.id} className={s.id===editingId?'editing':''}><td className="mono">{formatDate(s.date)}{papers.filter(f=>f.docDate===s.date).map(f=><button key={f.id} type="button" className="icon-btn session-paper" title={'صورة '+f.title} aria-label={'فتح '+f.title} onClick={()=>void openPaper(f.id).catch(e=>toast.error((e as Error).message))}><ImageIcon size={15}/></button>)}</td><td>{s.kind==='جلسة خبراء'?'إدارة الخبراء':s.venue==='جلسة تحقيق'||s.venue==='شئون'?s.venue:'المحكمة'}</td><td>{[s.court,s.committee?'لجنة ثلاثية: '+[s.expert,s.expert2,s.expert3].filter(Boolean).join('، '):s.expert&&'الخبير '+s.expert,s.expertFloor&&'الدور '+s.expertFloor,s.expertOffice&&'مكتب '+s.expertOffice].filter(Boolean).join(' · ')||'—'}</td><td><b>{s.decision||s.text}</b>{s.decision&&s.text!==s.decision&&<small>{s.text.replace(s.decision+' — ','')}</small>}</td><td className="mono">{s.followup?formatDate(s.followup)+(s.nextTime?' '+s.nextTime:''):'—'}</td><td>{s.recordedBy||s.lawyer||'—'}</td>
   {onEdit&&<td className="row-actions"><button type="button" className="icon-btn" title="تعديل الجلسة" aria-label={'تعديل جلسة '+formatDate(s.date)} onClick={()=>onEdit(s)}><Pencil size={15}/></button>
    {onDelete&&<button type="button" className="icon-btn danger" title="حذف الجلسة" aria-label={'حذف جلسة '+formatDate(s.date)} onClick={()=>onDelete(s)}><Trash2 size={15}/></button>}</td>}</tr>)}</tbody>)}</table></div>;
}

/**
 * Record what happened at a session. The session is saved in the case at once; an adjournment or reserved
 * judgment also schedules the next session in «المهام والجلسات», and the hearing held that day is closed with the decision.
 */
export default function CaseSessions({form,courts,c,canEdit,canSchedule,canManage=false,busy,username,assigneeId,work,onRecord,onUpdate,onDone,onJudgment,onCourt,onFirst}:{/** The entry form shown only when asked for, over the list (the new page). */form?:{open:boolean;set:(open:boolean)=>void};/** The case's first sitting was entered: its papers are made. */onFirst?:(date:string,p:Procedure)=>Promise<void>;onCourt?:(court:string)=>void;courts?:string[];onDone:()=>void;c:CaseRecord;canEdit:boolean;canSchedule:boolean;canManage?:boolean;busy:boolean;username:string;assigneeId:string;work:WorkItem[];onRecord:(p:Procedure)=>Promise<Saved>;onUpdate?:(id:string,p:Procedure|null,to?:string)=>Promise<Saved>;onJudgment:(date:string)=>void}){
 const level=LEVEL_TITLE[currentLevel(c)],sessions=(c.procedures||[]).filter(isSession);
 // Every degree the case has been through, the one it is at now first (the office, 30 December 2026: «لماذا لا تظهر جميع الجلسات»).
 const closed=[...stagesOf(c)].reverse(),titled=(x:{level:string;id?:string},i:number)=>LEVEL_TITLE[x.level as keyof typeof LEVEL_TITLE]+(closed.filter(y=>y.level===x.level).length+(currentLevel(c)===x.level?1:0)>1?` (${closed.length-i})`:'');
 const degrees:[string,string][]=[['',level],...closed.map((x,i):[string,string]=>[x.id,titled(x,i)])],[place,setPlace]=useState('');
 const groups:SessionGroup[]=[{id:'',title:level,sessions},...closed.map((x,i)=>({id:x.id,title:titled(x,i),sessions:(x.procedures||[]).filter(isSession)})).filter(g=>g.sessions.length)],count=groups.reduce((n,g)=>n+g.sessions.length,0);
 const last=[...sessions].sort((a,b)=>b.date.localeCompare(a.date))[0];
 const blank=():SessionInput=>({date:last?.followup&&last.followup<=todayISO()?last.followup:todayISO(),venue:(last?nextVenue({date:'',venue:(last.venue as Venue)||'المحكمة',court:'',decision:last.decision||'',details:'',nextDate:'',nextTime:'',recordedBy:''}):'المحكمة'),court:last?.court||String(c.court||''),expert:last?.expert||'',expertFloor:last?.expertFloor||'',expertOffice:last?.expertOffice||'',committee:!!last?.committee,expert2:last?.expert2||'',expert3:last?.expert3||'',decision:'',details:'',nextDate:'',nextTime:'',recordedBy:username});
 const [s,setS]=useState<SessionInput>(blank),[schedule,setSchedule]=useState(true),[saving,setSaving]=useState(false);
 const [editing,setEditing]=useState<Procedure|null>(null),[removing,setRemoving]=useState<Procedure|null>(null),[cancelNext,setCancelNext]=useState(true);
 const manage=canManage&&canEdit&&!!onUpdate,own=useReportDesk().held.filter(h=>h.caseId===c.id);
 /** The open hearing in «المهام والجلسات» that a recorded session scheduled; one that another session set as well stays as it is. */
 const scheduledBy=(p:Procedure)=>p.followup&&!groups.some(g=>g.sessions.some(x=>x.id!==p.id&&x.followup===p.followup))?work.find(w=>w.caseId===c.id&&w.kind==='hearing'&&w.dueDate===p.followup&&w.status!=='done'&&w.status!=='cancelled'):undefined;
 function startEdit(p:Procedure){setEditing(p);setPlace(placeOf(c,p.id));setS(sessionInput(p));document.querySelector('.session-form')?.scrollIntoView({behavior:'smooth',block:'start'})}
 function stopEdit(){setEditing(null);setS(blank())}
 async function saveEdit(){
  if(!editing||!onUpdate||!ready||saving)return;setSaving(true);
  try{
   const proc=sessionProcedure({...s,recordedBy:editing.recordedBy||username},editing.id);
   const next=canSchedule?scheduledBy(editing):undefined;
   const ok=await onUpdate(editing.id,proc,place);if(!ok)return;
   // Keep the next hearing it scheduled in step: move it to the new date, or cancel it when there is no next session now.
   if(next&&(next.dueDate!==proc.followup||next.dueTime!==(proc.nextTime||'')))
    await officeRequest('save_work',{item:proc.followup?{...next,dueDate:proc.followup,dueTime:proc.nextTime||''}:{...next,status:'cancelled',completionNote:'أُلغيت بعد تعديل الجلسة التي جدولتها'}}).catch(()=>toast.error('عُدلت الجلسة، لكن تعذر تحديث الجلسة التالية في «المهام والجلسات».'));
   if(ok!=='held')toast.success('عُدلت الجلسة');setEditing(null);setS(blank());onDone();
  }finally{setSaving(false)}
 }
 async function remove(){
  if(!removing||!onUpdate||saving)return;const p=removing;setSaving(true);
  try{
   const next=canSchedule&&cancelNext?scheduledBy(p):undefined;
   if(!await onUpdate(p.id,null))return;
   if(next)await officeRequest('save_work',{item:{...next,status:'cancelled',completionNote:'أُلغيت بعد حذف الجلسة التي جدولتها'}}).catch(()=>toast.error('حُذفت الجلسة، لكن تعذر إلغاء الجلسة التالية في «المهام والجلسات».'));
   toast.success('حُذفت الجلسة');if(editing?.id===p.id)stopEdit();onDone();
  }finally{setSaving(false);setRemoving(null)}
 }
 const set=<K extends keyof SessionInput>(k:K,v:SessionInput[K])=>setS(x=>({...x,[k]:v}));
 const d=decisionOf(s.venue,s.decision),needsNext=d?.next!=='none';
 const ready=!!s.date&&!!s.decision&&(!needsNext||!!s.nextDate)&&(!s.nextDate||s.nextDate>=s.date);
 async function record(){
  if(editing)return saveEdit();
  if(!ready||saving)return;setSaving(true);
  try{
   const proc=sessionProcedure({...s,recordedBy:username});
   const saved=await onRecord(proc);if(!saved)return;
   // It waits for whoever confirms his reports: the day's row on the calendar is closed when it is confirmed.
   const waits=saved==='held';
   if(canSchedule){
    // The day's own row on the calendar is closed by the save itself (`close_day_row`); the next one is scheduled here.
    if(proc.followup&&schedule){
     const next=nextVenue(s);
     try{await officeRequest('save_work',{item:{id:crypto.randomUUID(),revision:0,caseId:c.id,title:nextSessionTitle(s,level,c),kind:'hearing',dueDate:proc.followup,dueTime:proc.nextTime||'',assigneeId,priority:d?.next==='judgment'?'urgent':'normal',status:'open',location:next==='إدارة الخبراء'?'إدارة الخبراء':s.court,notes:'القرار السابق: '+proc.text,completionNote:''}});if(!waits)toast.success('سُجلت الجلسة وأُضيفت الجلسة التالية إلى المهام والجلسات')}
     catch(e){toast.error('سُجلت الجلسة، لكن تعذر إضافة الجلسة التالية: '+(e as Error).message)}
    }else if(!waits)toast.success('سُجلت الجلسة');
   }else if(!waits)toast.success('سُجلت الجلسة');
   form?.set(false);
   const first=firstSittingDate(c.procedures||[],proc,todayISO());if(first)await onFirst?.(first,proc);
   onDone();
   if(d?.judgment)onJudgment(s.date);
   setS({...blank(),date:proc.followup&&proc.followup<=todayISO()?proc.followup:todayISO(),venue:nextVenue(s),court:s.court,...(nextVenue(s)===s.venue?{expert:s.expert,expertFloor:s.expertFloor,expertOffice:s.expertOffice,committee:s.committee,expert2:s.expert2,expert3:s.expert3}:{})});
  }finally{setSaving(false)}
 }
 const [papers,setPapers]=useState<CaseFile[]>([]);
 useEffect(()=>{let live=true;sittingPapers(c.id).then(r=>{if(live)setPapers(r)}).catch(()=>undefined);return()=>{live=false}},[c.id,c.procedures?.length]);
 const options=(s.venue==='إدارة الخبراء'?EXPERT_DECISIONS:DECISIONS).map(x=>x.label);
 return <div className="case-sessions">
  {canEdit&&<form className="session-form" hidden={!!form&&!form.open&&!editing} onSubmit={e=>{e.preventDefault();void record()}}><h3 className="section-title">{editing?<><Pencil size={17}/> تعديل جلسة {formatDate(editing.date)} · {degrees.find(d=>d[0]===placeOf(c,editing.id))?.[1]}</>:<><Gavel size={17}/> تسجيل جلسة · {level}</>}</h3>
   <fieldset disabled={busy||saving}><div className="form-grid">
    <DateField label="تاريخ الجلسة" value={s.date} onChange={v=>set('date',v)}/>
    <div className="field" role="radiogroup" aria-label="جهة الجلسة"><span>الجهة</span><div className="venue-choice">{VENUES.map(v=><label key={v} className="checkbox-line"><input type="radio" name="session-venue" checked={s.venue===v} onChange={()=>{set('venue',v);set('decision','')}}/>{v}</label>)}</div></div>
    {s.venue==='إدارة الخبراء'?<><Field label="مكان الخبير" value={s.court} onChange={v=>set('court',v)} suggestions={suggestions(c.procedures,p=>p.venue===s.venue?p.court:'')}/>
     <Field label="الدور" value={s.expertFloor||''} onChange={v=>set('expertFloor',v)} placeholder="مثل 3"/>
     <Field label="رقم المكتب" value={s.expertOffice||''} onChange={v=>set('expertOffice',v)} placeholder="مثل 12"/>
     <div className="field committee-field"><span>الخبراء</span><label className="checkbox-line"><input type="checkbox" checked={!!s.committee} onChange={e=>set('committee',e.target.checked)}/> لجنة ثلاثية</label></div>
     <Field label={s.committee?'الخبير الأول':'اسم الخبير'} value={s.expert||''} onChange={v=>set('expert',v)} suggestions={suggestions(c.procedures.flatMap(p=>p.venue===s.venue?[p.expert,p.expert2,p.expert3]:[]),x=>x||'')}/>
     {s.committee&&<><Field label="الخبير الثاني" value={s.expert2||''} onChange={v=>set('expert2',v)} suggestions={suggestions(c.procedures.flatMap(p=>p.venue===s.venue?[p.expert,p.expert2,p.expert3]:[]),x=>x||'')}/><Field label="الخبير الثالث" value={s.expert3||''} onChange={v=>set('expert3',v)} suggestions={suggestions(c.procedures.flatMap(p=>p.venue===s.venue?[p.expert,p.expert2,p.expert3]:[]),x=>x||'')}/></>}</>:s.venue==='شئون'?<Field label="المكان" value={s.court} onChange={v=>set('court',v)} suggestions={suggestions(c.procedures,p=>p.venue===s.venue?p.court:'')}/>:<CircuitField label="المحكمة" value={s.court} onChange={v=>{set('court',v);if(!editing)onCourt?.(v)}} kinds={courts}/>}
    <label className="field"><span>قرار الجلسة</span><Choice label="قرار الجلسة" empty="اختر القرار" value={s.decision} onChange={v=>set('decision',v)} options={options}/></label>
    {editing&&degrees.length>1&&<label className="field"><span>الدرجة</span><FilterBox label="درجة الجلسة" value={place||'now'} onChange={v=>setPlace(v==='now'?'':v)} options={degrees.map(([id,name])=>({value:id||'now',label:name}))}/></label>}
    <Field label="تفاصيل القرار (اختياري)" value={s.details} onChange={v=>set('details',v)} wide/>
    {needsNext&&<><DateField label={d?.next==='judgment'?'موعد النطق بالحكم':'موعد الجلسة التالية'} value={s.nextDate} onChange={v=>set('nextDate',v)}/><Field label="الوقت (اختياري)" type="time" value={s.nextTime} onChange={v=>set('nextTime',v)}/></>}
   </div>
   {needsNext&&canSchedule&&!editing&&<label className="checkbox-line"><input type="checkbox" checked={schedule} onChange={e=>setSchedule(e.target.checked)}/> <CalendarPlus size={15}/> أضف الجلسة التالية إلى «المهام والجلسات» مع تنبيه في موعدها</label>}
   {d?.judgment&&!editing&&<p className="subtitle"><Scale size={14}/> بعد التسجيل يُفتح «بيانات القضية» لتسجيل الحكم ومنطوقه.</p>}
   {s.nextDate&&s.nextDate<s.date&&<p className="notice">موعد الجلسة التالية قبل تاريخ هذه الجلسة.</p>}
   <Needs items={[!s.date&&'اختر «تاريخ الجلسة»',!s.decision&&'اختر «قرار الجلسة»',needsNext&&!s.nextDate&&`اختر «${d?.next==='judgment'?'موعد النطق بالحكم':'موعد الجلسة التالية'}»`]}/>
   <div className="form-actions"><button type="submit" className="btn primary" disabled={!ready||busy||saving}>{saving?'جارٍ الحفظ…':editing?'حفظ التعديل':'تسجيل الجلسة'}</button>
    {editing&&<button type="button" className="btn" onClick={stopEdit}>إلغاء التعديل</button>}{form&&!editing&&<button type="button" className="btn" onClick={()=>form.set(false)}>إلغاء</button>}</div></fieldset></form>}
  <HeldMine rows={own}/>
  <section className="session-list-box"><h3 className="section-title"><CalendarDays size={17}/> {closed.length?'جلسات القضية':'جلسات '+level} ({count})</h3>
  <SessionTable groups={groups} papers={papers} editingId={editing?.id} onEdit={manage?startEdit:undefined} onDelete={manage?p=>{setCancelNext(true);setRemoving(p)}:undefined}/></section>
  <AlertDialog open={!!removing} onOpenChange={o=>{if(!o&&!saving)setRemoving(null)}}><AlertDialogContent dir="rtl"><AlertDialogHeader><AlertDialogTitle>حذف جلسة {removing&&formatDate(removing.date)}؟</AlertDialogTitle>
   <AlertDialogDescription>تُحذف الجلسة وقرارها «{removing?.decision||removing?.text}» من ملف القضية. لا يمكن التراجع عن الحذف.</AlertDialogDescription></AlertDialogHeader>
   {removing&&canSchedule&&scheduledBy(removing)&&<label className="checkbox-line"><input type="checkbox" checked={cancelNext} onChange={e=>setCancelNext(e.target.checked)}/> ألغِ الجلسة التالية ({formatDate(removing.followup||'')}) التي جدولتها في «المهام والجلسات»</label>}
   <AlertDialogFooter><AlertDialogCancel disabled={saving}>إلغاء</AlertDialogCancel><AlertDialogAction disabled={saving} onClick={e=>{e.preventDefault();void remove()}}>حذف الجلسة</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </div>;
}

