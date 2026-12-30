import {glide} from '@/lib/glide';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {titled} from '@/lib/staff-accounts';
import {ChevronRight,ChevronLeft,Check,Save,Send,Printer,Copy,Plus,X,ArrowUpLeft,LoaderCircle,Gavel,ListChecks,CalendarClock,Hourglass,CalendarCheck,Info,UsersRound,Undo2} from 'lucide-react';
import {openWorkspace} from '@/lib/open-record';
import {toast} from 'sonner';
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle} from './ui/alert-dialog';
import {type CaseRecord,type Rules,caseCode,formatDate,todayISO} from '@/lib/domain';
import {type ClientEntity,clientName} from '@/lib/clients';
import {DECISIONS,EXPERT_DECISIONS} from '@/lib/sessions';
import {hearingsByCase,lastSitting,shiftDays} from '@/lib/case-desk';
import {courtCard,type CourtCard} from '@/lib/court-day';
import {type Member,type WorkItem,monthGrid,shiftMonth} from '@/lib/office';
import {dailyRequest,officeRequest} from '@/lib/local-auth';
import {printHtml} from '@/lib/print';
import {LINE_EXAMPLES,duplicateLines,reportGaps,splitDone,MISSION_FILTERS,MISSION_KINDS,REPORT_PARTS,STATUS_LABELS,cleanReport,emptyReport,memberLabel,missionsFor,namesPerson,performance,periods,performanceHtml,type PersonStats,daySummary,lineText,ORDINALS,NOTES,type ReportPart,datesAhead,DATES_FILTERS,passesDates,agendaBetween,type DatesFilter,type AgendaDay,passesFilter,readReport,lineCase,ref as caseRef,type LineField,reportCount,reportText,reportsHtml,teamDay,type TeamDayRow,withDone,
 CONFIRM_LABELS,lineStand,type WaitingReport,type DailyPayload,type Mission,type MissionFilter,type Person,type ReportLine,type StoredReport} from '@/lib/daily-report';
import {MorningCard} from './night';
import {DateField} from './shared';
import {postSitting,venueOfSitting} from './post-sitting';
import CourtDay,{type Chosen} from './court-day';
import {CompactDate} from './date-picker';
import {FilterBox,SelectList} from './filter-select';
import {normalizeSearch} from '@/lib/case-browse';
import type {TeamInfo} from '@/lib/team';
import {dropReturned,goingToCases,heldWords,reportsWaiting,setReportDesk,useReportDesk,type HeldSitting} from '@/lib/report-waiting';
import {HeldMine,WaitingSitting} from './held-sittings';
import {PART_SHORT,clock,lineCaseId,teamLines,weekday,type TeamLine} from '@/lib/team-day';
import {OneAtATime,TeamTable,goingOf,settleReport,turnsOf,type Turn} from './team-day';
import {PHONE,useLook,usePhone} from '@/lib/use-look';
import {courtChoices} from '@/lib/court-names';
import {COURTS} from '@/lib/choices';

type Props={records:CaseRecord[];rules?:Rules;clients:ClientEntity[];work:WorkItem[];members:Member[];user:{id:string;username:string};
 /** Missions come from cases and work this account can see; an account holding only the report section has none. */
 missionsOn:boolean;canManageTeam?:boolean;canPost:boolean;canWork:boolean;canReport:boolean;reviewer:boolean;ownCasesOnly:boolean;printedBy:string;
 onOpen:(c:CaseRecord)=>void;onSaved:(c:CaseRecord)=>void;onWorkChanged:()=>void};
const ICONS={hearing:Gavel,task:ListChecks,deadline:Hourglass,followup:CalendarClock};
type TeamList={reports:StoredReport[];expected:{userId:string;username:string;displayName:string}[]};
type Mode='day'|'posting'|'dates'|'calendar'|'perf';
// The quick-add buttons of «ما عملته»: each kind of work in a word or two.
const QUICK_ADD:Record<ReportPart,string>={hearings:'جلسة حضرتها',tasks:'مهمة أنجزتها',admin:'عمل إداري في المحكمة (المطلوب متابعتها)',external:'مراجعة خارجية',other:'عمل آخر',pending:'متابعة مطلوبة'};
/** «أُرسل 5:10 م · بانتظار الاعتماد»: where a report stands, in words and in the colour of its tag. */
const sentText=(r:{submittedAt:string|null;confirm?:StoredReport['confirm']})=>r.submittedAt?'أُرسل '+clock(r.submittedAt)+(r.confirm?' · '+CONFIRM_LABELS[r.confirm]:''):'مسودة';
const sentTone=(r:{submittedAt:string|null;confirm?:StoredReport['confirm']})=>r.confirm==='returned'?'red':!r.submittedAt||r.confirm==='waiting'?'amber':'green';
const TAB_HINTS:Record<Mode,string>={day:'قائمة اليوم والتقرير عنه',posting:'كل جلسات المكتب في اليوم: سجّل ما تم فيها وحدد القادمة',dates:'مواعيد الطعن والمتابعات',calendar:'الشهر كاملاً بجلساته ومهامه',perf:'عمل كل محامٍ في الأسبوع أو الشهر'};
const monthName=(d:string)=>new Intl.DateTimeFormat('ar-KW-u-nu-latn',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d.slice(0,7)+'-01T12:00:00Z'));
const WEEKDAYS=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];

/**
 * «مهام اليوم والتقرير»: one screen for the day. The missions of the day each with its one action (post a sitting,
 * close a task, open the case of a deadline), and beside them the day's report, which takes in what was done and
 * the rest by hand. The owner and admins reading reports pick a colleague, or the whole team to see who has sent.
 */
