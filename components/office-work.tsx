'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {COURTS,WORK_TITLES,suggestions} from '@/lib/choices';
import {toast} from 'sonner';
import {ArrowUpLeft,CalendarClock,CheckCheck,CircleSlash,Printer} from 'lucide-react';
import {DayBars,PulseStrip,PulseTile} from './pulse';
import {workLine,workPulse} from '@/lib/work-line';
import {printHtml} from '@/lib/print';
import {hearingRollHtml,sessionRow,type SessionRow} from '@/lib/sessions-roll';
import {seatOf} from '@/lib/court-place';
import {hearingVenue,purposeOf,requiredAction,sittingBefore} from '@/lib/case-desk';
import {addDays,type CaseRecord,caseCode} from '@/lib/domain';
import RecordWindow,{useListNav,type WindowNav,type Enter} from './record-window';
import {Field,DateField,Empty} from './shared';
import PageNavigation from './page-navigation';
import CommentThread from './comment-thread';
import {useCommentsAvailable} from '@/lib/comments';
import {OfficeSelect,RecordHistory} from './office-shared';
import {officeRequest} from '@/lib/local-auth';
import {addHeld,heldWords,type HeldSitting} from '@/lib/report-waiting';
import {firstPapers} from '@/lib/first-papers';
import {todayISO,formatDate} from '@/lib/domain';
import type {CaseSummary} from '@/lib/departments';
import {clientName} from '@/lib/clients';
import {matchesCivilId,normalizeSearch} from '@/lib/case-browse';
import {WorkChecklist,WorkFiles} from './work-extras';
import {DeskTitle} from './desk/frame';
import {useLook} from '@/lib/use-look';
import {type OfficeContext,type WorkItem,type Change,REMIND_OPTIONS,checkProgress,isOn,WORK_STATUSES,WORK_BUCKETS,workBucket,workNoteLabel,workNoteNeeded,monthGrid,shiftMonth} from '@/lib/office';

/** A colleague as people know them: the name set by the administrator, else the sign-in name. */
const memberName=(m?:{username:string;displayName?:string})=>m?(m.displayName||m.username):'';
/**
 * Tasks and hearings. `compact` is the one-screen desk (the secretary's): counts as filter chips, filters and the hearings
 * roll in one row, the list scrolling inside its panel, and `aside` beside it (the day's agenda), which can open any item.
 */
