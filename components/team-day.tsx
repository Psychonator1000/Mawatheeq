import {useEffect,useMemo,useState} from 'react';
import {toast} from 'sonner';
import {ArrowUpLeft,CalendarClock,Check,ChevronLeft,ChevronRight,Circle,CircleCheck,Copy,Hourglass,LoaderCircle,Printer,TriangleAlert,Undo2,UsersRound,X} from 'lucide-react';
import {type CaseRecord,formatDate,todayISO} from '@/lib/domain';
import {type Member,type WorkItem} from '@/lib/office';
import {normalizeSearch} from '@/lib/case-browse';
import {CONFIRM_LABELS,NOTES,REPORT_PARTS,STATUS_LABELS,carriesHeld,cleanReport,fieldText,lineStand,lineText,memberLabel,parties,readReport,reportCount,reportText,reportsHtml,toBeWritten,type Mission,type ReportLine,type ReportPart,type StoredReport,type WaitingReport} from '@/lib/daily-report';
import {clock,weekday,LINE_FILTERS,TILE_STATES,lineCaseId,passesLine,type LineFilter,type TeamLine,type Tile,type TileState} from '@/lib/team-day';
import {goingToCases,type HeldSitting} from '@/lib/report-waiting';
import {dailyRequest,officeRequest} from '@/lib/local-auth';
import {titled} from '@/lib/staff-accounts';
import {printHtml} from '@/lib/print';
import {SelectList} from './filter-select';
import {WaitingSitting,heldNext,heldWhat,settleSitting} from './held-sittings';

const writer=(r:{displayName:string;username:string})=>r.displayName?titled(r.displayName):r.username;
type Settled=StoredReport&{unwritten?:number};

/** Confirmed, or returned with a word: said in a message, the report as it now stands given back. */
export async function settleReport(r:StoredReport,action:'confirm'|'return',note='',going=''):Promise<Settled>{
 const done=await dailyRequest<Settled>(action,{userId:r.userId,date:r.date,revision:r.revision,...(action==='return'?{note}:{})}),who=writer(r);
 if(action==='return')toast.success('أُعيد التقرير إلى '+who);
 else if(done.unwritten)toast.warning('اعتُمد تقرير '+who+'، وتعذر تسجيل بعض أسطره',{description:`عدد الأسطر التي لم تُسجّل: ${done.unwritten}. هي معلّمة في التقرير، وتُسجَّل من القضية نفسها.`});
 else toast.success('اعتُمد تقرير '+who+(going?` · سُجّل في القضايا: ${going}`:''));
 return done;
}
/** What of a report reaches the cases once it is confirmed, in words. */
export const goingOf=(r:StoredReport)=>{const p=cleanReport(readReport(r.payload));return goingToCases(p.hearings.filter(l=>toBeWritten(l,'hearings')||carriesHeld(l,r.heldCases)).length,p.admin.filter(l=>toBeWritten(l,'admin')).length)};

const TILE_ICON:Record<TileState,React.ReactNode>={open:null,waiting:<Hourglass size={12} aria-hidden/>,done:<Check size={13} aria-hidden/>,late:<TriangleAlert size={13} aria-hidden/>};
const SHOWN=14,WORK_SHOWN=3;
/** What was opened at the foot of the table comes up whole. */
const intoView=(el:HTMLElement|null)=>{el?.scrollIntoView({block:'nearest'})};

/**
 * The team's day as one table: a line a person, every sitting a small tile that says where it stands. Pressing a tile opens
 * that sitting under its line, to post it or open its case; what waits to be confirmed is read one at a time («OneAtATime»).
 */