export default function DayDesk(p:Props){
 // The page is sized to the screen; where the screen draws the parts above it taller than expected (Windows fonts, a
 // notice), the bottom bar was cut off (owner, 18 November 2026). After drawing, any overflow is taken off its height.
 const fit=useRef<HTMLDivElement>(null);
 const phone=usePhone();
 useLayoutEffect(()=>{const el=fit.current;if(!el||phone)return;
  // The overflow is measured where it scrolls: the page's own scrolling area, or the window.
  let box:HTMLElement|null=el.parentElement;while(box&&!/auto|scroll/.test(getComputedStyle(box).overflowY))box=box.parentElement;
  const adjust=()=>{el.style.height='';const extra=Math.max(document.documentElement.scrollHeight-innerHeight,box?box.scrollHeight-box.clientHeight:0);
   if(extra>0)el.style.height=Math.max(380,el.getBoundingClientRect().height-extra)+'px'};
  adjust();let frame=0;const later=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(adjust)};
  addEventListener('resize',later);void document.fonts?.ready.then(later);const t=setTimeout(later,600);
  return()=>{removeEventListener('resize',later);cancelAnimationFrame(frame);clearTimeout(t);el.style.height=''}},[phone]);
 // The new look tells the team's day as one table, and confirms one thing at a time; the look before keeps its own page.
 const fresh=useLook()==='desk';
 const today=todayISO(),[date,setDate]=useState(today),[who,setWho]=useState<string>(p.reviewer?'team':'me'),[filter,setFilter]=useState<MissionFilter>('all');
 // «الهيكل الوظيفي»: an account with people under it does its own day and also reads their reports and performance, and
 // those of everyone under them (the owner and admins read everyone's). The server sends a lead nobody else's report.
 const [scope,setScope]=useState<TeamInfo|null>(null);
 useEffect(()=>{if(p.reviewer)return;let on=true;dailyRequest<TeamInfo>('team').then(t=>{if(!on)return;setScope(t);if(t.leads&&!matchMedia(PHONE).matches)setWho(w=>w==='me'?'team':w)}).catch(()=>{});return()=>{on=false}},[p.reviewer]);
 const lead=!p.reviewer&&!!scope?.leads,reviewer=p.reviewer||lead;
 const teamIds=useMemo(()=>lead?new Set([...(scope?.below||[]),p.user.id]):null,[lead,scope,p.user.id]);
 const me=p.members.find(m=>m.id===p.user.id)||{...p.user,displayName:''},team=who==='team',self=who==='me'||who===p.user.id;
 const person:Person=team?'all':self?me:p.members.find(m=>m.id===who)||me;
 const everyMission=useMemo(()=>p.missionsOn?missionsFor({records:p.records,work:p.work,members:p.members,rules:p.rules,date,today,person,ownCasesOnly:p.ownCasesOnly&&self,viewerId:p.user.id}):[],
  // eslint-disable-next-line react-hooks/exhaustive-deps -- person follows `who`
  [p.missionsOn,p.records,p.work,p.members,p.rules,date,today,who,p.ownCasesOnly,p.user.id]);
 // A lead's team view lists the sittings and tasks of his team only.
 const missions=useMemo(()=>{if(!team||!teamIds)return everyMission;const names=new Set(p.members.filter(m=>teamIds.has(m.id)).map(m=>memberLabel(m)));return everyMission.filter(m=>names.has(m.who)||(fresh&&!m.who))},[everyMission,team,teamIds,p.members,fresh]);
 // The phone's page tells the sittings as cards: each with its row of the office calendar, where its office is written.
 const [sittingsHere,lateHere]=useMemo(()=>{if(!phone||!self)return [[],[]] as CourtCard[][];const booked=hearingsByCase(p.work),cards=missions.filter(m=>m.kind==='hearing').map(m=>courtCard(m,m.c&&booked.get(m.c.id)));
  return [cards.filter(x=>x.m.state!=='late'||x.m.date===date),cards.filter(x=>x.m.state==='late'&&x.m.date!==date)]},[phone,self,missions,p.work,date]);
 // The cases of the day's hearings come first when a hearing is added to the report by hand.
 const dayCases=useMemo(()=>[...new Set(missions.filter(m=>m.kind==='hearing'&&m.c).map(m=>m.c!.id))],[missions]);
 const [lateOpen,setLateOpen]=useState(false),[mode,setMode]=useState<Mode>('day'),[datesFilter,setDatesFilter]=useState<DatesFilter>('all');
 const range={records:p.records,work:p.work,members:p.members,rules:p.rules,today,person,ownCasesOnly:p.ownCasesOnly&&self,viewerId:p.user.id};
 // «ترحيل الجلسات»: every sitting of the chosen day in the office, to post one after another.
 const posting=useMemo(()=>mode==='posting'?missionsFor({...range,person:'all',ownCasesOnly:false,date}).filter(m=>m.kind==='hearing'&&m.date===date):[],
  // eslint-disable-next-line react-hooks/exhaustive-deps -- range follows its parts
  [mode,p.records,p.work,p.members,p.rules,date,today]);
 const dates=useMemo(()=>mode==='dates'?datesAhead(range):[],
  // eslint-disable-next-line react-hooks/exhaustive-deps -- range follows its parts
  [mode,p.records,p.work,p.members,p.rules,today,who,p.ownCasesOnly,p.user.id]);
 const grid=useMemo(()=>monthGrid(date.slice(0,7)),[date]);
 // An account that opens neither cases nor tasks still has its own calendar (owner, 12 November 2026: «for all
 // employees but each employee only sees his schedules»): the work assigned to it, from the server, a month at a time.
 const [mine,setMine]=useState<Map<string,AgendaDay>|null>(null);
 useEffect(()=>{
  if(mode!=='calendar'||p.missionsOn)return;let live=true;
  officeRequest<{kind:string;title:string;dueDate:string;status:string;caseRef:string}[]>('my_schedule',{from:grid[0],to:grid[grid.length-1]}).then(list=>{
   if(!live)return;const m=new Map<string,AgendaDay>();
   for(const w of list){let v=m.get(w.dueDate);if(!v)m.set(w.dueDate,v={hearings:0,tasks:0,done:0,items:[]});const done=w.status==='done',kind=w.kind==='hearing'?'hearing':'task';
    if(kind==='hearing')v.hearings++;else v.tasks++;if(done)v.done++;v.items.push({kind,title:w.title+(w.caseRef?' · '+w.caseRef:''),done})}
   setMine(m)}).catch(()=>{if(live)setMine(new Map())});
  return()=>{live=false};
 },[mode,p.missionsOn,grid]);
 const shared=useMemo(()=>mode==='calendar'&&p.missionsOn?agendaBetween(range,grid[0],grid[grid.length-1]):new Map<string,AgendaDay>(),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- range follows its parts
  [mode,grid,p.records,p.work,p.members,who,p.ownCasesOnly,p.user.id,p.missionsOn]);
 const agenda=p.missionsOn?shared:(mine||new Map<string,AgendaDay>());
 // An account that sees every case but is named on none of them gets no sittings: say so, rather than an empty day.
 const unnamed=useMemo(()=>p.missionsOn&&self&&!p.ownCasesOnly&&!p.records.some(c=>namesPerson(String(c.lawyer||''),me)),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- me follows the members list
  [p.missionsOn,self,p.ownCasesOnly,p.records,p.members]);
 const unnamedWords=`الجلسات تُنسب إلى المحامي المسجل على القضية، ولا توجد قضية باسم «${memberLabel(me)}». ليظهر ما يخصك هنا، يضبط المسؤول «الاسم المعروض» لحسابك كما هو مكتوب في القضايا، أو يكلّفك بحضور الجلسة من «المهام والجلسات».`;
 const shown=missions.filter(m=>passesFilter(m,filter));
 const approver=scope?.approver?.name?titled(scope.approver.name):'',report=useOwnReport(p.canReport&&self,date,today,missions,approver);
 const [list,setList]=useState<(TeamList&{waiting?:WaitingReport[];sittings?:HeldSitting[]})|null>(null),[reading,setReading]=useState(''),[turn,setTurn]=useState<{start:string;only?:Turn}|null>(null),[entered,setEntered]=useState<{of:CaseRecord[];keys:ReadonlySet<string>}>({of:[],keys:new Set()});
 // The reports waiting for this person, whatever their day: kept while another day loads, so the list does not blink.
 const [waiting,setWaiting]=useState<WaitingReport[]>([]),[sittings,setSittings]=useState<HeldSitting[]>([]);
 // Read again without emptying the page: when a report changed while it was read, and when the count heard each minute
 // (lib/report-waiting.ts) says one came or was settled elsewhere.
 const [again,setAgain]=useState(0),listed=useRef(''),desk=useReportDesk(),behind=reviewer&&!self&&!!list&&(desk.waiting!==waiting.length||desk.sittings!==sittings.length);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the loader resets its state before fetching
 useEffect(()=>{if(!reviewer||self){listed.current='';setList(null);return}let on=true;if(listed.current!==date)setList(null);listed.current=date;dailyRequest<typeof list>('list',{from:date,to:date}).then(d=>{if(!on)return;setList(d);const w=d?.waiting||[],s=d?.sittings||[];setWaiting(w);setSittings(s);setReportDesk({waiting:w.length,sittings:s.length})}).catch(e=>{if(on)toast.error((e as Error).message)});return()=>{on=false}},[reviewer,self,date,again,behind]);
 const go=(d:string)=>{void report.flush();setDate(d);setReading('');setTurn(null)};
 const readWaiting=(w:WaitingReport)=>{if(w.date!==date)go(w.date);setReading(w.userId)};
 // Confirmed or returned: the copy here follows, the waiting list loses it, and the team is shown again.
 const settled=(r:StoredReport&{unwritten?:number})=>{setList(l=>l&&{...l,reports:l.reports.map(x=>x.userId===r.userId&&x.date===r.date?r:x)});
  const w=waiting.filter(x=>!(x.userId===r.userId&&x.date===r.date));setWaiting(w);setReportDesk({waiting:w.length});if(r.heldCases?.length)setAgain(n=>n+1);if(team&&!r.unwritten)setReading('')};
 const openCase=(id:string)=>{const c=p.records.find(x=>x.id===id);return c&&(()=>p.onOpen(c))};
 const pick=(v:string)=>{void report.flush();setWho(v);setReading('');setTurn(null)};
 const added=(part:'hearings'|'tasks',line:ReportLine)=>{if(self&&p.canReport)report.add(part,line)};
 const toReport=(m:Mission)=>{if(m.date!==date)go(m.date);else added('hearings',{text:m.title,court:m.place,result:'',caseId:m.work!.caseId});toast.info('اكتب قرار الجلسة '+m.title+' في تقرير يومها.')};
 const people=p.members.filter(m=>m.enabled&&m.id!==p.user.id&&(!teamIds||teamIds.has(m.id))).sort((a,b)=>memberLabel(a).localeCompare(memberLabel(b),'ar'));
 const colleague=!self&&!team?list?.reports.find(r=>r.userId===who&&r.date===date):undefined;
 // The report open in front of whoever confirms it: the buttons stand where the writer's own «إرسال» does.
 const toConfirm=[team?list?.reports.find(r=>r.userId===reading&&r.date===date):colleague].find(r=>r&&r.confirm==='waiting'&&r.userId!==p.user.id);
 // The day's list as a numbered section of the page's single column (see «DayPath»).
 const missionsTitle=team?'جلسات ومهام المكتب':self?'جلساتي ومهامي':`جلسات ${memberLabel(person==='all'?undefined:person)} ومهامه`;
 const missionsCol=p.missionsOn&&<section className="day-sec day-missions" aria-label="المهام">
  <div className="day-sec-head"><h2><span className="day-sec-n" aria-hidden>{team?'٢':'١'}</span>{missionsTitle}</h2>{missions.length>0&&<div className="work-chips day-chips" role="group" aria-label="تصفية المهام">{MISSION_FILTERS.map(([k,l])=>{const n=missions.filter(m=>passesFilter(m,k)).length;return <button key={k} className={'work-chip'+(filter===k?' on':'')+(k==='late'?' late':'')} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{l}<b>{n}</b></button>})}</div>}
   {p.canWork&&<AddTask date={date} members={p.members} assignee={team||self?p.user.id:who} reviewer={p.reviewer} onSaved={p.onWorkChanged}/>}</div>
  <div className="day-list">{self&&<MyBookings date={date}/>}{shown.length?<>{(()=>{
   // A backlog of overdue items folds into one line so the day's own work stays in view; «متأخرة» lists them all.
   const lateRows=shown.filter(m=>m.state==='late'),fold=filter!=='late'&&lateRows.length>3,row=(m:Mission)=><MissionRow key={m.key} m={m} p={p} showWho={team} onDone={added} onReport={self&&p.canReport?toReport:undefined}/>;
   if(!fold)return shown.map(row);
   return <><button type="button" className="late-fold" aria-expanded={lateOpen} onClick={()=>setLateOpen(!lateOpen)}><ChevronLeft size={15} className={lateOpen?'open':''}/> <b>{lateRows.length}</b> متأخرة من الأيام السابقة <span className="muted">{lateOpen?'إخفاء':'عرض'}</span></button>
    {lateOpen&&lateRows.map(row)}{shown.filter(m=>m.state!=='late').map(row)}</>})()}</>
   :<p className="day-empty">{missions.length?'لا مهام بهذا التصنيف.':date===today?'لا جلسات ولا مهام لهذا اليوم.':'لا جلسات ولا مهام في هذا اليوم.'}</p>}
   {unnamed&&<p className="day-hint" role="note">{unnamedWords}</p>}</div>
 </section>;
 const rows=(list:Mission[],empty:string)=>list.length?list.map(m=><MissionRow key={m.key} m={m} p={p} showWho={team||mode==='posting'} onDone={added} onReport={self&&p.canReport?toReport:undefined}/>):<p className="day-empty">{empty}</p>;
 const postingCol=<section className="panel day-missions" aria-label="ترحيل الجلسات"><div className="day-col-head"><h2>ترحيل الجلسات</h2>
   <span className="tag">{posting.length} جلسة</span>{posting.some(m=>m.state==='done')&&<span className="tag green">{posting.filter(m=>m.state==='done').length} مرحّلة</span>}{posting.some(m=>m.state!=='done')&&<span className="tag amber">{posting.filter(m=>m.state!=='done').length} بانتظار الترحيل</span>}</div>
  <div className="day-list">{rows(posting,'لا جلسات في هذا اليوم.')}</div></section>;
 const datesCol=<section className="panel day-missions" aria-label="المواعيد"><div className="day-col-head"><h2>المواعيد</h2>
   {dates.length>0&&<div className="work-chips day-chips" role="group" aria-label="تصفية المواعيد">{DATES_FILTERS.map(([k,l])=><button key={k} className={'work-chip'+(datesFilter===k?' on':'')+(k==='late'?' late':'')} aria-pressed={datesFilter===k} onClick={()=>setDatesFilter(k)}>{l}<b>{dates.filter(m=>passesDates(m,k,today)).length}</b></button>)}</div>}</div>
  <div className="day-list">{rows(dates.filter(m=>passesDates(m,datesFilter,today)),dates.length?'لا مواعيد بهذا التصنيف.':'لا مواعيد طعن ولا متابعات من أسبوع مضى إلى ثلاثين يوماً قادمة.')}</div></section>;
 const calendarCol=<section className="panel day-missions" aria-label="التقويم"><div className="day-col-head"><h2>{p.missionsOn?'التقويم':'تقويمي'}</h2><span className="tag">{monthName(date)}</span>
   <div className="actions"><button className="icon-btn" aria-label="الشهر السابق" onClick={()=>setDate(shiftMonth(date.slice(0,7),-1)+'-01')}><ChevronRight size={16}/></button><button className="icon-btn" aria-label="الشهر التالي" onClick={()=>setDate(shiftMonth(date.slice(0,7),1)+'-01')}><ChevronLeft size={16}/></button></div></div>
  <div className="day-cal" role="grid" aria-label={'تقويم '+monthName(date)}>{WEEKDAYS.map(d=><div key={d} className="day-cal-head" role="columnheader">{d}</div>)}
   {grid.map(d=>{const a=agenda.get(d);return <button key={d} type="button" role="gridcell" className={'day-cal-cell'+(d.slice(0,7)!==date.slice(0,7)?' out':'')+(d===today?' today':'')+(d===date?' picked':'')} onClick={()=>glide(()=>{setMode('day');go(d)})} aria-label={formatDate(d)+(a?` · ${a.hearings} جلسة · ${a.tasks} مهمة`:'')}>
    <span className="mono">{Number(d.slice(8))}</span>{a&&<span className="day-cal-counts">{a.hearings>0&&<b className="k-hearing">{a.hearings}<span> جلسة</span></b>}{a.tasks>0&&<b className="k-task">{a.tasks}<span> مهمة</span></b>}</span>}
    {a&&a.items.slice(0,2).map((x,i)=><small key={i} className={x.done?'done':''}>{x.title}</small>)}{a&&a.items.length>2&&<small className="more">+{a.items.length-2}</small>}</button>})}</div></section>;
 const board=useMemo(()=>team&&!fresh&&list?teamDay({expected:list.expected,reports:list.reports,date,today,records:p.records,work:p.work,members:p.members,rules:p.rules}):null,
  [team,fresh,list,date,today,p.records,p.work,p.members,p.rules]);
 const lines=useMemo(()=>team&&fresh&&list?teamLines({expected:list.expected,reports:list.reports,missions,only:filter,held:sittings,waiting,date,entered:entered.of===p.records?entered.keys:undefined}):null,[team,fresh,list,missions,filter,sittings,waiting,date,entered,p.records]);
 // Confirmed a moment ago: in their cases already, until the cases here are read again.
 const enter=(ids:string[],day:string)=>setEntered(e=>({of:p.records,keys:new Set([...(e.of===p.records?e.keys:[]),...ids.map(id=>id+'|'+day)])}));
 const settledSitting=(h:HeldSitting,ok?:boolean)=>{if(ok===undefined)return setAgain(n=>n+1);const s=sittings.filter(x=>x.id!==h.id);setSittings(s);setReportDesk({sittings:s.length});if(ok)enter([h.caseId],h.date)};
 const turns=useMemo(()=>turnsOf(waiting,sittings),[waiting,sittings]);
 // What of a person's waits here first; else his report as it stands.
 const read=(l:TeamLine)=>{const t=turns.find(x=>x.report?.userId===l.id&&x.report.date===date)||turns.find(x=>x.sitting?.userId===l.id);
  if(t&&l.mine)setTurn({start:t.key});else if(l.report)setTurn({start:'',only:{key:'r:'+l.id+':'+date,name:l.name,report:{userId:l.id,date}}})};
 const printSent=()=>{const sent=(list?.reports||[]).filter(r=>r.date===date&&r.submittedAt);if(!printHtml(reportsHtml(sent.map(r=>({name:r.displayName?titled(r.displayName):r.username,date:formatDate(date),payload:cleanReport(readReport(r.payload)),sent:sentText(r)})),p.printedBy,formatDate(today))))toast.error('تعذر فتح الطباعة.')};
 const name=memberLabel(person==='all'?undefined:person);
 // The day is one column read from the top: numbered sections, and for one's own report a bar fixed at the bottom
 // with what the report holds and the buttons to save and send it.
 const sections=team?<>{reviewer&&<TeamBoard waiting={waiting} sittings={sittings} onSettled={()=>setAgain(n=>n+1)} openCase={openCase} onWaiting={readWaiting} rows={board} date={date} today={today} reading={reading} onRead={setReading} onDay={id=>pick(id===p.user.id?'me':id)} printedBy={p.printedBy} canManage={p.canManageTeam}/>}{missionsCol}</>
  :self?<>{missionsCol}{p.canReport?<ReportEditor r={report} date={date} today={today} n={p.missionsOn?'٢':'١'} others={p.missionsOn} records={p.records} first={dayCases}/>
   // Without the report section the page says so, and how to turn it on, rather than leaving the report out silently.
   :<section className="day-sec" aria-label="التقرير اليومي غير مفعّل"><div className="day-sec-head"><h2><span className="day-sec-n" aria-hidden>٢</span>ما عملته اليوم</h2></div>
    <div className="day-empty day-empty-action"><p>التقرير اليومي غير مفعّل لهذا الحساب، لذلك لا يظهر هنا ما يُكتب ويُرسل. يفعّله المسؤول من «فريق المكتب» ← «تعديل الصلاحيات» على الحساب ← الضغط على «مهام اليوم والتقرير» في المعاينة حتى يصبح «ظاهر»، ثم الحفظ. ولترحيل الجلسات وإتمام المهام يُفعَّل معه «السماح بالتعديل».</p></div></section>}</>
  :<>{missionsCol}<section className="day-sec" aria-label="تقرير الزميل"><div className="day-sec-head"><h2><span className="day-sec-n" aria-hidden>{p.missionsOn?'٢':'١'}</span>تقرير {name}</h2>{colleague&&<span className={'tag '+sentTone(colleague)}>{sentText(colleague)}</span>}</div>
   {!list?<p role="status" className="day-empty"><LoaderCircle className="spin" size={14}/> جارٍ التحميل…</p>:colleague?<ReportReader r={colleague} printedBy={p.printedBy}/>:<p className="day-empty">لم يكتب تقريراً لهذا اليوم.</p>}</section></>;
 const tableDay=<section className="panel day-path table-day" aria-label="يوم الفريق">{turn?<OneAtATime turns={turns} only={turn.only} start={turn.start} records={p.records} printedBy={p.printedBy} openCase={openCase} onClose={()=>setTurn(null)} onStale={()=>setAgain(n=>n+1)}
   onSettled={(t,ok,r)=>{if(!r)settledSitting(t.sitting!,ok);else{settled(r);if(ok)enter(readReport(r.payload).hearings.filter(l=>l.logged).map(lineCaseId),r.date)}}}/>
  :<TeamTable lines={lines} date={date} today={today} waiting={turns.length?reportsWaiting(waiting.length,sittings.length):''} members={p.members} work={p.work} canAssign={p.canWork&&p.missionsOn} openCase={openCase}
   row={(m,shut)=><MissionRow key={m.key} m={m} p={p} showWho={false} onShut={shut} onDone={added}/>} onDay={id=>pick(id===p.user.id?'me':id)} onRead={read} onConfirm={()=>setTurn({start:turns[0].key})} onSettled={settledSitting} onAssigned={p.onWorkChanged} onPrint={printSent} empty={<NoReporters canManage={p.canManageTeam}/>}
   filterTasks={missions.length>0&&<SelectList className="team-show" aria-label="تصفية المهام" value={filter} onChange={e=>setFilter(e.target.value as MissionFilter)}>{MISSION_FILTERS.map(([k,l])=><option key={k} value={k}>{k==='all'?'الجلسات والمهام':l} ({missions.filter(m=>passesFilter(m,k)).length})</option>)}</SelectList>}
   addTask={p.canWork&&<AddTask date={date} members={teamIds?p.members.filter(m=>teamIds.has(m.id)):p.members} assignee={p.user.id} reviewer onSaved={p.onWorkChanged}/>}/>}</section>;
 const dayPath=team&&fresh?tableDay:<section className={'panel day-path'+(team?' team-day':'')} aria-label={team?'يوم الفريق':self?(p.canReport?'تقريري اليومي':'يومي'):'يوم '+name}>
  <div className="day-path-body">{self&&<HeldMine rows={desk.held} named/>}{sections}</div>
  {self&&p.canReport&&<ReportBar r={report} date={date} today={today} name={memberLabel(me)} printedBy={p.printedBy} to={approver||(scope?.lead?.name?titled(scope.lead.name):'')}/>}
  {!self&&toConfirm&&<ConfirmBar key={toConfirm.userId+toConfirm.date} r={toConfirm} onDone={settled} onChanged={()=>setAgain(n=>n+1)}/>}</section>;
 const mainCol=mode==='perf'?<Performance p={p} onPick={id=>{setWho(id===p.user.id?'me':id);setMode('day')}}/>:mode==='posting'?postingCol:mode==='dates'?datesCol:mode==='calendar'?calendarCol:dayPath;
 // Under the head of every view, one line that says what the view is for and what to press.
 const PURPOSE:Record<Mode,string>={
  day:team?'لكل محامٍ سطر يحكي يومه باختصار: تقريره وما فيه، وجلساته ومهامه، وما تأخر عليه، والتالي عليه.'+(p.missionsOn?' وبجانب الفريق جلسات ومهام المكتب.':'')+' اضغط السطر لقراءة التقرير، والسهم لفتح يومه.'
   :self?(p.missionsOn&&p.canReport?'أنجز جلساتك ومهامك من القائمة، وأضف ما عملته خارجها، ثم أرسل التقرير من الشريط في الأسفل.':p.canReport?'أضف ما عملته اليوم بالأزرار، ثم أرسل التقرير من الشريط في الأسفل.':'جلساتك ومهامك في هذا اليوم. التقرير اليومي غير مفعّل لهذا الحساب (التفاصيل في القسم الثاني).')
   :`يوم ${name}: جلساته ومهامه، وتقريره.`,
  posting:`كل جلسات المكتب في هذا اليوم (${posting.length}). اضغط «ترحيل» في كل جلسة لتسجيل ما تم فيها وتحديد الجلسة التالية.`,
  dates:'مواعيد الطعن والمتابعات من أسبوع مضى إلى ثلاثين يوماً قادمة. اختر تصنيفاً، ثم «فتح القضية» للعمل عليها.',
  calendar:'الشهر كاملاً: عدد الجلسات والمهام في كل يوم. اضغط أي يوم لفتح قائمته.',
  perf:'لكل محامٍ في الفترة: التقارير المرسلة، والجلسات التي حضرها ورحّلها، والأعمال، وما تأخر. اضغط صفاً لفتح يومه.',
 };
 const purpose=<p className="day-purpose"><Info size={15} aria-hidden/><span>{PURPOSE[mode]}</span>
  {mode==='day'&&!self&&!team&&reviewer&&<button type="button" className="btn day-purpose-act" onClick={()=>pick('team')}><ChevronRight size={15}/> رجوع إلى الفريق</button>}</p>;
 // The team's table says its own hint in its head: one line above it, the day's name beside the day.
 const slim=mode==='day'&&team&&fresh,sub=mode==='perf'?'أداء الفريق':mode==='calendar'?monthName(date):mode==='dates'?'المواعيد القادمة والفائتة':`${weekday(date)} ${formatDate(date)} · ${mode==='posting'?'ترحيل جلسات المكتب':team?'الفريق':self?(p.missionsOn?'قائمتك وتقريرك':'تقريرك'):name}`;
 const modes=((p.missionsOn?[['day','اليوم'],...(p.canPost?[['posting','ترحيل الجلسات']]:[]),['dates','المواعيد'],['calendar','التقويم'],...(reviewer?[['perf','الأداء']]:[])]:[['day','اليوم'],['calendar','تقويمي']])) as [Mode,string][];
 // On a phone one's own day is the court's page: the sittings first, everything else of the day under them.
 if(phone&&mode==='day'&&self&&p.missionsOn){
  const others=missions.filter(m=>m.kind!=='hearing'),left=turns.length?reportsWaiting(waiting.length,sittings.length):'';
  const written=(x:CourtCard)=>x.m.c||x.m.date!==date?undefined:report.payload.hearings.find(l=>lineCase(l)===x.m.work?.caseId&&!!(l.result||'').trim());
  const save=async(x:CourtCard,r:Chosen)=>{const m=x.m,said=[r.decision==='أخرى'&&r.details?'':r.decision,r.details].filter(Boolean).join(' — ');
   if(!m.c){report.add('hearings',{text:m.title,court:m.place,caseId:m.work!.caseId,result:said,nextDate:r.next},true);toast.success('كُتبت في تقريرك');return}
   const d=await postSitting({c:m.c,date:m.date,booked:m.booked?m.work:undefined,...r,by:p.printedBy},p.clients);
   p.onSaved(d.saved);added('hearings',{key:m.key,text:m.title,court:m.place,result:[r.decision,r.details].filter(Boolean).join(' — '),next:r.next?'الجلسة التالية '+formatDate(r.next):''});
   if(d.held)toast.info(heldWords(d.held),{duration:9000});else{toast.success('سُجّلت جلسة '+x.code);p.onWorkChanged()}};
  return <div className="day-desk cd-page" ref={fit}>
   <CourtDay date={date} today={today} cards={sittingsHere} late={lateHere} onDay={go} onOpen={p.onOpen} onSave={save} onItsDay={x=>go(x.m.date)}
    goesTo={x=>x.m.c?p.canPost?'case':'':x.m.work&&p.canReport?'report':''}
    standing={x=>desk.held.some(h=>h.state==='waiting'&&h.caseId===x.m.c?.id&&h.date===x.m.date)?{state:'waiting',text:'أُرسلت، بانتظار الاعتماد'}:written(x)?{state:'reported',text:'في تقريرك: '+written(x)!.result}:undefined}
    notes={<HeldMine rows={desk.held} named/>}>
    <nav className="cd-views" aria-label="صفحات أخرى">{reviewer&&<button type="button" className={left?'hot':''} onClick={()=>pick('team')}><UsersRound size={16}/>{lead?'فريقي':'الفريق'}{left&&<small>{left}</small>}</button>}{modes.filter(([k])=>k!=='day').map(([k,l])=><button type="button" key={k} title={TAB_HINTS[k]} onClick={()=>glide(()=>{void report.flush();setMode(k)})}>{l}</button>)}</nav>
    <section className="panel day-path" aria-label={p.canReport?'مهامي وتقريري':'مهامي'}><div className="day-path-body">
     <section className="day-sec day-missions" aria-label="المهام والمواعيد"><div className="day-sec-head"><h2>مهامي ومواعيدي</h2>{p.canWork&&<AddTask date={date} members={p.members} assignee={p.user.id} reviewer={p.reviewer} onSaved={p.onWorkChanged}/>}</div>
      <div className="day-list"><MyBookings date={date}/>{rows(others,'لا مهام ولا مواعيد في هذا اليوم.')}</div>
      {unnamed&&<p className="day-hint" role="note">{unnamedWords}</p>}</section>
     {date===today&&<MorningCard wordsOnly onOpen={()=>{}}/>}
     {p.canReport&&<ReportEditor r={report} date={date} today={today} n="" others records={p.records} first={dayCases}/>}</div>
     {p.canReport&&<ReportBar r={report} date={date} today={today} name={memberLabel(me)} printedBy={p.printedBy} to={approver||(scope?.lead?.name?titled(scope.lead.name):'')}/>}</section>
   </CourtDay></div>;
 }
 return <div className="day-desk" ref={fit}>
  <div className={'page-head day-head'+(slim?' slim':'')}><h1>مهام اليوم والتقرير</h1>{!slim&&<p className="subtitle" title={sub}>{sub}</p>}
   <div className="day-modes" role="tablist" aria-label="العرض">{modes.map(([k,l])=><button key={k} role="tab" aria-selected={mode===k} title={TAB_HINTS[k]} className={'work-chip'+(mode===k?' on':'')} onClick={()=>{void report.flush();setMode(k)}}>{l}</button>)}</div>
   <div className={'day-controls'+(reviewer?'':' solo')}>{slim&&<span className="day-name">{weekday(date)}</span>}
    {(mode==='day'||mode==='posting')&&<div className="day-nav" role="group" aria-label="اليوم">{date!==today&&<button className="btn day-back" aria-label="العودة لليوم" title="العودة لليوم" onClick={()=>go(today)}><CalendarCheck size={15}/><span>العودة لليوم</span></button>}<button className="icon-btn" aria-label="اليوم السابق" onClick={()=>go(shiftDays(date,-1))}><ChevronRight size={16}/></button>
     <DateField label="اختر يوماً" value={date} onChange={v=>v&&go(v)}/><button className="icon-btn" aria-label="اليوم التالي" onClick={()=>go(shiftDays(date,1))}><ChevronLeft size={16}/></button></div>}
    {reviewer&&mode!=='posting'&&mode!=='perf'&&(p.missionsOn||mode!=='calendar')&&<SelectList className="day-who" aria-label="تقرير من" value={self?'me':who} onChange={e=>pick(e.target.value)}><option value="me">أنا</option><option value="team">{lead?'فريقي':'الفريق (كل التقارير)'}</option>{people.map(m=><option key={m.id} value={m.id}>{memberLabel(m)}</option>)}</SelectList>}
   </div></div>
  {!slim&&purpose}
  {mode==='day'&&self&&date===today&&p.missionsOn&&<MorningCard wordsOnly onOpen={()=>{}}/>}
  <div className="day-grid solo">{mainCol}</div>
 </div>;
}