/** The filter for hearings nobody is responsible for yet (owner, 17 November 2026: «just leave it empty»). */
const NOBODY='__nobody';
export default function OfficeWork({canModerate=false,items,context,records,onChanged,onOpenCase,focusId,compact=false,aside}:{canModerate?:boolean;items:WorkItem[];context:OfficeContext;records:CaseSummary[];onChanged:()=>void;onOpenCase:(record:CaseSummary)=>void;focusId?:string;compact?:boolean;aside?:(open:(item:WorkItem)=>void,add:(type:WorkItem['kind'],dueDate?:string)=>void,roll:(date:string)=>void)=>ReactNode}) {
 // Typing suggestions for new work: common titles and places already used in the office's work.
 const hints=useMemo(()=>({titles:suggestions(items,w=>w.title,WORK_TITLES,200),places:suggestions(items,w=>w.location,COURTS,200)}),[items]);
 const [search,setSearch]=useState(''),[bucket,setBucket]=useState('active'),[assignee,setAssignee]=useState(''),[kind,setKind]=useState(''),[page,setPage]=useState(1),[editing,setEditingRaw]=useState<WorkItem|null>(()=>items.find(w=>w.id===focusId)||null);
 const [layout,setLayout]=useState<'list'|'calendar'>('list'),[month,setMonth]=useState(todayISO().slice(0,7)),[rollDate,setRollDate]=useState(addDays(todayISO(),1));
 const desk=useLook()==='desk',today=todayISO(),caseMap=useMemo(()=>new Map(records.map(c=>[c.id,c])),[records]);
 const filtered=items.filter(w=>{const b=workBucket(w,today),c=caseMap.get(w.caseId);return (bucket==='active'?b!=='closed':!bucket||b===bucket)&&(!assignee||(assignee===NOBODY?!w.assigneeId:isOn(w,assignee)))&&(!kind||w.kind===kind)&&normalizeSearch([w.title,w.notes,c?.code,c?.autoNumber,c?.opponent,c&&clientName(c)].join(' ')).includes(normalizeSearch(search))}).sort((a,b)=>(a.dueDate+a.dueTime).localeCompare(b.dueDate+b.dueTime)||a.id.localeCompare(b.id));
 // eslint-disable-next-line react-hooks/set-state-in-effect -- back to the first page when the filters change
 useEffect(()=>setPage(1),[search,bucket,assignee,kind]);
 const {nav,step,enter,openItem:setEditing}=useListNav(filtered,editing,setEditingRaw);
 const size=compact?50:20,pages=Math.max(1,Math.ceil(filtered.length/size)),current=Math.min(page,pages);
 // The day's hearings roll for the lawyers attending court: all hearings that day, grouped by court, with a blank column for the decision.
 function printRoll(rollDate:string){const caseOf=(id:string)=>caseMap.get(id) as (CaseSummary&Partial<CaseRecord>)|undefined;
  const rows=items.filter(w=>w.kind==='hearing'&&w.dueDate===rollDate&&w.status!=='cancelled').map((w):SessionRow=>{
   const c=caseOf(w.caseId),m=context.members.find(m=>m.id===w.assigneeId),staff=m?.displayName||memberName(m)||'',venue=hearingVenue(w);
   if(!c)return {code:'',client:w.title,opponent:'',seat:seatOf(w.location),required:w.title,said:w.title,notes:w.notes,time:w.dueTime,staff};
   const whole=Array.isArray(c.procedures),last=whole?sittingBefore(c as CaseRecord,rollDate):undefined;
   return {...sessionRow({c:c as CaseRecord,court:'',venue,location:w.location,last,time:w.dueTime,required:whole?requiredAction(last):w.title,said:whole?purposeOf(w.notes):w.title,staff}),notes:[whole&&w.title,w.notes.replace(/(^|\s*·\s*)الغرض:\s*[^·]+/,'')].filter(Boolean).join(' · ')}});
  if(!printHtml(hearingRollHtml(rollDate,rows,formatDate(todayISO()))))toast.error('تعذر فتح الطباعة.')}
 const add=(type:WorkItem['kind'],dueDate=today)=>setEditing({id:crypto.randomUUID(),revision:0,caseId:'',title:'',kind:type,dueDate,dueTime:'',assigneeId:context.user.id,priority:'normal',status:'open',location:'',notes:'',completionNote:'',remindDays:1,checklist:[]});
 const roll=<div className="roll-print"><DateField label="يوم رول الجلسات" value={rollDate} onChange={setRollDate}/><button type="button" className="btn" disabled={!rollDate} onClick={()=>printRoll(rollDate)}><Printer size={16}/> طباعة رول الجلسات ({items.filter(w=>w.kind==='hearing'&&w.dueDate===rollDate&&w.status!=='cancelled').length})</button></div>;
 const toggle=<div className="layout-toggle" role="group" aria-label="طريقة العرض"><button className={'btn '+(layout==='list'?'primary':'')} aria-pressed={layout==='list'} onClick={()=>setLayout('list')}>قائمة</button><button className={'btn '+(layout==='calendar'?'primary':'')} aria-pressed={layout==='calendar'} onClick={()=>setLayout('calendar')}>تقويم شهري</button></div>;
 const adds=context.permissions.canEdit&&<div className="actions"><button className="btn" onClick={()=>add('hearing')}>إضافة جلسة</button><button className="btn primary" onClick={()=>add('task')}>إضافة مهمة</button></div>;
 const people=<OfficeSelect label="المسؤول" value={assignee} onChange={setAssignee} options={[[NOBODY,'بلا مسؤول'] as [string,string],...context.members.map(m=>[m.id,(m.displayName||m.username)+(m.enabled?'':' (موقوف)')] as [string,string])]} empty="كل الموظفين"/>,kinds=<OfficeSelect label="نوع العمل" value={kind} onChange={setKind} options={[["task","مهمة"],["hearing","جلسة"]]} empty="كل الأنواع"/>;
 const pulse=<WorkPulse items={items} today={today} members={context.members} assignee={assignee} onAssignee={setAssignee} kind={kind} onKind={setKind}/>;
 const list=(layout==='calendar'?<WorkCalendar month={month} onMonth={setMonth} items={filtered} today={today} members={context.members} onOpen={setEditing} onAdd={context.permissions.canEdit?date=>add('task',date):undefined}/>:<>{!filtered.length?<Empty text="غيّر عوامل التصفية أو أضف أول مهمة أو جلسة."/>:<ul className="story-list work-lines" aria-label="المهام والجلسات"><li className="story-head" aria-hidden><span>الموعد</span><span>النوع</span><span>العمل</span><span>القضية</span><span>المسؤول</span><span>باختصار</span><span/></li>{filtered.slice((current-1)*size,current*size).map(w=>{const c=caseMap.get(w.caseId),l=workLine(w,today);
  return <li key={w.id}><div className={'story-row work-row e-'+l.edge+(workBucket(w,today)==='overdue'?' late':'')} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))setEditing(w)}}>
   <span className="story-num" dir="ltr">{formatDate(w.dueDate).slice(0,5)} {w.dueTime}</span>
   <span className="muted">{w.kind==='hearing'?'جلسة':'مهمة'}{w.priority==='urgent'&&<b className="work-urgent"> · عاجلة</b>}</span>
   <span className="story-name"><b>{w.title}</b>{(()=>{const p=checkProgress(w);return p?<small className="work-row-progress" title={`${p.done} من ${p.total} خطوات`}><span className="work-progress" aria-hidden><i style={{width:p.pct+'%'}}/></span>{p.pct}%</small>:null})()}</span>
   <span>{c?<button type="button" className="text-link" onClick={()=>onOpenCase(c)} title={`${caseCode(c)||c.autoNumber||''} · ${clientName(c)}`}>{caseCode(c)||c.autoNumber||clientName(c)} · {clientName(c)}{c.archived?' · مؤرشفة':''}</button>:<span className="muted">عمل مكتبي عام</span>}</span>
   <span>{!w.assigneeId?<span className="muted">بلا مسؤول</span>:memberName(context.members.find(m=>m.id===w.assigneeId))||'غير متاح'}</span>
   <span className="line-story" title={l.story}>{l.story}</span>
   <button type="button" className="icon-btn work-open row-open" aria-label="فتح العمل" title="فتح العمل" onClick={()=>setEditing(w)}><ArrowUpLeft size={15}/></button></div></li>})}</ul>}<PageNavigation page={current} pages={pages} total={filtered.length} onChange={setPage}/></>);
 const editor=editing&&<WorkEditor hints={hints} canModerate={canModerate} key={editing.id} nav={nav} onNavigate={step} enter={enter} onOpenCase={onOpenCase} item={editing} records={records} context={context} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);onChanged()}}/>;
 if(compact)return <div className={'work-desk-grid'+(aside?'':' solo')}>{aside&&<aside className="work-desk-aside">{aside(setEditing,add,printRoll)}</aside>}
  <section className="panel work-desk"><div className="work-desk-head"><DeskTitle desk={desk} classic="المهام والجلسات" title="المهام والجلسات" count={filtered.length}/>
   <div className="work-chips" role="group" aria-label="المواعيد">{(['active','overdue','today','upcoming','closed'] as const).map(k=><button key={k} className={'work-chip'+(bucket===k?' on':'')+(k==='overdue'?' late':'')} aria-pressed={bucket===k} onClick={()=>setBucket(k)}>{k==='active'?'المفتوحة':WORK_BUCKETS[k]}<b>{k==='active'?items.filter(w=>workBucket(w,today)!=='closed').length:items.filter(w=>workBucket(w,today)===k).length}</b></button>)}</div>{adds}</div>
   {layout==="list"&&pulse}<div className="work-desk-filters"><Field label="بحث بالعنوان أو القضية" value={search} onChange={setSearch}/>{people}{kinds}{toggle}{!aside&&roll}</div>
   <div className="work-desk-body">{list}</div></section>{editor}</div>;
 return <><div className="page-head"><div><div className="eyebrow">OFFICE / WORK</div><h1>المهام والجلسات</h1><p className="subtitle">مسؤول واضح لكل موعد، ونتيجة محفوظة لكل مهمة أو جلسة. التنبيهات تظهر داخل التطبيق عند فتحه.</p></div>{adds}</div>
 <div className="office-cards">{(['overdue','today','upcoming','closed'] as const).map(b=><button key={b} data-tilt className={'office-card '+(bucket===b?'selected':'')} onClick={()=>setBucket(b)}><span>{WORK_BUCKETS[b]}</span><b>{items.filter(w=>workBucket(w,today)===b).length}</b></button>)}</div>
 <section className="panel"><div className="office-toolbar"><Field label="بحث بالعنوان أو القضية" value={search} onChange={setSearch}/><OfficeSelect label="المواعيد" value={bucket} onChange={setBucket} options={[['active','كل الأعمال المفتوحة'],...Object.entries(WORK_BUCKETS)]} empty="كل المواعيد"/>{people}{kinds}</div>
 {roll}
 {toggle}
 {layout==='list'&&pulse}
 {list}</section>
 {editor}</>;
}
const weekdays=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
function WorkCalendar({month,onMonth,items,today,members,onOpen,onAdd}:{month:string;onMonth:(month:string)=>void;items:WorkItem[];today:string;members:OfficeContext['members'];onOpen:(item:WorkItem)=>void;onAdd?:(date:string)=>void}) {
 const byDay=new Map<string,WorkItem[]>();for(const w of items)byDay.set(w.dueDate,[...(byDay.get(w.dueDate)||[]),w]);
 const label=new Intl.DateTimeFormat('ar-KW',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
 return <div className="work-calendar"><div className="calendar-head"><button className="btn" onClick={()=>onMonth(shiftMonth(month,-1))} aria-label="الشهر السابق">السابق</button><h3 aria-live="polite">{label}</h3><button className="btn" onClick={()=>onMonth(today.slice(0,7))}>هذا الشهر</button><button className="btn" onClick={()=>onMonth(shiftMonth(month,1))} aria-label="الشهر التالي">التالي</button></div>
 <div className="calendar-grid" role="grid" aria-label={'تقويم '+label}>{weekdays.map(d=><div key={d} className="calendar-weekday" role="columnheader">{d}</div>)}{monthGrid(month).map(date=>{const list=byDay.get(date)||[];return <div key={date} role="gridcell" className={'calendar-day'+(date.slice(0,7)!==month?' outside':'')+(date===today?' today':'')}><div className="calendar-date"><span className="mono">{Number(date.slice(8))}</span>{onAdd&&<button className="calendar-add" onClick={()=>onAdd(date)} aria-label={'إضافة مهمة في '+formatDate(date)}>+</button>}</div>{list.slice(0,3).map(w=>{const b=workBucket(w,today);return <button key={w.id} className={'calendar-item '+w.kind+' '+b} onClick={()=>onOpen(w)} title={memberName(members.find(m=>m.id===w.assigneeId))||''}>{w.dueTime&&<span className="calendar-time" dir="ltr">{w.dueTime}</span>}{w.title}</button>})}{list.length>3&&<small className="muted">+{list.length-3} أخرى</small>}</div>})}</div></div>;
}
function WorkEditor({hints,canModerate=false,item,records,context,onClose,onSaved,onOpenCase,nav,onNavigate,enter}:{canModerate?:boolean;hints?:{titles:string[];places:string[]};item:WorkItem;records:CaseSummary[];context:OfficeContext;onClose:()=>void;onSaved:()=>void;onOpenCase?:(record:CaseSummary)=>void;nav?:WindowNav;onNavigate?:(dir:'prev'|'next')=>void;enter?:Enter}) {
 const [draft,setDraft]=useState(item),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[history,setHistory]=useState<Change[]|null>(item.revision?null:[]),[historyError,setHistoryError]=useState('');
 const set=<K extends keyof WorkItem>(key:K,value:WorkItem[K])=>setDraft(old=>({...old,[key]:value}));
 const commentsOn=useCommentsAvailable(),canEdit=context.permissions.canEdit,dirty=JSON.stringify(draft)!==JSON.stringify(item);
 useEffect(()=>{if(item.revision)officeRequest<Change[]>('work_history',{id:item.id}).then(setHistory).catch(e=>setHistoryError(e.message))},[item.id,item.revision]);
 const cases=records.filter(c=>c.id===draft.caseId||(!c.archived&&(normalizeSearch([c.code,c.autoNumber,clientName(c),c.opponent].join(' ')).includes(normalizeSearch(search))||matchesCivilId(c,search))));
 const linked=records.find(c=>c.id===draft.caseId),member=(id?:string)=>memberName(context.members.find(m=>m.id===id))||'';
 const ready=!!draft.title.trim()&&!!draft.dueDate&&(!!draft.assigneeId||draft.kind==='hearing')&&(draft.kind!=='hearing'||!!draft.caseId)&&(!workNoteNeeded(draft.status)||!!draft.completionNote.trim());
 async function save(){if(!canEdit||!ready)return;setBusy(true);setError('');try{const r=await officeRequest<{held?:HeldSitting}>('save_work',{item:draft});if(r?.held){addHeld([r.held]);toast.info(heldWords(r.held),{duration:9000});onSaved();return}toast.success('حُفظ العمل في سجل المكتب');if(!item.revision&&draft.kind==='hearing'&&draft.caseId)await firstPapers(draft.caseId,draft.dueDate);onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const b=workBucket(draft,todayISO());
 return <RecordWindow size="compact" eyebrow={draft.kind==='hearing'?'جلسة':'مهمة'} title={draft.title.trim()||(draft.kind==='hearing'?'جلسة جديدة':'مهمة جديدة')} subtitle={linked?`${linked.code||linked.autoNumber||'بلا كود'} · ${clientName(linked)} ضد ${linked.opponent||'—'}`:'عمل مكتبي عام'}
  badges={<><span className={'tag '+(b==='overdue'?'amber':b==='closed'?'green':'')}>{WORK_BUCKETS[b]}</span>{draft.priority==='urgent'&&<span className="tag amber">عاجلة</span>}</>}
  facts={[['الموعد',draft.dueDate?formatDate(draft.dueDate):''],['الوقت',draft.dueTime],['المسؤول',member(draft.assigneeId)],['الحالة',WORK_STATUSES[draft.status]],['المكان',draft.location],['أنشأه',item.createdBy||'']]}
  quick={<>{canEdit&&draft.status!=='done'&&<button type="button" className="btn" onClick={()=>{set('status','done');setTimeout(()=>document.querySelector<HTMLTextAreaElement>('.record-window textarea[data-completion]')?.focus(),50)}}><CheckCheck size={16}/> إتمام العمل</button>}{canEdit&&draft.kind==='task'&&draft.status!=='done'&&draft.status!=='not_done'&&<button type="button" className="btn" onClick={()=>{set('status','not_done');setTimeout(()=>document.querySelector<HTMLTextAreaElement>('.record-window textarea[data-completion]')?.focus(),50)}}><CircleSlash size={16}/> غير منجز</button>}{canEdit&&draft.kind==='task'&&draft.status!=='postponed'&&draft.status!=='done'&&draft.status!=='not_done'&&<button type="button" className="btn" onClick={()=>set('status','postponed')}><CalendarClock size={16}/> تأجيل</button>}{linked&&onOpenCase&&<button type="button" className="btn" onClick={()=>{onClose();onOpenCase(linked)}}><ArrowUpLeft size={16}/> فتح القضية</button>}</>}
  nav={nav} onNavigate={onNavigate} unit="العمل" enter={enter} dirty={dirty&&canEdit} busy={busy} onSave={canEdit?()=>void save():undefined} onClose={onClose}
  needs={canEdit?[!draft.title.trim()&&'أدخل «عنوان العمل»',!draft.dueDate&&'اختر «تاريخ الموعد»',!draft.assigneeId&&draft.kind!=='hearing'&&'اختر «الموظف المسؤول»',draft.kind==='hearing'&&!draft.caseId&&'اختر «القضية المرتبطة»؛ الجلسة تُسجل على قضية',workNoteNeeded(draft.status)&&!draft.completionNote.trim()&&(draft.status==='not_done'?'اكتب «سبب عدم الإنجاز»':'اكتب «نتيجة المهمة» لإغلاقها')]:[]}
  footer={<>{canEdit&&<button type="submit" form="work-form" className="btn primary" disabled={busy||!ready}>{busy?'جارٍ الحفظ…':'حفظ العمل'}</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  <form id="work-form" onSubmit={e=>{e.preventDefault();void save()}}><fieldset disabled={busy||!canEdit}><div className="form-grid"><div className="wide"><Field label="عنوان العمل" suggestions={hints?.titles} value={draft.title} onChange={v=>set('title',v)}/></div><OfficeSelect label="نوع العمل" value={draft.kind} onChange={v=>set('kind',v as WorkItem['kind'])} options={[["task","مهمة"],["hearing","جلسة"]]}/><OfficeSelect label="الموظف المسؤول" value={draft.assigneeId} onChange={v=>set('assigneeId',v)} empty={draft.kind==='hearing'?'بلا مسؤول':undefined} options={context.members.filter(m=>m.id===draft.assigneeId||(m.enabled&&(!m.permissions||(m.permissions.sections.includes('work')||m.permissions.sections.includes('secretary'))&&(!draft.caseId||m.permissions.caseScope==='all'||m.permissions.caseIds.includes(draft.caseId))))).map(m=>[m.id,(m.displayName||m.username)+(m.enabled?'':' (موقوف — اختر موظفاً فعالاً)')])}/><DateField label="تاريخ الموعد" value={draft.dueDate} onChange={v=>set('dueDate',v)}/><Field label="الوقت (بتوقيت المكتب)" value={draft.dueTime} onChange={v=>set('dueTime',v)} type="time"/><OfficeSelect label="الأولوية" value={draft.priority} onChange={v=>set('priority',v as WorkItem['priority'])} options={[["normal","عادية"],["urgent","عاجلة"]]}/><OfficeSelect label="التذكير قبل الموعد" value={String(draft.remindDays??1)} onChange={v=>set('remindDays',Number(v))} options={REMIND_OPTIONS}/><OfficeSelect label="حالة العمل" value={draft.status} onChange={v=>set('status',v as WorkItem['status'])} options={Object.entries(WORK_STATUSES).filter(([k])=>draft.kind==='task'||(k!=='postponed'&&k!=='not_done')||k===item.status)}/><Field label="البحث عن القضية" value={search} onChange={setSearch} placeholder="الكود أو الرقم الآلي أو الطرف"/><OfficeSelect label="القضية المرتبطة" value={draft.caseId} onChange={v=>set('caseId',v)} options={cases.map(c=>[c.id,`${caseCode(c)||c.autoNumber||'بلا كود'} · ${clientName(c)} / ${c.opponent}`])} empty={draft.kind==='hearing'?'اختر قضية للجلسة':'عمل مكتبي عام'}/><Field label="المحكمة / المكان" suggestions={hints?.places} value={draft.location} onChange={v=>set('location',v)} wide/><Field label="تفاصيل العمل" value={draft.notes} onChange={v=>set('notes',v)} multiline wide/>{draft.kind==='task'&&<WorkChecklist items={draft.checklist||[]} onChange={v=>set('checklist',v)} disabled={busy||!canEdit}/>}<label className="field wide"><span>{workNoteLabel(draft.status)}</span><textarea data-completion value={draft.completionNote} onChange={e=>set('completionNote',e.target.value)}/></label></div>{draft.status==='done'&&<p className="subtitle">يلزم تدوين النتيجة قبل إتمام العمل. يسجل وقت الإتمام واسم المستخدم تلقائياً.</p>}{draft.status==='not_done'&&<p className="subtitle">يلزم تدوين سبب عدم الإنجاز. يسجل الوقت واسم المستخدم تلقائياً.</p>}{draft.status==='postponed'&&<p className="subtitle">انقل «تاريخ الموعد» إلى اليوم الجديد، ودوّن سبب التأجيل إن وجد.</p>}{error&&<p role="alert" className="notice">{error}</p>}</fieldset></form>{item.revision?<WorkFiles workId={item.id} initial={item.files||[]} canAdd={canEdit} canRemove={f=>canEdit&&(f.uploaderId===context.user.id||context.user.role==='owner')}/>:<p className="muted work-files-empty">احفظ العمل أولاً، ثم أرفق ملفاته هنا.</p>}{commentsOn&&!!item.revision&&<CommentThread target={{targetType:'work',targetId:item.id}} userId={context.user.id} isOwner={canModerate} canPost={canEdit}/>}{historyError&&<p role="alert">تعذر تحميل سجل التغييرات: {historyError}</p>}{history?<RecordHistory initial={history} action="work_history" data={{id:item.id}} people={Object.fromEntries(context.members.map(m=>[m.id,memberName(m)]))}/>:<p role="status">جارٍ تحميل التغييرات…</p>}</RecordWindow>;
}

/** The list's summary tiles: the open work day by day (what is late first), on whom it falls, and of what kind. */
function WorkPulse({items,today,members,assignee,onAssignee,kind,onKind}:{items:WorkItem[];today:string;members:OfficeContext['members'];assignee:string;onAssignee:(v:string)=>void;kind:string;onKind:(v:string)=>void}){
 const p=useMemo(()=>workPulse(items,today),[items,today]),tones=['brand','blue','amber'] as const;
 const top=p.people.slice(0,3),rest=p.people.slice(3).reduce((n,[,v])=>n+v,0);
 return <PulseStrip label="ملخص المهام والجلسات">
  <DayBars title="المفتوحة يوماً بيوم" sub={`المفتوحة: ${p.total}`} days={[{label:'متأخرة',value:p.late,tone:'red'},...p.days.map((d,i)=>({label:d.label,value:d.value,tone:(i===0?'amber':'brand') as 'amber'|'brand'})),{label:'لاحقاً',value:p.later,tone:'grey'}]}/>
  <PulseTile title="على من" sub="المفتوحة لكل موظف" parts={[...top.map(([id,n],i)=>({label:memberName(members.find(m=>m.id===id))||'غير متاح',value:n,tone:tones[i],on:assignee===id,onClick:()=>onAssignee(assignee===id?'':id)})),...(rest?[{label:'آخرون',value:rest,tone:'grey' as const}]:[])]}/>
  <PulseTile title="النوع" value={p.urgent||undefined} sub={p.urgent?'عاجلة':undefined} parts={[{label:'جلسات',value:p.hearings,tone:'brand',on:kind==='hearing',onClick:()=>onKind(kind==='hearing'?'':'hearing')},{label:'مهام',value:p.tasks,tone:'blue',on:kind==='task',onClick:()=>onKind(kind==='task'?'':'task')}]}/>
 </PulseStrip>;
}