export function TeamTable({lines,date,today,waiting,members,work,canAssign,row,addTask,filterTasks,openCase,onDay,onRead,onConfirm,onSettled,onAssigned,onPrint,empty}:{
 lines:TeamLine[]|null;date:string;today:string;/** «3 تقارير بانتظار اعتمادك», with what waits from other days. */waiting:string;members:Member[];work:WorkItem[];canAssign:boolean;
 row:(m:Mission,shut:()=>void)=>React.ReactNode;addTask:React.ReactNode;filterTasks:React.ReactNode;openCase:(id:string)=>(()=>void)|undefined;onDay:(id:string)=>void;
 onRead:(l:TeamLine)=>void;/** From the first one waiting. */onConfirm:()=>void;onSettled:(h:HeldSitting,confirmed?:boolean)=>void;onAssigned:()=>void;onPrint:()=>void;empty:React.ReactNode}){
 const [filter,setFilter]=useState<LineFilter>('all'),[q,setQ]=useState(''),[open,setOpen]=useState<{line:string;key:string}|null>(null),[full,setFull]=useState<Set<string>>(new Set());
 const shown=(lines||[]).filter(l=>passesLine(l,filter)&&(!q.trim()||normalizeSearch(l.name||'بلا مسؤول').includes(normalizeSearch(q)))),sent=lines?.some(l=>l.status==='sent');
 const toggle=(line:string,key:string)=>setOpen(o=>o?.line===line&&o.key===key?null:{line,key});
 // Escape closes the open sitting; an open list or calendar in it closes first.
 const isOpen=!!open;useEffect(()=>{if(!isOpen)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('[role=dialog],[role=alertdialog]')){e.preventDefault();setOpen(null)}};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[isOpen]);
 // The rest of a long line, at a press; and folded again.
 const more=(id:string)=>setFull(s=>{const n=new Set(s);if(!n.delete(id))n.add(id);return n});
 return <section className="team-table" aria-label="تقارير الفريق">
  <h2 className="sr-only">الفريق {date===today?'اليوم':'في هذا اليوم'}</h2>
  <div className="team-tools">
   {!!lines?.length&&<div className="work-chips day-chips team-chips" role="group" aria-label="تصفية الفريق">{LINE_FILTERS.map(([k,l])=><button key={k} type="button" className={'work-chip'+(filter===k?' on':'')+(k==='late'?' late':'')} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{l}<b>{lines.filter(x=>(k!=='all'||x.status)&&passesLine(x,k)).length}</b></button>)}</div>}
   {waiting&&<button type="button" className="team-waiting" title="تُعرض واحداً بعد آخر للقراءة والاعتماد" onClick={onConfirm}><Hourglass size={14} aria-hidden/>{waiting}<ChevronLeft size={15} aria-hidden/></button>}
   <div className="actions">{!!lines&&lines.length>8&&<input className="team-search" type="search" aria-label="بحث عن شخص في الفريق" placeholder="ابحث عن اسم…" value={q} onChange={e=>setQ(e.target.value)}/>}
    {filterTasks}{addTask}<button type="button" className="btn" disabled={!sent} onClick={onPrint}><Printer size={15}/> طباعة المرسلة</button></div></div>
  {!lines?<p role="status" className="day-empty"><LoaderCircle className="spin" size={14}/> جارٍ تحميل التقارير…</p>:!lines.length?empty:<>
   <div className="team-rows" role="table" aria-label="يوم كل شخص">
    <div className="team-row head" role="row"><span role="columnheader">الاسم والتقرير</span><span role="columnheader">الجلسات<i>: اضغط الرقم لترحيل الجلسة أو فتح القضية</i></span><span role="columnheader">المهام والمواعيد</span><span role="columnheader" className="sr-only">الإجراء</span></div>
    {!shown.length&&<p className="day-empty">لا أحد بهذا التصنيف.</p>}
    {shown.map(l=>{const id=l.id||'-',all=full.has(id),lateFold=l.late.length>3&&!all,tiles=[...(lateFold?[]:l.late),...l.tiles.slice(0,all?undefined:SHOWN)],hidden=all?0:Math.max(0,l.tiles.length-SHOWN);
     const at=open?.line===id?open.key:'',picked=at?[...l.tiles,...l.late].find(t=>t.key===at):undefined,task=at?l.work.find(m=>m.key===at):undefined,works=all?l.work:l.work.slice(0,WORK_SHOWN);
     const status=l.report?.confirm?CONFIRM_LABELS[l.report.confirm]:l.status&&STATUS_LABELS[l.status],mineReport=l.report?.confirm==='waiting'&&l.mine,ownHeld=l.mine&&!mineReport;
     return <div key={id} className={'team-row s-'+(l.status||'other')+(at?' opened':'')} role="row" aria-label={l.name||'بلا مسؤول'}>
      <div className="team-who" role="cell">{l.member?<button type="button" className="team-name" title={'يوم '+l.name+': قائمته وتقريره'} onClick={()=>onDay(l.id)}>{l.name}<ArrowUpLeft size={13} aria-hidden/></button>:<b className={l.name?'':'nobody'}>{l.name||'بلا مسؤول'}</b>}
       {l.status?<span className={'tag '+(l.report?.confirm==='returned'||l.status==='none'?'red':l.status==='draft'||l.report?.confirm==='waiting'?'amber':'green')}>{l.status==='sent'?(l.report!.confirm==='confirmed'?status+' '+clock(l.report!.confirmAt):'أُرسل '+clock(l.report!.submittedAt)+(l.report!.confirm?' · '+(mineReport?'بانتظار اعتمادك':status):'')):l.report?.confirm==='returned'?status:STATUS_LABELS[l.status]}</span>
        :<small>{l.name?'لا يكتب تقريراً':[l.tiles.length+l.late.length&&'الجلسات '+(l.tiles.length+l.late.length),l.work.length&&'المهام '+l.work.length].filter(Boolean).join(' · ')+' · لا يتولاها أحد'}</small>}
       {l.said&&<small title={'في التقرير: '+l.said}>{l.said}</small>}</div>
      <div className="team-tiles" role="cell">{lateFold&&<button type="button" className="team-tile t-late" onClick={()=>more(id)}>{TILE_ICON.late}{l.late.length} متأخرة</button>}
       {tiles.map(t=><button key={t.key} type="button" className={'team-tile t-'+t.state} aria-expanded={at===t.key} aria-label={t.code+'، '+TILE_STATES[t.state]} title={[t.about,TILE_STATES[t.state]].filter(Boolean).join('\n')} onClick={()=>toggle(id,t.key)}>{TILE_ICON[t.state]}{t.code}</button>)}
       {hidden>0&&<button type="button" className="team-more" dir="ltr" aria-label={'عرض '+hidden+' أخرى'} onClick={()=>more(id)}>+{hidden}</button>}
       {all&&(l.tiles.length>SHOWN||l.late.length>3||l.work.length>WORK_SHOWN)&&<button type="button" className="team-more" onClick={()=>more(id)}>أقل</button>}
       {!tiles.length&&!lateFold&&<span className="none">لا جلسات</span>}</div>
      <div className="team-work" role="cell">{works.map(m=><button key={m.key} type="button" className={'w-'+m.state} aria-expanded={at===m.key} title={[m.title,m.sub,m.place,m.result].filter(Boolean).join('\n')} onClick={()=>toggle(id,m.key)}>
        {m.kind==='deadline'?<Hourglass size={14} aria-hidden/>:m.kind==='followup'?<CalendarClock size={14} aria-hidden/>:m.state==='done'?<CircleCheck size={15} aria-hidden/>:<Circle size={15} aria-hidden/>}
        <span>{m.kind==='deadline'?'موعد طعن '+m.title:m.kind==='followup'?'متابعة '+m.title:m.title}</span></button>)}
       {l.work.length>works.length&&<button type="button" className="team-more" dir="ltr" aria-label={'عرض '+(l.work.length-works.length)+' أخرى'} onClick={()=>more(id)}>+{l.work.length-works.length}</button>}
       {!l.work.length&&<span className="none">لا مهام</span>}</div>
      <div className="team-act" role="cell">{mineReport?<button type="button" className="btn primary" onClick={()=>onRead(l)}>قراءة واعتماد</button>:ownHeld?<button type="button" className="btn primary" onClick={()=>onRead(l)}>مراجعة الجلسة</button>
       :l.report?<button type="button" className="btn" onClick={()=>onRead(l)}>التقرير</button>
       :!l.id&&canAssign&&l.tiles.some(t=>t.mission)?<button type="button" className="btn" onClick={()=>{const t=l.tiles.find(x=>x.mission)!;if(at!==t.key)toggle(id,t.key)}}>تكليف</button>:null}</div>
      {(picked||task)&&<div key={at} className="team-open" role="cell" ref={intoView}>
       {!l.id&&canAssign&&picked?.mission?.c&&picked.state!=='done'&&<Assign key={picked.key} m={picked.mission} members={members} work={work} onDone={()=>{setOpen(null);onAssigned()}}/>}
       {picked?.held?<ul className="team-held"><WaitingSitting h={picked.held} onSettled={ok=>{setOpen(null);onSettled(picked.held!,ok)}} onOpen={openCase(picked.held.caseId)}/></ul>
        :picked&&(picked.state==='waiting'||picked.state!=='late'&&picked.state!==picked.mission?.state)?<Told t={picked} openCase={openCase} read={l.report?()=>onRead(l):undefined} mine={mineReport}/>
        :<>{row((picked?.mission||task)!,()=>setOpen(null))}</>}
       <button type="button" className="icon-btn team-shut" aria-label="إغلاق" onClick={()=>setOpen(null)}><X size={15}/></button></div>}
     </div>})}
   </div>
   <p className="team-key" aria-label="معنى الألوان">{(['open','waiting','done','late'] as TileState[]).map(k=><span key={k}><i className={'team-tile t-'+k} aria-hidden>{TILE_ICON[k]}0000</i>{TILE_STATES[k]}</span>)}</p></>}
 </section>;
}