/** One mission and its single action. */
function MissionRow({m,p,showWho,onShut,onDone,onReport}:{m:Mission;/** Writes the result of a sitting in its day's report. */onReport?:(m:Mission)=>void;p:Props;showWho:boolean;/** Given where it was opened by pressing it: its form is open at once, and closing the form closes it. */onShut?:()=>void;onDone:(part:'hearings'|'tasks',l:ReportLine)=>void}){
 const [open,setOpen]=useState(!!onShut&&m.state!=='done'&&(m.kind==='hearing'?p.canPost:m.kind==='task'&&p.canWork)),Icon=ICONS[m.kind],held=useReportDesk().held,waits=m.kind==='hearing'&&m.state!=='done'&&held.some(h=>h.state==='waiting'&&h.caseId===m.c?.id&&h.date===m.date);
 const shut=()=>{setOpen(false);onShut?.()},go=m.c&&<button className="btn" onClick={()=>p.onOpen(m.c!)}><ArrowUpLeft size={15}/> فتح القضية</button>;
 const action=onShut&&(open||m.state==='done')?go:m.state==='done'?null:waits?<span className="tag amber">بانتظار الاعتماد</span>:m.kind==='hearing'&&p.canPost?<button className="btn primary" aria-expanded={open} onClick={()=>setOpen(!open)}>ترحيل</button>
  // Their name is on it and the case is not theirs to open: its result goes in the day's report, which writes it into the case.
  :m.kind==='hearing'&&!m.c&&m.work&&onReport?<button className="btn primary" onClick={()=>onReport(m)}>إلى التقرير</button>
  :m.kind==='task'&&p.canWork?<button className="btn primary" aria-expanded={open} onClick={()=>setOpen(!open)}><Check size={15}/> تم</button>
  :go;
 return <article className={'mission '+m.state}>
  <div className="mission-line"><span className={'mission-kind k-'+m.kind} title={MISSION_KINDS[m.kind]}><Icon size={14}/>{MISSION_KINDS[m.kind]}</span>
   <span className="mission-time mono">{m.state==='late'||m.kind==='deadline'?formatDate(m.date):m.time||''}</span>
   <button type="button" className="mission-main" disabled={!m.c} onClick={()=>m.c&&p.onOpen(m.c)}><b>{m.title}</b><small>{m.follows?'متابعة القرار · ':''}{m.sub}</small></button>
   <span className="mission-place">{m.place}{showWho&&m.who&&<small className={m.place?'after':undefined}>{m.who}</small>}</span>
   {m.state==='done'?<span className="mission-result" title={m.result}><Check size={14}/> {m.result||'تم'}</span>:action}{onShut&&m.state==='done'&&action}</div>
  {open&&m.kind==='hearing'&&m.c&&<PostForm c={m.c} date={m.date} booked={m.booked?m.work:undefined} p={p} onClose={shut} onPosted={(decision,next)=>onDone('hearings',{key:m.key,text:m.title,court:m.place,result:decision,next})}/>}
  {open&&m.kind==='task'&&m.work&&<DoneForm w={m.work} onClose={shut} onSaved={note=>{onDone('tasks',{key:m.key,text:m.title,result:note});p.onWorkChanged()}}/>}
 </article>;
}