/** A sitting told by a report, and in no case yet or in one this account does not list. */
function Told({t,openCase,read,mine}:{t:Tile;openCase:(id:string)=>(()=>void)|undefined;read?:()=>void;mine:boolean}){
 const go=openCase(t.mission?.c?.id||(t.key.startsWith('r:')?t.key.slice(2):''));
 return <p className="team-told"><b>{t.code}</b><span>{t.about}</span><span className={'tag '+(t.state==='waiting'?'amber':'green')}>{TILE_STATES[t.state]}</span>
  <span className="actions">{go&&<button type="button" className="btn" onClick={go}><ArrowUpLeft size={14}/> فتح القضية</button>}{read&&<button type="button" className={'btn'+(mine?' primary':'')} onClick={read}>{mine?'قراءة واعتماد':'التقرير'}</button>}</span></p>;
}

/** «من يحضرها؟»: names who attends a sitting nobody has, on the office's calendar («المهام والجلسات»), at its own date. */
function Assign({m,members,work,onDone}:{m:Mission;members:Member[];work:WorkItem[];onDone:()=>void}){
 const [busy,setBusy]=useState(false),c=m.c!;
 const give=async(id:string)=>{if(!id)return;setBusy(true);
  const at=work.find(w=>w.kind==='hearing'&&w.caseId===c.id&&w.dueDate===m.date&&w.status!=='cancelled');
  try{await officeRequest('save_work',{item:at?{...at,assigneeId:id}:{id:crypto.randomUUID(),revision:0,caseId:c.id,title:'جلسة '+m.title,kind:'hearing',dueDate:m.date,dueTime:m.time||'',assigneeId:id,priority:'normal',status:'open',location:m.place.slice(0,500),notes:'',completionNote:''}});
   toast.success(`كُلّف ${memberLabel(members.find(x=>x.id===id))} بحضور جلسة ${m.title}`);onDone()}catch(e){toast.error((e as Error).message);setBusy(false)}};
 return <label className="team-assign"><span>من يحضرها؟</span><SelectList aria-label={'من يحضر جلسة '+m.title} value="" disabled={busy} onChange={e=>void give(e.target.value)}><option value="">اختر اسماً</option>{members.filter(x=>x.enabled).map(x=><option key={x.id} value={x.id}>{memberLabel(x)}</option>)}</SelectList></label>;
}