function PostForm({c,date,booked,p,onClose,onPosted}:{c:CaseRecord;date:string;/** The sitting is in the office calendar alone: where it was held comes from there. */booked?:WorkItem;p:Props;onClose:()=>void;onPosted:(decision:string,next:string)=>void}){
 const last=lastSitting(c),venue=venueOfSitting(c,booked),options=venue==='إدارة الخبراء'?EXPERT_DECISIONS:DECISIONS;
 const [decision,setDecision]=useState(''),[next,setNext]=useState(''),[time,setTime]=useState(String(last?.nextTime||'')),[details,setDetails]=useState(''),[busy,setBusy]=useState(false);
 const needsNext=!!decision&&options.find(d=>d.label===decision)?.next!=='none',ref=caseCode(c)||c.autoNumber||'';
 async function post(){
  if(!decision){toast.error('اختر قرار الجلسة.');return}
  if(needsNext&&!next){toast.error('أدخل موعد الجلسة التالية.');return}
  if(needsNext&&next<=date){toast.error('موعد الجلسة التالية يجب أن يكون بعد تاريخ الجلسة.');return}
  setBusy(true);
  try{const d=await postSitting({c,date,booked,decision,details,next:needsNext?next:'',time,by:p.printedBy},p.clients);
   p.onSaved(d.saved);onPosted([decision,details.trim()].filter(Boolean).join(' — '),needsNext?'الجلسة التالية '+formatDate(next):'');if(d.held)toast.info(heldWords(d.held),{duration:9000});else{toast.success('رُحّلت جلسة '+ref);p.onWorkChanged()}onClose()}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 return <div className="mission-form"><SelectList aria-label={'قرار جلسة '+ref} value={decision} onChange={e=>setDecision(e.target.value)}><option value="">قرار الجلسة</option>{options.map(d=><option key={d.label}>{d.label}</option>)}</SelectList>
  {needsNext&&<><DateField label={'الجلسة التالية '+ref} value={next} onChange={setNext}/><input type="time" aria-label="ساعة الجلسة التالية" value={time} onChange={e=>setTime(e.target.value)}/></>}
  <input aria-label="تفاصيل القرار" value={details} onChange={e=>setDetails(e.target.value)} placeholder="تفاصيل (اختياري)"/>
  <button className="btn primary" disabled={busy||!decision} onClick={()=>void post()}>{busy?<LoaderCircle className="spin" size={15}/>:<Save size={15}/>} حفظ في القضية</button><button className="icon-btn" aria-label="إلغاء" onClick={onClose}><X size={15}/></button></div>;
}

function DoneForm({w,onClose,onSaved}:{w:WorkItem;onClose:()=>void;onSaved:(note:string)=>void}){
 const [note,setNote]=useState(''),[busy,setBusy]=useState(false);
 async function save(){if(!note.trim()){toast.error('اكتب نتيجة المهمة.');return}setBusy(true);
  try{await officeRequest('save_work',{item:{...w,status:'done',completionNote:note.trim()}});toast.success('أُغلقت المهمة');onSaved(note.trim());onClose()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 return <form className="mission-form" onSubmit={e=>{e.preventDefault();void save()}}><input autoFocus aria-label={'نتيجة '+w.title} value={note} onChange={e=>setNote(e.target.value)} placeholder="النتيجة (مطلوبة)"/>
  <button className="btn primary" disabled={busy||!note.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} إتمام</button><button type="button" className="icon-btn" aria-label="إلغاء" onClick={onClose}><X size={15}/></button></form>;
}

function AddTask({date,members,assignee,reviewer,onSaved}:{date:string;members:Member[];assignee:string;reviewer:boolean;onSaved:()=>void}){
 const [open,setOpen]=useState(false),[title,setTitle]=useState(''),[to,setTo]=useState(assignee),[busy,setBusy]=useState(false);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the assignee passed in
 useEffect(()=>setTo(assignee),[assignee]);
 async function save(){if(!title.trim())return;setBusy(true);
  try{await officeRequest('save_work',{item:{id:crypto.randomUUID(),revision:0,caseId:'',title:title.trim(),kind:'task',dueDate:date,dueTime:'',assigneeId:to,priority:'normal',status:'open',location:'',notes:'',completionNote:''}});
   toast.success('أُضيفت المهمة');setTitle('');setOpen(false);onSaved()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 if(!open)return <button className="btn day-add" aria-label="إضافة مهمة" title="إضافة مهمة" onClick={()=>setOpen(true)}><Plus size={15}/><span> مهمة جديدة</span></button>;
 return <form className="mission-form day-add-form" onSubmit={e=>{e.preventDefault();void save()}} onKeyDown={e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();setOpen(false)}}}><input autoFocus aria-label="عنوان المهمة" value={title} onChange={e=>setTitle(e.target.value)} placeholder="عنوان المهمة"/>
  {reviewer&&<SelectList aria-label="المسؤول عن المهمة" value={to} onChange={e=>setTo(e.target.value)}>{members.filter(m=>m.enabled).map(m=><option key={m.id} value={m.id}>{memberLabel(m)}</option>)}</SelectList>}
  <button className="btn primary" disabled={busy||!title.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<Plus size={15}/>} إضافة</button><button type="button" className="icon-btn" aria-label="إلغاء" onClick={()=>setOpen(false)}><X size={15}/></button></form>;
}

type OwnReport=ReturnType<typeof useOwnReport>;
/** Where one's report stands with whoever confirms it. */
type Standing=Pick<StoredReport,'confirm'|'confirmBy'|'confirmAt'|'returnNote'>;
const standing=(r?:StoredReport|null):Standing=>({confirm:r?.confirm,confirmBy:r?.confirmBy,confirmAt:r?.confirmAt,returnNote:r?.returnNote});
/** The signed-in person's report of `date`: loaded, kept with what was done, saved and sent. */
function useOwnReport(on:boolean,date:string,today:string,missions:Mission[],approver:string){
 const [state,setState]=useState<{date:string;payload:DailyPayload;saved:string;revision:number;submittedAt:string|null;loading:boolean;busy:boolean;error:string}&Standing>({date,payload:emptyReport(),saved:'',revision:0,submittedAt:null,loading:on,busy:false,error:''});
 // After «إرسال» found lines with no result, those lines are marked until they are filled.
 const [checked,setChecked]=useState(false);
 const cur=useRef(state);useEffect(()=>{cur.current=state});
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the loader resets its state before fetching
 useEffect(()=>{if(!on)return;let live=true;setState(s=>({...s,date,loading:true,error:''}));
  dailyRequest<{report:StoredReport|null}>('mine',{date}).then(d=>{if(!live)return;const payload=readReport(d.report?.payload);setState({date,payload,saved:JSON.stringify(cleanReport(payload)),revision:d.report?.revision||0,submittedAt:d.report?.submittedAt||null,loading:false,busy:false,error:'',...standing(d.report)})})
   .catch(e=>{if(live)setState(s=>({...s,loading:false,error:(e as Error).message}))});return()=>{live=false}},[on,date]);
 // Returned while it is open here: the word on what to change shows at once, and nothing typed meanwhile is lost.
 const back=useReportDesk().returned.includes(date),stands=state.confirm;
 useEffect(()=>{if(!on||!back||state.loading||stands==='returned'||state.date!==date)return;let live=true;
  dailyRequest<{report:StoredReport|null}>('mine',{date}).then(d=>{if(live)setState(s=>s.date===date?{...s,...standing(d.report)}:s)}).catch(()=>undefined);return()=>{live=false}},[on,back,stands,state.loading,state.date,date]);
 const held=!!state.confirm;
 // What was done that day (sittings posted, tasks closed) comes into the report by itself.
 // eslint-disable-next-line react-hooks/set-state-in-effect -- lines are marked done as the missions change
 useEffect(()=>{if(on&&!state.loading&&state.date===date)setState(s=>{const next=withDone(s.payload,missions,held);return next===s.payload?s:{...s,payload:next}})},[on,missions,held,state.loading,state.date,date]);
 const dirty=JSON.stringify(cleanReport(state.payload))!==state.saved;
 async function save(submit=false,payload=cur.current.payload){
  const s=cur.current;if(!on||s.loading||s.date>today)return;
  setState(x=>({...x,busy:true}));
  try{const r=await dailyRequest<StoredReport>('save',{date:s.date,payload:cleanReport(payload),revision:s.revision,submit});
   // The server writes the lines that name a case into its log and marks them: the saved copy comes back with the marks,
   // taken unless something was typed meanwhile.
   const back=r.payload?readReport(r.payload):null,sent=JSON.stringify(cleanReport(payload));
   const marked=back?REPORT_PARTS.reduce((n,{key})=>n+back[key].filter(l=>l.logged&&l.logged!=='exists').length-cleanReport(payload)[key].filter(l=>l.logged&&l.logged!=='exists').length,0):0;
   setState(x=>x.date!==s.date?x:{...x,busy:false,revision:r.revision,submittedAt:r.submittedAt,...standing(r),...(back&&JSON.stringify(cleanReport(x.payload))===sent?{payload:back,saved:JSON.stringify(cleanReport(back))}:{saved:sent})});
   if(r.confirm!=='returned')dropReturned(s.date);
   if(r.confirm==='waiting'&&(submit||s.confirm!=='waiting'))toast.success((submit?'أُرسل التقرير':'حُفظت التعديلات')+` · بانتظار اعتماد ${approver||'المسؤول'} قبل تسجيله في القضايا`);
   else if(submit)toast.success('أُرسل التقرير'+(marked>0?` · سُجّل ${marked===1?'سطر واحد':marked===2?'سطران':marked+' أسطر'} في سجل القضايا`:''));
   else if(marked>0)toast.success(`سُجّل ${marked===1?'سطر واحد':marked===2?'سطران':marked+' أسطر'} في سجل القضايا`);}
  catch(e){setState(x=>({...x,busy:false}));toast.error((e as Error).message)}
 }
 return {...state,on,dirty,today,checked,setChecked,
  /** Changes made on the report as it is now, never on the copy a box was drawn with. */
  set:(change:(p:DailyPayload)=>DailyPayload)=>setState(s=>({...s,payload:change(s.payload)})),
  save,flush:async()=>{if(cur.current.loading)return;const c=cleanReport(cur.current.payload);if(JSON.stringify(c)!==cur.current.saved&&reportCount(c))await save(false)},
  /** A line from a mission just done, saved at once so it is not lost. */
  add:(part:'hearings'|'tasks',line:ReportLine,/** In place of the one written for the same case before. */over=false)=>{const s=cur.current,same=(l:ReportLine)=>line.key?l.key===line.key:l.caseId===line.caseId,had=s.payload[part].some(same);if(had&&!over)return;const payload={...s.payload,[part]:had?s.payload[part].map(l=>same(l)?{...l,...line}:l):[...s.payload[part],line]};setState(x=>({...x,payload}));cur.current={...s,payload};void save(false,payload)}};
}

/**
 * The bar of whoever confirms a report (owner, 26 December 2026: «she has to confirm them before going to sittings»): what
 * will reach the cases, then «اعتماد», or «إعادة للتعديل» with a word on what to change. Until then nothing is in a case.
 */
function ConfirmBar({r,onDone,onChanged}:{r:StoredReport;onDone:(r:StoredReport&{unwritten?:number})=>void;onChanged:()=>void}){
 const [note,setNote]=useState<string|null>(null),[busy,setBusy]=useState(false),going=goingOf(r),who=r.displayName?titled(r.displayName):r.username;
 const act=async(action:'confirm'|'return')=>{setBusy(true);
  try{onDone(await settleReport(r,action,note||'',going))}
  // Changed or settled by someone else meanwhile: the copy shown is brought up to date with the message.
  catch(e){toast.error((e as Error).message);onChanged()}finally{setBusy(false)}};
 if(note!==null)return <form className="day-bar confirm-bar" aria-label="إعادة التقرير للتعديل" onSubmit={e=>{e.preventDefault();void act('return')}}>
  <input autoFocus aria-label="ما المطلوب تعديله؟" placeholder={'ما المطلوب من '+who+' تعديله؟'} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setNote(null)}}}/>
  <div className="actions"><button type="button" className="btn" disabled={busy} onClick={()=>setNote(null)}>إلغاء</button><button className="btn primary" disabled={busy||!note.trim()}>{busy?<LoaderCircle className="spin" size={15}/>:<Undo2 size={15}/>} إعادة التقرير</button></div></form>;
 return <div className="day-bar confirm-bar" role="group" aria-label="اعتماد التقرير"><span className="tag amber" role="status">{CONFIRM_LABELS.waiting}</span>
  <span className="confirm-going">{going?<>يُسجَّل في القضايا بعد الاعتماد: <b>{going}</b></>:'لا أسطر فيه تُسجَّل في القضايا'}</span>
  <div className="actions"><button type="button" className="btn" disabled={busy} onClick={()=>setNote('')}><Undo2 size={15}/> إعادة للتعديل</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void act('confirm')}>{busy?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>} اعتماد التقرير</button></div></div>;
}