/** One thing on the reading page: a report, or a sitting entered straight into its case. */
export type Turn={key:string;name:string;report?:{userId:string;date:string};sitting?:HeldSitting};
export const turnsOf=(waiting:WaitingReport[],sittings:HeldSitting[]):Turn[]=>[...waiting.map(w=>({key:'r:'+w.userId+':'+w.date,name:writer(w),report:{userId:w.userId,date:w.date}})),...sittings.map(h=>({key:'s:'+h.id,name:titled(h.name),sitting:h}))];

/**
 * What waits for this person, one at a time over the whole page: read it, «اعتماد والتالي», and the next one comes. With one
 * report given (`only`) it is that report alone, to read. Escape goes back to the team, the arrows to the one before or after.
 */
export function OneAtATime({turns,only,start,records,printedBy,openCase,onClose,onSettled,onStale}:{turns:Turn[];only?:Turn;start:string;records:CaseRecord[];printedBy:string;
 openCase:(id:string)=>(()=>void)|undefined;onClose:()=>void;onSettled:(t:Turn,confirmed:boolean,r?:Settled)=>void;/** It could not be: settled by someone else meanwhile, perhaps. */onStale:()=>void}){
 const [at,setAt]=useState(start),[done,setDone]=useState(0),[got,setGot]=useState<Record<string,StoredReport|null>>({});
 const list=only?[only]:turns,i=Math.max(0,list.findIndex(t=>t.key===at)),turn=list[i],next=list[i+1],total=done+list.length;
 const need=[turn,next].filter(t=>t?.report&&got[t.key]===undefined).map(t=>t!.report!.date).filter((d,n,a)=>a.indexOf(d)===n).join(' ');
 useEffect(()=>{if(!need)return;let on=true;for(const d of need.split(' '))dailyRequest<{reports:StoredReport[]}>('list',{from:d,to:d}).then(r=>{if(!on)return;
   setGot(g=>{const n={...g};for(const t of list)if(t.report?.date===d)n[t.key]=r.reports.find(x=>x.userId===t.report!.userId&&x.date===d)||null;return n})}).catch(e=>{if(on)toast.error((e as Error).message)});
  return()=>{on=false}},[need]); // eslint-disable-line react-hooks/exhaustive-deps -- the list is read when the answer comes
 const step=(n:number)=>{const t=list[i+n];if(t)setAt(t.key)};
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.defaultPrevented||document.querySelector('[role=dialog],[role=alertdialog]')||(e.target as HTMLElement).closest?.('input,textarea,select,[contenteditable]'))return;
   if(e.key==='Escape'){e.preventDefault();onClose()}else if(e.key==='ArrowLeft')step(1);else if(e.key==='ArrowRight')step(-1)};
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)});
 // Settled elsewhere meanwhile, and nothing left: back to the team.
 const none=!turn;useEffect(()=>{if(none)onClose()},[none]); // eslint-disable-line react-hooks/exhaustive-deps -- closes once
 if(!turn)return null;
 const report=turn.report?got[turn.key]:undefined,h=turn.sitting;
 const settled=(confirmed:boolean,r?:Settled)=>{setDone(n=>n+1);const to=next||list[i-1];onSettled(turn,confirmed,r);if(to&&!only)setAt(to.key);else onClose()};
 const again=()=>{onStale();setGot(g=>{const n={...g};delete n[turn.key];return n})};
 return <section className="one" aria-label={only?'قراءة التقرير':'بانتظار اعتمادك'}>
  <div className="one-top">{!only&&<><b>بانتظار اعتمادك</b>{total<=16&&total>1&&<span className="one-steps" aria-hidden>{Array.from({length:total},(_,n)=><i key={n} className={n<done?'done':n===done+i?'on':''}/>)}</span>}<span role="status">{done+i+1} من {total}</span></>}
   <button type="button" className="btn" onClick={onClose}><UsersRound size={15}/> عرض الفريق كله</button></div>
  <div className="one-stage">{list.length>1&&<button type="button" className="one-nav" aria-label="السابق" title={list[i-1]?.name} disabled={!i} onClick={()=>step(-1)}><ChevronRight size={22}/></button>}
   <article className="one-sheet" key={turn.key}>
    {h?<SittingSheet h={h} openCase={openCase}/>:report===undefined?<p role="status" className="day-empty"><LoaderCircle className="spin" size={14}/> جارٍ تحميل التقرير…</p>:!report?<p className="day-empty">تغيّر هذا التقرير أو أُزيل. حدّث الصفحة.</p>:<ReportSheet r={report} records={records} printedBy={printedBy} openCase={openCase}/>}
    {(h||report?.confirm==='waiting')&&<Settle key={turn.key} name={turn.name} sitting={!!h} next={next?.name} words={h?'':goingOf(report!)}
     act={async(action,note)=>{if(h){await settleSitting(h,action,note);settled(action==='confirm')}else settled(action==='confirm',await settleReport(report!,action,note,goingOf(report!)))}} onFailed={again}/>}
   </article>
   {list.length>1&&<button type="button" className="one-nav" aria-label="التالي" title={next?.name} disabled={!next} onClick={()=>step(1)}><ChevronLeft size={22}/></button>}</div>
 </section>;
}