/** «الأداء»: each person's work over a period, for the owner and the admins who read reports. A row opens that person's day. */
function Performance({p,onPick}:{p:Props;onPick:(userId:string)=>void}){
 const today=todayISO(),options=periods(today),[period,setPeriod]=useState(options[0][0]);
 // «فترة مخصصة»: any from–to range (from the first of this month to today until changed).
 const [customFrom,setCustomFrom]=useState(today.slice(0,8)+'01'),[customTo,setCustomTo]=useState(today);
 const custom=period==='custom',chosen=options.find(o=>o[0]===period)||options[0];
 const from=custom?(customFrom<=customTo?customFrom:customTo):chosen[2],to=custom?(customFrom<=customTo?customTo:customFrom):chosen[3],range={name:custom?'فترة مخصصة':chosen[1]};
 // The figures for the period asked, worked out once when its reports arrive (a slower answer for an earlier period never shows).
 const [got,setGot]=useState<{key:string;rows?:PersonStats[];reports?:StoredReport[];error?:string}>({key:''});
 const {records,work,members,rules}=p;
 useEffect(()=>{let on=true;const key=from+'|'+to;
  dailyRequest<TeamList>('list',{from,to}).then(d=>{if(on)setGot({key,reports:d.reports,rows:performance({people:d.expected,reports:d.reports,from,to,today:todayISO(),records,work,members,rules})})}).catch(e=>{if(on)setGot({key,error:(e as Error).message})});
  return()=>{on=false}},[from,to,records,work,members,rules]);
 const current=got.key===from+'|'+to?got:{key:''},error=current.error||'',rows=current.rows||[],data=current.rows;
 const label=`${range.name} · ${formatDate(from)} – ${formatDate(to)}`;
 const total=rows.reduce((t,r)=>({sent:t.sent+r.sent,due:t.due+r.workDays,hearings:t.hearings+r.hearings,posted:t.posted+r.posted,late:t.late+r.lateNow}),{sent:0,due:0,hearings:0,posted:0,late:0});
 const print=()=>{if(!printHtml(performanceHtml(rows,label,p.printedBy,formatDate(today))))toast.error('تعذر فتح الطباعة.')};
 // One person's reports over the period, one report a page, oldest first.
 const printPerson=(r:PersonStats)=>{const list=(current.reports||[]).filter(x=>x.userId===r.userId&&x.date>=from&&x.date<=to).sort((a,b)=>a.date.localeCompare(b.date));
  if(!list.length){toast.error('لا تقارير لهذا الشخص في هذه الفترة.');return}
  if(!printHtml(reportsHtml(list.map(x=>({name:r.name,date:formatDate(x.date),payload:cleanReport(readReport(x.payload)),sent:x.submittedAt?sentText(x):'مسودة لم تُرسل'})),p.printedBy,formatDate(today))))toast.error('تعذر فتح الطباعة.')};
 return <section className="panel day-missions" aria-label="الأداء"><div className="day-col-head"><h2>الأداء</h2>
   <div className="work-chips day-chips" role="group" aria-label="الفترة">{options.map(([k,l])=><button key={k} className={'work-chip'+(period===k?' on':'')} aria-pressed={period===k} onClick={()=>setPeriod(k)}>{l}</button>)}<button className={'work-chip'+(custom?' on':'')} aria-pressed={custom} onClick={()=>setPeriod('custom')}>فترة مخصصة</button></div>
   {custom&&<div className="perf-range"><DateField label="من" value={customFrom} onChange={v=>v&&setCustomFrom(v)}/><DateField label="إلى" value={customTo} onChange={v=>v&&setCustomTo(v)}/></div>}
   <div className="actions"><button className="btn" disabled={!rows.length} onClick={print}><Printer size={15}/> طباعة</button></div></div>
  {error?<p className="day-empty" role="alert">{error}</p>:!data?<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ الحساب…</p>:!rows.length?<NoReporters canManage={p.canManageTeam}/>:<>
  <div className="perf-totals"><span><strong>{total.due?Math.round(100*total.sent/total.due):0}%</strong> من التقارير المطلوبة أُرسلت</span><span><strong>{total.hearings}</strong> جلسة في التقارير</span><span><strong>{total.posted}</strong> جلسة رُحّلت في القضايا</span><span className={total.late?'late':''}><strong>{total.late}</strong> متأخر الآن</span></div>
  <div className="day-list"><table className="office-table perf-table"><thead><tr><th>المحامي</th><th>التقارير المرسلة</th><th>في اليوم نفسه</th><th>جلسات حضرها</th><th>جلسات رحّلها</th><th>أعمال إدارية</th><th>مراجعات خارجية</th><th>مهام منجزة</th><th>متأخر الآن</th><th>آخر تقرير</th><th aria-label="تقارير الفترة"/></tr></thead>
   <tbody>{rows.map(r=>{const pct=r.workDays?Math.min(100,Math.round(100*r.sent/r.workDays)):0;return <tr key={r.userId} tabIndex={0} onClick={()=>onPick(r.userId)} onKeyDown={e=>{if(e.key==='Enter')onPick(r.userId)}} title="فتح يومه وتقريره">
    <td><b>{r.name}</b>{r.drafts>0&&<small>{r.drafts} مسودة لم تُرسل</small>}</td>
    <td><span className="perf-rate"><i style={{width:pct+'%'}} className={pct>=90?'good':pct>=60?'mid':'low'}/></span><span>{r.sent} من {r.workDays}</span></td>
    <td className="mono">{r.sameDay}</td><td className="mono">{r.hearings}</td><td className="mono">{r.posted}</td><td className="mono">{r.admin}</td><td className="mono">{r.external}</td><td className="mono">{r.tasks}</td>
    <td className={'mono'+(r.lateNow?' late':'')}>{r.lateNow}</td><td>{r.lastSent?formatDate(r.lastSent.slice(0,10))+' '+clock(r.lastSent):'—'}</td>
    <td><button type="button" className="btn" disabled={!r.sent&&!r.drafts} title="طباعة كل تقاريره في هذه الفترة" onClick={e=>{e.stopPropagation();printPerson(r)}} onKeyDown={e=>e.stopPropagation()}><Printer size={14}/> تقاريره</button></td></tr>})}</tbody></table></div></>}
 </section>;
}

/** «ملخص اليوم»: the report's counts at a glance. */
function DaySummary({payload}:{payload:DailyPayload}){
 const sum=daySummary(cleanReport(payload));
 return <div className="day-summary" aria-label="ملخص اليوم"><b>ملخص اليوم</b>{([['جلسات',sum.hearings],['أعمال إدارية',sum.admin],['مراجعات خارجية',sum.external],['مهام منجزة',sum.tasks]] as [string,number][]).map(([l,v])=><span key={l}><strong>{v}</strong>{l}</span>)}</div>;
}

/** «ما عملته»: the person's own report as one section — a button for each kind of work, and what it holds so far. */
function ReportEditor({r,date,today,n,others,records,first}:{r:OwnReport;date:string;today:string;n:string;others:boolean;records:CaseRecord[];first:string[]}){
 const future=date>today,ro=future||r.busy,[notes,setNotes]=useState(false);
 // A hearing line names its case by picking it (by code, automatic number, case number or a party), never by free text,
 // so it links to the actual case; its court is picked from the courts the office's cases use, filled from the case.
 const byId=useMemo(()=>new Map(records.map(c=>[c.id,c])),[records]);
 const caseOptions=useMemo(()=>{const head=new Set(first);return [...first.map(id=>byId.get(id)).filter((c):c is CaseRecord=>!!c),...records.filter(c=>!head.has(c.id))]
  .map(c=>({value:c.id,label:caseRef(c),hint:`${clientName(c)||'—'} ضد ${c.opponent||'—'}${c.court?' · '+c.court:''}`,terms:[c.autoNumber,c.caseNumber].filter(Boolean).join(' ')}))},[records,first,byId]);
 // Cases this account does not open are found on the server by their code (or automatic number): only the code and the
 // court come back, enough to name the hearing and its circuit.
 const [found,setFound]=useState<Map<string,{id:string;code:string;autoNumber:string;court:string;insurance:boolean}>>(()=>new Map());
 const lookup=useRef<ReturnType<typeof setTimeout>>(undefined);
 const search=(q:string)=>{clearTimeout(lookup.current);const t=q.trim();if(!t)return;
  const n=normalizeSearch(t);if(caseOptions.some(o=>normalizeSearch(o.label+' '+o.terms).includes(n)))return;
  lookup.current=setTimeout(()=>{dailyRequest<{id:string;code:string;autoNumber:string;court:string;insurance:boolean}[]>('find_case',{q:t}).then(list=>{if(list.length)setFound(old=>{const m=new Map(old);for(const c of list)if(!byId.has(c.id))m.set(c.id,c);return m})}).catch(()=>{})},250)};
 const foundRef=(c:{code:string;autoNumber:string;insurance:boolean})=>caseCode({code:c.code,insurance:c.insurance})||c.autoNumber||'بلا كود';
 const allCases=useMemo(()=>[...caseOptions,...[...found.values()].map(c=>({value:c.id,label:foundRef(c),hint:c.court||'',terms:c.autoNumber}))],[caseOptions,found]);
 // The case's code and court: from the cases this account opens, or from the search.
 const caseInfo=(id:string)=>{const c=byId.get(id);if(c)return {label:caseRef(c),court:String(c.court||'')};const f=found.get(id);return f?{label:foundRef(f),court:f.court}:undefined};
 const courts=useMemo(()=>{const n=new Map<string,number>();for(const c of records){const v=String(c.court||'').trim();if(v)n.set(v,(n.get(v)||0)+1)}
  for(const v of courtChoices([...n.keys()],COURTS))if(!n.has(v))n.set(v,0);return [...n].sort((a,b)=>b[1]-a[1]).map(([v])=>({value:v,label:v}))},[records]);
 const lineField=(k:ReportPart,j:number,l:ReportLine,f:LineField,label:string)=>{
  if(k==='hearings'&&f==='text'){const id=lineCase(l);return <FilterBox key={f} label={label} placeholder={label+' (اكتب للبحث)'} value={caseInfo(id)?id:l.text} disabled={ro} options={allCases} onQuery={search}
   // Picking the case fills its court and circuit from it (still free to change after).
   onChange={v=>{const c=caseInfo(v);if(c)setLine(k,j,{caseId:v,text:c.label,court:c.court||l.court||''})}}/>}
  // A court work names its case the same way, so it reaches the case's log and «رول الأعمال الإدارية» (owner, 22 December 2026).
  if(k==='admin'&&f==='caseRef'){const id=l.caseId||'';return <FilterBox key={f} label={label} placeholder={label+' (اكتب للبحث)'} value={caseInfo(id)?id:l.caseRef||''} disabled={ro} options={allCases} onQuery={search}
   onChange={v=>{const c=caseInfo(v);if(c)setLine(k,j,{caseId:v,caseRef:c.label})}}/>}
  // The next sitting, so it reaches the case's log and «رول الجلسات».
  if(f==='nextDate')return <CompactDate key={f} label={label} value={l.nextDate||''} disabled={ro} onChange={v=>setLine(k,j,{nextDate:v})}/>;
  if(k==='hearings'&&f==='court'){const own=caseInfo(lineCase(l))?.court;return <FilterBox key={f} label={label} placeholder={label} value={l.court||''} disabled={ro}
   options={own&&!courts.some(o=>o.value===own)?[{value:own,label:own},...courts]:courts} onChange={v=>setLine(k,j,{court:v})}/>}
  const missing=f==='result'&&r.checked&&!!(l.text||'').trim()&&!(l.result||'').trim();
  return <input key={f} aria-label={label} placeholder={LINE_EXAMPLES[k]?.[f]||label} title={label} value={l[f]||''} disabled={ro} className={missing?'missing':undefined} aria-invalid={missing||undefined}
   onChange={e=>setLine(k,j,{[f]:e.target.value})}
   // «تم دفع رسوم تظلم» written as the work: the work keeps «دفع رسوم تظلم» and «تم» goes to the result.
   onBlur={f==='text'?()=>{const fixed=splitDone(k,l);if(fixed){setLine(k,j,fixed);toast.message(`نُقلت «${fixed.result}» إلى خانة النتيجة`,{id:'split-'+k+j,description:'الخانة الأولى للعمل نفسه، والثانية لما حدث.'})}}:undefined}/>};
 const setLine=(k:ReportPart,i:number,v:Partial<ReportLine>)=>r.set(p=>({...p,[k]:p[k].map((l,j)=>j===i?{...l,...v}:l)}));
 // Drawn and entered at once: a cursor moved a moment later took a slow computer's typing into the line's first box.
 const addLine=(k:ReportPart)=>{flushSync(()=>r.set(p=>({...p,[k]:[...p[k],{text:'',result:''}]})));document.querySelector<HTMLInputElement>(`[data-part="${k}"] .report-line:last-of-type input`)?.focus()};
 const showNotes=notes||!!r.payload.notes;
 return <section className="day-sec day-report-sec" aria-label="ما عملته">
  <div className="day-sec-head"><h2><span className="day-sec-n" aria-hidden>{n}</span>{others?'ما عملته أيضاً':'ما عملته اليوم'}</h2></div>
  {r.error?<p className="day-empty" role="alert">{r.error}</p>:future?<p className="day-empty">لا يُكتب تقرير ليوم لم يأتِ بعد.</p>:<>
  {r.confirm==='returned'&&<div className="report-back" role="status"><Undo2 size={15} aria-hidden/><p><b>أُعيد إليك للتعديل{r.confirmBy?' من '+titled(r.confirmBy):''}:</b> {r.returnNote}</p></div>}
  <p className="report-hint">{others?'ما ترحّله وتُتمّه من القائمة يُضاف إلى تقريرك بنفسه. أضف هنا كل عمل آخر:':'أضف كل عمل قمت به اليوم:'}</p>
  <div className="part-adds" role="group" aria-label="إضافة إلى التقرير">{REPORT_PARTS.map(({key,title})=><button key={key} type="button" className="part-add" aria-label={'إضافة سطر: '+title} title={title} disabled={ro} onClick={()=>addLine(key)}><Plus size={13}/> {QUICK_ADD[key]}</button>)}
   {!showNotes&&<button type="button" className="part-add" disabled={ro} onClick={()=>setNotes(true)}><Plus size={13}/> ملاحظة أو معوق</button>}</div>
  <div className="day-report-body">{REPORT_PARTS.map(({key,title,fields},i)=>r.payload[key].length?<div key={key} className="report-part" data-part={key}>
   <div className="report-part-head"><b>{ORDINALS[i]}: {title}</b><span className="report-count">{r.payload[key].length}</span></div>
   <div className="report-cols" aria-hidden style={{'--n':fields.length} as React.CSSProperties}>{fields.map(([f,label])=><span key={f}>{label}</span>)}<span/></div>
   {(dups=>r.payload[key].map((l,j)=><div key={j} data-line={j} className={'report-line'+(dups.has(j)?' dup':'')} title={dups.has(j)?'هذا السطر مكرر: احذفه بزر ×':undefined} style={{'--n':fields.length} as React.CSSProperties}>
    {fields.map(([f,label])=>lineField(key,j,l,f,label))}
    {dups.has(j)&&<span className="report-dup" role="status">مكرر</span>}
    {l.logged&&<span className="report-logged" title={l.logged==='exists'?'كانت مسجّلة في القضية من قبل':'سُجّلت في سجل القضية عند الإرسال'}>{l.logged==='exists'?'مسجّلة في القضية':'سُجّلت في القضية'}</span>}
    {!!r.submittedAt&&!r.dirty&&!l.logged&&!l.key&&!!l.caseId&&(key==='hearings'||key==='admin')&&<span className="report-logged not" title={r.confirm&&r.confirm!=='confirmed'?'تصل إلى سجل القضية والرول بعد اعتماد التقرير.':'تعذر تسجيلها في سجل القضية الآن. احفظ التقرير مرة أخرى، أو سجّلها من القضية.'}>{r.confirm&&r.confirm!=='confirmed'?'تُسجَّل بعد الاعتماد':'لم تُسجّل في القضية'}</span>}
    <button className="icon-btn" aria-label={dups.has(j)?'حذف السطر المكرر':'حذف السطر'} disabled={ro} onClick={()=>r.set(p=>({...p,[key]:p[key].filter((_,x)=>x!==j)}))}><X size={14}/></button></div>))(duplicateLines(r.payload[key]))}</div>:null)}
   {showNotes&&<label className="report-part report-notes"><b>{ORDINALS[REPORT_PARTS.length]}: {NOTES.title}</b><textarea rows={2} autoFocus={notes&&!r.payload.notes} value={r.payload.notes} disabled={ro} onChange={e=>{const notes=e.target.value;r.set(p=>({...p,notes}))}} placeholder={NOTES.hint}/></label>}
   {!reportCount(r.payload)&&!showNotes&&<p className="day-empty">لا شيء في التقرير بعد.</p>}</div></>}
 </section>;
}
/**
 * The bar at the bottom of one's own day: where the report stands, what it holds, and save, send, copy, print.
 * Before sending, «حفظ مسودة» keeps the work for later and «إرسال» hands the day's report in, to the person named when
 * the chart says whom (owner, 18 November 2026: «what's the difference between save and send»). Once sent, one button
 * saves the changes, which reach him at once. Lines with no result or written twice are pointed out before either.
 */