/** The two buttons at the foot of what is read: «إعادة للتعديل» with a word on what to change, and «اعتماد». */
function Settle({name,sitting,next,words,act,onFailed}:{name:string;sitting:boolean;next?:string;words:string;act:(a:'confirm'|'return',note?:string)=>Promise<void>;onFailed:()=>void}){
 const [note,setNote]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const go=async(a:'confirm'|'return')=>{setBusy(true);try{await act(a,note||'')}catch(e){toast.error((e as Error).message,{duration:9000});setBusy(false);onFailed()}};
 if(note!==null)return <form className="one-foot" aria-label="إعادة للتعديل" onSubmit={e=>{e.preventDefault();void go('return')}}>
  <input autoFocus aria-label="ما المطلوب تعديله؟" placeholder={'ما المطلوب من '+name+' تعديله؟'} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setNote(null)}}}/>
  <button type="button" className="btn" disabled={busy} onClick={()=>setNote(null)}>إلغاء</button><button className="btn primary" disabled={busy||!note.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<Undo2 size={15}/>} {sitting?'إعادة الجلسة':'إعادة التقرير'}</button></form>;
 return <div className="one-foot" role="group" aria-label="الاعتماد"><button type="button" className="btn" disabled={busy} onClick={()=>setNote('')}><Undo2 size={15}/> إعادة للتعديل</button>
  <span className="one-going">{sitting?'تُسجَّل في القضية بعد اعتمادك':words?<>يُسجَّل في القضايا بعد اعتمادك: <b>{words}</b></>:'لا أسطر فيه تُسجَّل في القضايا'}</span>
  {next&&<small>بعده: {next}</small>}<button type="button" className="btn primary full" disabled={busy} onClick={()=>void go('confirm')}>{busy?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} {next?'اعتماد والتالي':'اعتماد'}</button></div>;
}