function ReportBar({r,date,today,name,printedBy,to}:{r:OwnReport;date:string;today:string;name:string;printedBy:string;to:string}){
 const [gaps,setGaps]=useState<ReturnType<typeof reportGaps>|null>(null);
 if(date>today||r.error)return null;
 const sent=!!r.submittedAt,returned=r.confirm==='returned';
 const status=r.loading?'جارٍ التحميل…':r.dirty?(sent?'تعديلات لم تُحفظ بعد':'تعديلات غير محفوظة'):sent?(returned?CONFIRM_LABELS.returned:sentText(r)):r.revision?'مسودة محفوظة — لم تُرسل':'لم يُحفظ بعد';
 const full=reportCount(cleanReport(r.payload))>0;
 const copy=()=>{void navigator.clipboard?.writeText(reportText(cleanReport(r.payload),name,formatDate(date))).then(()=>toast.success('نُسخ التقرير المكتمل'),()=>toast.error('تعذر النسخ.'))};
 const print=()=>{if(!printHtml(reportsHtml([{name,date:formatDate(date),payload:cleanReport(r.payload),sent:sentText(r)}],printedBy,formatDate(today))))toast.error('تعذر فتح الطباعة.')};
 // Sending (or, once sent, saving the changes) first points out lines with no result and lines written twice.
 const go=(force=false)=>{const g=reportGaps(cleanReport(r.payload));if(!force&&(g.empty.length||g.repeated.length)){setGaps(g);r.setChecked(true);return}
  setGaps(null);r.setChecked(false);void r.save(!sent||returned)};
 const fill=()=>{const first=gaps?.empty[0]||gaps?.repeated[0];setGaps(null);if(!first)return;
  requestAnimationFrame(()=>{const line=document.querySelector<HTMLElement>(`[data-part="${first.part}"] [data-line="${first.index}"]`);if(!line)return;line.scrollIntoView({block:'center'});
   (line.querySelector<HTMLInputElement>('input.missing')||line.querySelector<HTMLInputElement>('input'))?.focus()})};
 // Once sent, the button says so, and asks to send again only what was changed (owner, 19 November 2026, a colleague:
 // «ليه ما يطلع ارسال»: a sent report showed a pale «حفظ التعديلات» and no «إرسال» at all).
 const sendLabel=returned?(to?`إرسال من جديد إلى ${to}`:'إرسال من جديد'):sent?(r.dirty?(to?`إرسال التعديلات إلى ${to}`:'إرسال التعديلات'):(to?`أُرسل إلى ${to}`:'أُرسل التقرير')):to?`إرسال إلى ${to}`:'إرسال التقرير';
 const sendTitle=returned?'عدّل المطلوب ثم أرسله من جديد للاعتماد.':sent?`أُرسل التقرير؛ ما تعدّله يصل ${to?'إلى '+to:'لمسؤولك'} فور حفظه.`:`يُسلَّم تقرير اليوم ${to?'إلى '+to:'لمسؤولك'} ويظهر له مُرسلاً.`;
 const list=(items:{text:string}[])=>items.slice(0,4).map(x=>'«'+(x.text.length>40?x.text.slice(0,40)+'…':x.text)+'»').join('، ')+(items.length>4?` و${items.length-4} غيرها`:'');
 return <div className="day-bar" role="group" aria-label="التقرير">
  <span className={'tag '+(returned?'red':r.dirty?'amber':sent?sentTone(r):'')} role="status">{status}</span><DaySummary payload={r.payload}/>
  <div className="actions"><button className="icon-btn" aria-label="طباعة التقرير" title="طباعة" disabled={!full} onClick={print}><Printer size={15}/></button>
   <button className="icon-btn" aria-label="نسخ التقرير المكتمل" title="نسخ التقرير المكتمل" disabled={!full} onClick={copy}><Copy size={15}/></button>
   {!sent&&<button className="btn" title="يحفظ ما كتبته لتكمله لاحقاً. لا يُعدّ مُرسلاً." disabled={r.busy||r.loading||!r.dirty} onClick={()=>void r.save(false)}><Save size={15}/> حفظ مسودة</button>}
   <button className="btn primary" title={sendTitle} disabled={r.busy||r.loading||!full||(sent&&!r.dirty&&!returned)} onClick={()=>go()}>{r.busy?<LoaderCircle className="spin" size={15}/>:sent&&!r.dirty&&!returned?<Check size={15}/>:<Send size={15}/>} {sendLabel}</button></div>
  <AlertDialog open={!!gaps} onOpenChange={o=>{if(!o)setGaps(null)}}><AlertDialogContent dir="rtl">
   <AlertDialogHeader><AlertDialogTitle>قبل {sent&&!returned?'الحفظ':'الإرسال'}: راجع هذه الأسطر</AlertDialogTitle>
    <AlertDialogDescription asChild><div className="report-gaps">
     {!!gaps?.empty.length&&<p><b>{gaps.empty.length===1?'سطر واحد بلا نتيجة':`عدد الأسطر بلا نتيجة: ${gaps.empty.length}`}</b> {list(gaps.empty)}. اكتب ماذا حدث في خانة النتيجة.</p>}
     {!!gaps?.repeated.length&&<p><b>{gaps.repeated.length===1?'سطر مكرر':`عدد الأسطر المكررة: ${gaps.repeated.length}`}</b> {list(gaps.repeated)}. احذف المكرر.</p>}
    </div></AlertDialogDescription></AlertDialogHeader>
   <AlertDialogFooter><AlertDialogCancel onClick={fill}>أكمل التقرير</AlertDialogCancel><AlertDialogAction onClick={()=>go(true)}>{sent&&!returned?'احفظ كما هو':'أرسل كما هو'}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent></AlertDialog></div>;
}

function ReportReader({r,printedBy}:{r:StoredReport;printedBy:string}){
 const payload=cleanReport(readReport(r.payload)),name=r.displayName?titled(r.displayName):r.username;
 const print=()=>{if(!printHtml(reportsHtml([{name,date:formatDate(r.date),payload,sent:sentText(r)}],printedBy,formatDate(todayISO()))))toast.error('تعذر فتح الطباعة.')};
 const mark=(l:ReportLine,key:ReportPart)=>{const s=lineStand(r,l,key);return s&&<small className={'read-mark'+(s.written?'':' not')}>{s.text}</small>};
 return <div className="day-report-body report-read">{r.confirm==='returned'&&<div className="report-back"><Undo2 size={15} aria-hidden/><p><b>أُعيد للتعديل{r.confirmBy?' من '+titled(r.confirmBy):''}:</b> {r.returnNote}</p></div>}
  {REPORT_PARTS.map(({key,title},n)=>payload[key].length?<div key={key} className="report-part"><div className="report-part-head"><b>{ORDINALS[n]}: {title}</b><span className="report-count">{payload[key].length}</span></div>
  <ol>{payload[key].map((l,i)=><li key={i}>{lineText(l,key)}{mark(l,key)}</li>)}</ol></div>:null)}
  {payload.notes&&<div className="report-part"><div className="report-part-head"><b>{ORDINALS[REPORT_PARTS.length]}: {NOTES.title}</b></div><p className="report-notes-text">{payload.notes}</p></div>}
  {!reportCount(payload)&&<p className="day-empty">التقرير فارغ.</p>}
  <DaySummary payload={payload}/>
  <div className="actions"><button className="btn" onClick={print}><Printer size={15}/> طباعة</button><button className="btn" onClick={()=>void navigator.clipboard?.writeText(reportText(payload,name,formatDate(r.date))).then(()=>toast.success('نُسخ التقرير'))}><Copy size={15}/> نسخ</button></div></div>;
}

/** Nobody holds the daily report yet: what to do about it, with the way there for those who can. */
function NoReporters({canManage}:{canManage?:boolean}){
 return <div className="day-empty day-empty-action"><p>لا أحد مكلف بالتقرير اليومي بعد. ليظهر محامٍ هنا: «فريق المكتب» ← «تعديل الصلاحيات» على حسابه ← اضغط «مهام اليوم والتقرير» في المعاينة لمنحه.</p>
  {canManage&&<button type="button" className="btn primary" onClick={()=>openWorkspace('team')}><UsersRound size={15}/> فتح فريق المكتب</button>}</div>;
}
/**
 * A person's day in one line (owner, 11 November 2026: «each person briefly tell the whole story»): what their report
 * holds when they wrote one, and the next thing still open on the day.
 */
function story(r:TeamDayRow){
 const parts=r.summary?REPORT_PARTS.filter(({key})=>r.summary![key]).map(({key})=>`${PART_SHORT[key]} ${r.summary![key]}`):[];
 if(r.notes)parts.push('ملاحظات');
 const said=r.summary?(parts.length?'التقرير: '+parts.join(' · '):'التقرير فارغ'):'';
 const next=r.next?`التالي: ${r.next.time?r.next.time+' ':''}${r.next.text}`:'';
 if(said)return next?said+' — '+next:said;
 return next||(r.hearings+r.tasks?'أنجز ما عليه اليوم ولم يكتب التقرير':'لا جلسات ولا مهام عليه في هذا اليوم');
}
/** Done of all, as a short bar and its numbers. */
function Meter({icon,label,done,all}:{icon:React.ReactNode;label:string;done:number;all:number}){
 return <span className={'team-meter'+(all&&done===all?' full':'')+(all?'':' none')} title={all?`${label}: ${done} من ${all}`:`${label}: لا شيء في هذا اليوم`}>
  {icon}<span className="team-meter-label">{label}</span><i aria-hidden><s style={{width:all?Math.round(done/all*100)+'%':'0'}}/></i><b>{all?`${done}/${all}`:'—'}</b></span>;
}
/**
 * «الفريق اليوم»: a card a person telling their day at a glance (their report and what is in it, the day's sittings and
 * tasks as bars, what is late, the next thing open), as many to a row as the screen holds; chips pick out who has not
 * written, drafts, sent or has late work, and a search finds a name. A card opens that person's report (or their day).
 */
type TeamFilter='all'|'none'|'draft'|'sent'|'late';
function TeamBoard({waiting,sittings,onSettled,openCase,onWaiting,rows,date,today,reading,onRead,onDay,printedBy,canManage}:{waiting:WaitingReport[];/** Those entered straight into a case. */sittings:HeldSitting[];onSettled:()=>void;openCase:(id:string)=>(()=>void)|undefined;onWaiting:(w:WaitingReport)=>void;rows:TeamDayRow[]|null;date:string;today:string;reading:string;onRead:(id:string)=>void;onDay:(id:string)=>void;printedBy:string;canManage?:boolean}){
 const [filter,setFilter]=useState<TeamFilter>('all'),[q,setQ]=useState('');
 const sent=rows?.filter(r=>r.status==='sent')||[],open=rows?.find(r=>r.userId===reading)?.report;
 const printAll=()=>{if(!sent.length)return;if(!printHtml(reportsHtml(sent.map(r=>({name:r.name,date:formatDate(date),payload:cleanReport(readReport(r.report!.payload)),sent:sentText(r.report!)})),printedBy,formatDate(todayISO()))))toast.error('تعذر فتح الطباعة.')};
 const pass=(r:TeamDayRow,f:TeamFilter)=>f==='all'||(f==='late'?r.late>0:r.status===f);
 const count=(f:TeamFilter)=>rows?.filter(r=>pass(r,f)).length||0;
 const shown=(rows||[]).filter(r=>pass(r,filter)&&(!q.trim()||normalizeSearch(r.name+' '+r.username).includes(normalizeSearch(q))));
 const chips:[TeamFilter,string][]=[['all','الكل'],['none','لم يكتب'],['draft','مسودة'],['sent','أُرسل'],['late','متأخر عليه']];
 return <section className="day-sec day-board" aria-label="تقارير الفريق">
  <div className="day-sec-head"><h2><span className="day-sec-n" aria-hidden>١</span>الفريق {date===today?'اليوم':'في هذا اليوم'}</h2>
   {rows&&rows.length>0&&!open&&<div className="work-chips day-chips team-chips" role="group" aria-label="تصفية الفريق">{chips.map(([k,l])=><button key={k} type="button" className={'work-chip'+(filter===k?' on':'')+(k==='late'?' late':'')} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{l}<b>{count(k)}</b></button>)}</div>}
   <div className="actions">{rows&&rows.length>8&&!open&&<input className="team-search" type="search" aria-label="بحث عن شخص في الفريق" placeholder="ابحث عن اسم…" value={q} onChange={e=>setQ(e.target.value)}/>}
    <button className="btn" disabled={!sent.length} onClick={printAll}><Printer size={15}/> طباعة المرسلة</button></div></div>
  {!open&&waiting.length+sittings.length>0&&<div className="reports-waiting" role="group" aria-label="تقارير بانتظار اعتمادك"><b className="reports-waiting-head"><Hourglass size={14} aria-hidden/>{reportsWaiting(waiting.length,sittings.length)}<small>لا تصل الجلسات إلى القضايا والرول قبل اعتمادها.</small></b>
   <ul>{waiting.map(w=>{const going=goingToCases(w.hearings,w.admin),near=!!w.next&&w.next<=shiftDays(today,2);return <li key={w.userId+w.date}><button type="button" onClick={()=>onWaiting(w)}><b>{w.displayName?titled(w.displayName):w.username}</b><span>{w.date===today?'تقرير اليوم':'تقرير '+formatDate(w.date)}</span><span>{going||'لا أسطر للقضايا'}</span>
    <span className={near?'near':''}>{w.next?'أقرب جلسة '+formatDate(w.next):''}</span><i>قراءة واعتماد <ChevronLeft size={14} aria-hidden/></i></button></li>})}{sittings.map(h=><WaitingSitting key={h.id} h={h} onSettled={onSettled} onOpen={openCase(h.caseId)}/>)}</ul></div>}
  {!rows?<p role="status" className="day-empty"><LoaderCircle className="spin" size={14}/> جارٍ تحميل التقارير…</p>
  :open?<><button className="btn day-back" onClick={()=>onRead('')}><ChevronRight size={15}/> كل الفريق · {open.displayName?titled(open.displayName):open.username}</button><ReportReader r={open} printedBy={printedBy}/></>
  :!rows.length?<NoReporters canManage={canManage}/>
  :!shown.length?<p className="day-empty">لا أحد بهذا التصنيف.</p>
  :<ul className="team-stories">{(shown.length>1?[0,1]:[0]).map(n=><li key={'cols'+n} className="team-story-cols" aria-hidden><span>الاسم</span><span>التقرير</span><span>الجلسات</span><span>المهام</span><span>يومه باختصار</span></li>)}
   {shown.map(r=>{const say=story(r);return <li key={r.userId} className={'team-story s-'+r.status+(r.late?' has-late':'')}>
    <button type="button" className="team-story-main" onClick={()=>r.report?onRead(r.userId):onDay(r.userId)} title={r.name+' — '+say+(r.report?'\nاقرأ التقرير':'\nافتح يومه')}>
     <span className="team-story-head"><span className="team-story-name">{r.name}</span>
      <span className={'tag team-story-status '+(r.status==='sent'?sentTone(r.report!):r.status==='draft'?'amber':'red')}>{r.report?.confirm?CONFIRM_LABELS[r.report.confirm]:STATUS_LABELS[r.status]}{r.status==='sent'&&' '+clock(r.report!.confirm==='confirmed'?r.report!.confirmAt:r.report!.submittedAt)}</span></span>
     <span className="team-story-meters"><Meter icon={<Gavel size={12} aria-hidden/>} label="الجلسات" done={r.hearingsDone} all={r.hearings}/><Meter icon={<ListChecks size={12} aria-hidden/>} label="المهام" done={r.tasksDone} all={r.tasks}/>
      {r.late>0&&<span className="team-story-late" title="متأخر عليه الآن"><Hourglass size={12} aria-hidden/>متأخر <b>{r.late}</b></span>}</span>
     <span className="team-story-line">{say}</span></button>
    <button type="button" className="icon-btn team-story-day" aria-label={'يوم '+r.name} title="يومه: قائمته وتقريره" onClick={()=>onDay(r.userId)}><ArrowUpLeft size={14}/></button></li>})}</ul>}
 </section>;
}

/**
 * The bookings reception made with this person for the day (owner, 30 November 2026: «reservations with the advisors»),
 * above their missions; nothing when there are none.
 */
function MyBookings({date}:{date:string}){
 const [list,setList]=useState<{id:string;start_time:string;minutes:number;client_name:string;phone:string;purpose:string;status:string}[]>([]);
 useEffect(()=>{let live=true;void import('@/lib/local-auth').then(m=>m.receptionRequest<typeof list>('mine',{from:date,to:date})).then(r=>{if(live)setList(Array.isArray(r)?r:[])}).catch(()=>{if(live)setList([])});return()=>{live=false}},[date]);
 if(!list.length)return null;
 const end=(t:string,m:number)=>{const [h,mi]=t.split(':').map(Number),e=h*60+mi+m;return `${String(Math.floor(e/60)%24).padStart(2,'0')}:${String(e%60).padStart(2,'0')}`};
 return <div className="my-bookings" aria-label="مواعيدي من الاستقبال"><small>مواعيدي من الاستقبال</small>
  {list.map(b=><div key={b.id} className={'my-booking s-'+b.status}><b className="story-num">{b.start_time} – {end(b.start_time,b.minutes)}</b><span>{b.client_name}{b.phone&&<small dir="ltr"> {b.phone}</small>}</span><span className="muted">{b.purpose}</span>
   <span className="tag">{({booked:'محجوز',arrived:'وصل',done:'انتهى',noshow:'لم يحضر'} as Record<string,string>)[b.status]||b.status}</span></div>)}</div>;
}