/** A report as it is read before confirming: its sittings in columns with their case, then the rest of the day's work. */
function ReportSheet({r,records,printedBy,openCase}:{r:StoredReport;records:CaseRecord[];printedBy:string;openCase:(id:string)=>(()=>void)|undefined}){
 const payload=useMemo(()=>cleanReport(readReport(r.payload)),[r.payload]),byId=useMemo(()=>new Map(records.map(c=>[c.id,c])),[records]),name=writer(r);
 const sent=r.submittedAt?'أُرسل '+clock(r.submittedAt):'مسودة',state=r.confirm==='confirmed'?`اعتُمد ${clock(r.confirmAt)}${r.confirmBy?' من '+titled(r.confirmBy):''}`:'';
 const print=()=>{if(!printHtml(reportsHtml([{name,date:formatDate(r.date),payload,sent:sent+(state?' · '+state:'')}],printedBy,formatDate(todayISO()))))toast.error('تعذر فتح الطباعة.')};
 // While it waits, the foot says what will reach the cases: a line is marked only where it does not, or already has.
 const stand=(l:ReportLine,part:ReportPart)=>{const s=lineStand(r,l,part),text=r.confirm!=='waiting'||s?.written?s?.text:part==='hearings'&&!s?'لا تصل إلى قضية':'';return text&&<small className={'read-mark'+(s?.written?'':' not')}>{text}</small>};
 return <><header className="one-head"><h2>{name}</h2><span>{`تقرير ${weekday(r.date)} ${formatDate(r.date)} · ${sent}`}{state&&' · '+state}</span>
   <div className="actions"><button type="button" className="btn" onClick={print}><Printer size={15}/> طباعة</button><button type="button" className="btn" onClick={()=>void navigator.clipboard?.writeText(reportText(payload,name,formatDate(r.date))).then(()=>toast.success('نُسخ التقرير'))}><Copy size={15}/> نسخ</button></div></header>
  <div className="one-body">{r.confirm==='returned'&&<div className="report-back"><Undo2 size={15} aria-hidden/><p><b>أُعيد للتعديل{r.confirmBy?' من '+titled(r.confirmBy):''}:</b> {r.returnNote}</p></div>}
   {REPORT_PARTS.map(({key,title})=>payload[key].length?<section key={key}><h3>{title} <b>{payload[key].length}</b></h3>
    {key==='hearings'?<ul className="one-sittings">{payload.hearings.map((l,n)=>{const id=lineCaseId(l),c=byId.get(id),go=c&&openCase(id);return <li key={n}>{go?<button type="button" className="text-link" title="فتح القضية" onClick={go}>{l.text}</button>:<b>{l.text||'—'}</b>}
      <span>{c?parties(c):''}</span><span className="soft">{l.court}</span><strong>{l.result||'بلا قرار مكتوب'}</strong><span className="soft">{[l.next,l.nextDate&&'القادمة '+formatDate(l.nextDate)].filter(Boolean).join(' · ')}</span>{stand(l,'hearings')}</li>})}</ul>
     :<ul className="one-lines">{payload[key].map((l,n)=><li key={n}>{key==='admin'&&l.caseRef?<><b>{l.caseRef}</b> {[fieldText(l,'text'),fieldText(l,'result')].filter(Boolean).join(' — ')}</>:lineText(l,key)}{stand(l,key)}</li>)}</ul>}</section>:null)}
   {payload.notes&&<section><h3>{NOTES.title}</h3><p className="report-notes-text">{payload.notes}</p></section>}
   {!reportCount(payload)&&<p className="day-empty">التقرير فارغ.</p>}</div></>;
}

function SittingSheet({h,openCase}:{h:HeldSitting;openCase:(id:string)=>(()=>void)|undefined}){
 const go=openCase(h.caseId),facts:[string,string][]=[['القضية',[h.code,[h.client,h.opponent].filter(Boolean).join(' ضد ')].filter(Boolean).join(' · ')],['المحكمة / الدائرة',h.court],['القرار',h.text||'بلا قرار مكتوب'],['بعدها',heldNext(h)]];
 return <><header className="one-head"><h2>{titled(h.name)}</h2><span>{heldWhat(h)} · سُجّلت مباشرة في القضية</span>{go&&<div className="actions"><button type="button" className="btn" onClick={go}><ArrowUpLeft size={15}/> فتح القضية</button></div>}</header>
  <dl className="one-body one-facts">{facts.filter(f=>f[1]).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>;
}
