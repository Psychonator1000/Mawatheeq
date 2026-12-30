import {Fragment,useCallback,useEffect,useMemo,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {Dialog} from 'radix-ui';
import {Camera,Check,ChevronLeft,ChevronRight,Images,LoaderCircle,X} from 'lucide-react';
import {toast} from 'sonner';
import {formatDate} from '@/lib/domain';
import type {CaseRecord} from '@/lib/domain';
import {EXPERTS,lastSitting,shiftDays} from '@/lib/case-desk';
import {courtGroups,courtLine,courtTitle,dayName,decisionButtons,houseName,lateWords,nextDays,offDay,OTHER,resultNeeds,shortDay,type CourtCard} from '@/lib/court-day';
import {DECISIONS,EXPERT_DECISIONS} from '@/lib/sessions';
import {clockOf,sittingsWord} from '@/lib/work-time';
import {saveSittingPaper,shrinkPhoto,sittingPapers} from '@/lib/sitting-papers';
import {useBack} from '@/lib/back';
import {useDress} from './desk/dress';
import {CompactDate} from './date-picker';

/** What the person chose on the sheet, as it is saved. */
export type Chosen={decision:string;details:string;next:string;time:string};
/** How far a sitting of the list has come here: to be recorded, waiting to be confirmed, or written in one's own report. */
export type Standing={state:'waiting'|'reported';text:string}|undefined;
type Props={date:string;today:string;cards:CourtCard[];late:CourtCard[];onDay:(date:string)=>void;onOpen:(c:CaseRecord)=>void;standing:(c:CourtCard)=>Standing;
 /** Where its result can be saved by this person: in the case, in the day's report alone, or nowhere. */goesTo:(c:CourtCard)=>'case'|'report'|'';
 onSave:(c:CourtCard,r:Chosen)=>Promise<void>;/** Of another day and a case not theirs to open: its own day is opened first. */onItsDay:(c:CourtCard)=>void;/** One's own sittings that came back, above the list. */notes?:ReactNode;children?:ReactNode};

/**
 * «جلساتي اليوم» on a phone (owner, 30 December 2026: «Fix, then build both»): the day's sittings by courthouse, each with
 * its floor and office, and the result recorded with a thumb while still in the court. What the page held before, the
 * tasks and the day's report, follows under the list (components/day-desk.tsx gives it as `children`).
 */
export default function CourtDay(p:Props){
 const [open,setOpen]=useState<{card:CourtCard;paper:boolean}|null>(null),[lateOpen,setLateOpen]=useState(false);
 const groups=useMemo(()=>courtGroups(p.cards),[p.cards]),late=useMemo(()=>[...p.late].sort((a,b)=>b.m.date.localeCompare(a.m.date)),[p.late]);
 const {date,today}=p,busy=useRef(false),setBusy=useCallback((on:boolean)=>{busy.current=on},[]);
 // A phone's back gesture closes the sheet, not the page under it.
 useBack('sheet',open?'1':'',v=>{if(!v){if(busy.current)return false;setOpen(null)}},true);
 const card=(x:CourtCard,day=false)=>{const done=x.m.state==='done',stands=done?undefined:p.standing(x),to=x.m.date>today||done||stands?'':p.goesTo(x);
  return <article key={x.key} className={'cd-card'+(done?' done':'')} data-code={x.code}>
   <button type="button" className="cd-who" disabled={!x.m.c} aria-label={'فتح القضية '+x.code} onClick={()=>x.m.c&&p.onOpen(x.m.c)}><b>{x.client||x.opponent||'قضية'}</b><i>{x.code}</i>
    <span>{x.opponent&&<>ضد {x.opponent}</>}{x.m.follows&&' · متابعة القرار'}</span>{(day||x.time)&&<time className={day?'day':undefined}>{[day&&dayName(x.m.date)+' '+shortDay(x.m.date),x.time].filter(Boolean).join(' · ')}</time>}</button>
   {(x.place||x.purpose||to)&&<div className="cd-line">{x.place&&<span className="cd-place">{x.place}</span>}{x.purpose&&<b title={x.purpose}>{x.purpose}</b>}
    {to&&<button type="button" className="cd-go" onClick={()=>to==='report'&&x.m.date!==date?p.onItsDay(x):setOpen({card:x,paper:false})}>سجّل النتيجة</button>}</div>}
   {done&&<p className="cd-done"><Check size={18} aria-hidden/><span>{x.result||'سُجّلت'}</span>{x.m.c&&p.goesTo(x)==='case'&&<button type="button" aria-label={'إضافة صورة ورقة الجلسة '+x.code} title="صورة ورقة الجلسة" onClick={()=>setOpen({card:x,paper:true})}><Camera size={19}/></button>}</p>}
   {stands&&<p className={'cd-done '+stands.state}><Check size={18} aria-hidden/><span>{stands.text}</span></p>}
  </article>};
 return <section className="cd" aria-label={courtTitle(date,today)}>
  <header className="cd-head"><h1>{courtTitle(date,today)}</h1>
   <div><p>{courtLine(date,p.cards,today)}</p><span role="group" aria-label="اليوم"><button type="button" aria-label="اليوم السابق" onClick={()=>p.onDay(shiftDays(date,-1))}><ChevronRight size={19}/></button>
    {date!==today&&<button type="button" className="back" onClick={()=>p.onDay(today)}>اليوم</button>}<button type="button" aria-label="اليوم التالي" onClick={()=>p.onDay(shiftDays(date,1))}><ChevronLeft size={19}/></button></span></div></header>
  {p.notes}
  {late.length>0&&<button type="button" className="cd-late" aria-expanded={lateOpen} onClick={()=>setLateOpen(!lateOpen)}>{lateWords(late.length)}<ChevronLeft size={19} aria-hidden/></button>}
  {lateOpen&&late.length>0&&<div className="cd-lates">{late.map(x=>card(x,true))}</div>}
  {groups.map((g,i)=><Fragment key={g.courthouse+i}><h2 className="cd-court">{g.courthouse} <small>{sittingsWord(g.cards.length)}</small></h2>{g.cards.map(x=>card(x))}</Fragment>)}
  {!p.cards.length&&<p className="cd-none">{date===today?'لا جلسات لك اليوم.':'لا جلسات لك في هذا اليوم.'}</p>}
  {p.children}
  {open&&<ResultSheet key={open.card.key} card={open.card} paper={open.paper} to={p.goesTo(open.card)==='report'?'report':'case'} onSave={r=>p.onSave(open.card,r)} onBusy={setBusy} onClose={()=>setOpen(null)}/>}
 </section>;
}

type Photo={blob:Blob;url:string};
/** The result of one sitting, from the foot of the screen: the decision, the next date, and the paper's photo if there is one. */
function ResultSheet({card,paper,to,onSave,onBusy,onClose}:{/** Nothing closes it while it saves. */onBusy:(on:boolean)=>void;card:CourtCard;/** Recorded already: only its paper is added. */paper:boolean;to:'case'|'report';onSave:(r:Chosen)=>Promise<void>;onClose:()=>void}){
 const {m,venue}=card,last=m.c&&lastSitting(m.c),dress=useDress('frame'),shade=useDress('shade'),{first,more}=decisionButtons(venue),days=nextDays(m.date);
 const [decision,setDecision]=useState(''),[others,setOthers]=useState(false),[details,setDetails]=useState(''),[next,setNext]=useState(''),[pick,setPick]=useState(false),[time,setTime]=useState(m.c?String(last?.nextTime||''):''),[extra,setExtra]=useState(false);
 const [photos,setPhotos]=useState<Photo[]>([]),[sent,setSent]=useState<string[]>([]),[busy,setBusy]=useState(''),[saved,setSaved]=useState(paper);
 const foot=useRef<HTMLDivElement>(null),kept=useRef<Photo[]>([]);
 useEffect(()=>{kept.current=photos},[photos]);useEffect(()=>()=>{for(const x of kept.current)URL.revokeObjectURL(x.url)},[]);
 const d=(venue===EXPERTS?EXPERT_DECISIONS:DECISIONS).find(x=>x.label===decision),comes=!!d&&d.next!=='none',needs=saved?(photos.length?'':'أضف صورة الورقة'):resultNeeds({venue,decision,details,next},m.date);
 const close=()=>{if(!busy)onClose()};useEffect(()=>{onBusy(!!busy);return()=>onBusy(false)},[busy,onBusy]);
 const choose=(label:string)=>{setDecision(label);setOthers(false)};
 // Any other decision is written in one's own words, the most used of all; the rest of the names are a press away.
 const listed=more.some(x=>x.label===decision),other=()=>{if(listed)setOthers(true);else setDecision(OTHER)};
 // What a choice opens is brought into sight on a small phone.
 useEffect(()=>{if(comes&&!next)foot.current?.scrollIntoView({block:'nearest',behavior:'smooth'})},[comes,next]);
 async function add(files:FileList|null){if(!files?.length)return;setBusy('photo');
  for(const f of Array.from(files).slice(0,8)){try{const blob=await shrinkPhoto(f);setPhotos(x=>[...x,{blob,url:URL.createObjectURL(blob)}])}catch(e){toast.error((e as Error).message)}}setBusy('')}
 const drop=(x:Photo)=>{URL.revokeObjectURL(x.url);setPhotos(l=>l.filter(y=>y!==x))};
 async function save(){
  if(needs){toast.error(needs+'.');return}
  if(!saved){setBusy('save');try{await onSave({decision,details:details.trim(),next:comes?next:'',time:comes?time:''})}catch(e){toast.error((e as Error).message,{duration:9000});setBusy('');return}setSaved(true)}
  // The result is in the case by now: a photo that does not go up says so, and is tried again by itself.
  const left=photos.filter(x=>!sent.includes(x.url));
  if(left.length&&m.c){setBusy('photo');
   try{const before=(await sittingPapers(m.c.id)).filter(f=>f.docDate===m.date).length;let n=before;
    for(const x of left){await saveSittingPaper(m.c.id,m.date,x.blob,++n);setSent(l=>[...l,x.url])}
    toast.success(photos.length===1?'حُفظت صورة الورقة مع مستندات القضية':'حُفظت صور الورقة مع مستندات القضية')}
   catch(e){setBusy('');toast.error((paper?'':'سُجّلت النتيجة، و')+'لم تُحفظ الصورة: '+(e as Error).message,{duration:9000});return}}
  onClose();
 }
 // Drawn down by its handle, like any sheet of a phone.
 const from=useRef(0),sheet=useRef<HTMLDivElement>(null);
 const grab=(e:PointerEvent<HTMLButtonElement>)=>{from.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)};
 const drag=(e:PointerEvent<HTMLButtonElement>)=>{if(!e.currentTarget.hasPointerCapture(e.pointerId)||!sheet.current)return;sheet.current.style.translate=`0 ${Math.max(0,e.clientY-from.current)}px`};
 const let_go=(e:PointerEvent<HTMLButtonElement>)=>{const far=e.clientY-from.current;if(far>90)close();else if(sheet.current)sheet.current.style.translate=''};
 const seat=card.seat,where=[houseName(seat),seat.floor&&'الدور '+seat.floor,seat.office&&'مكتب '+seat.office].filter(Boolean).join('، '),short=(l:string)=>l==='تأجيل للاطلاع والرد'?'للاطلاع والرد':l;
 const pill=(label:string,on:boolean,press:()=>void,text=short(label))=><button key={label} type="button" className={on?'on':''} aria-pressed={on} disabled={!!busy} onClick={press}>{text}</button>;
 const words=d?.judgment?'منطوق الحكم':decision===OTHER?'اكتب القرار':'تفاصيل',textBox=<textarea aria-label={words} placeholder={words+(decision===OTHER?'':' (اختياري)')} rows={2} maxLength={1500} value={details} disabled={!!busy} onChange={e=>setDetails(e.target.value)}/>;
 return <Dialog.Root open onOpenChange={v=>{if(!v)close()}}><Dialog.Portal><Dialog.Overlay className={'cd-veil '+shade}/>
  <Dialog.Content ref={sheet} className={'cd-sheet '+dress} dir="rtl" aria-describedby={undefined} onOpenAutoFocus={e=>{e.preventDefault();sheet.current?.focus()}}>
   <button type="button" className="cd-grab" aria-label="إغلاق" onClick={close} onPointerDown={grab} onPointerMove={drag} onPointerUp={let_go} onPointerCancel={let_go}/>
   <div className="cd-body">
    <Dialog.Title className="cd-name">{card.client||card.opponent||'قضية'} <span>· {card.code}</span></Dialog.Title>
    <p className="cd-where">{[card.opponent&&'ضد '+card.opponent,where].filter(Boolean).join(' · ')}</p>
    {!saved&&<><h3 id="cd-d">قرار الجلسة</h3>
     <div className="cd-pick" role="group" aria-labelledby="cd-d">{first.map(x=>pill(x.label,decision===x.label,()=>choose(x.label)))}
      {pill('قرار آخر…',listed||decision===OTHER,other,listed?decision:'قرار آخر…')}</div>
     {(decision===OTHER||others||d?.next==='none')&&<div className="cd-others">{(decision===OTHER||d?.next==='none')&&textBox}
      {more.length>0&&(others?<div className="cd-few" role="group" aria-label="قرارات أخرى">{more.map(x=>pill(x.label,decision===x.label,()=>choose(x.label)))}</div>
       :decision===OTHER&&<button type="button" className="cd-link" disabled={!!busy} onClick={()=>setOthers(true)}>أو اختر من باقي القرارات</button>)}</div>}
     {comes&&<><h3 id="cd-n">{d!.next==='judgment'?'موعد النطق بالحكم':d!.experts?'الجلسة القادمة أمام الخبراء':'الجلسة القادمة'}</h3>
      <div className="cd-pick three" role="group" aria-labelledby="cd-n">{days.map(x=><button key={x.date} type="button" className={next===x.date?'on':''} aria-pressed={next===x.date} aria-label={formatDate(x.date)+' '+x.words} disabled={!!busy} onClick={()=>{setNext(x.date);setPick(false)}}>{shortDay(x.date)}<small>{x.words}</small></button>)}</div>
      <div className="cd-more">{pick||(next&&!days.some(x=>x.date===next))?<CompactDate label="تاريخ آخر" value={next} disabled={!!busy} onChange={setNext}/>:<button type="button" disabled={!!busy} onClick={()=>{setPick(true);if(days.some(x=>x.date===next))setNext('')}}>تاريخ آخر</button>}
       {!extra&&<button type="button" disabled={!!busy} onClick={()=>setExtra(true)}>{time?`الساعة ${hourOf(time)} وتفاصيل`:'الساعة وتفاصيل'}</button>}</div>
      {next&&offDay(next)&&<p className="cd-warn" role="status">{offDay(next)}</p>}
      {extra&&<div className="cd-extra"><label>الساعة<input type="time" value={time} disabled={!!busy} onChange={e=>setTime(e.target.value)}/></label>{decision!==OTHER&&textBox}</div>}</>}</>}
    {saved&&!paper&&<p className="cd-kept" role="status"><Check size={18}/> سُجّلت النتيجة. بقيت صورة الورقة.</p>}
    {to==='case'&&m.c&&<><h3>صورة الورقة {!saved&&<small>(اختياري)</small>}</h3>
     <div className="cd-photos">{photos.map((x,i)=><span key={x.url}><img src={x.url} alt={'صورة '+(i+1)}/>{!sent.includes(x.url)&&<button type="button" aria-label={'حذف الصورة '+(i+1)} disabled={!!busy} onClick={()=>drop(x)}><X size={13}/></button>}</span>)}
      <label className={photos.length?'':'wide'}><Camera size={21} aria-hidden/> {photos.length?'أضف أخرى':'صوّر الورقة'}<input type="file" accept="image/*" capture="environment" aria-label="تصوير الورقة" disabled={!!busy} onChange={e=>{void add(e.target.files);e.target.value=''}}/></label>
      <label className="from"><Images size={19} aria-hidden/> {!photos.length&&'من الصور'}<input type="file" accept="image/*" multiple aria-label="اختيار من صور الهاتف" disabled={!!busy} onChange={e=>{void add(e.target.files);e.target.value=''}}/></label></div></>}
    {to==='report'&&<p className="cd-note">تُكتب في تقريرك اليوم، وتصل إلى القضية عند إرساله.</p>}
   </div>
   <div className="cd-foot" ref={foot}>{!saved&&decision&&needs&&<small role="status">{needs}</small>}
    <button type="button" className="cd-save" disabled={!!busy||(!decision&&!saved)||(saved&&!photos.length)} onClick={()=>void save()}>{busy?<><LoaderCircle className="spin" size={19}/> {busy==='photo'?saved||paper?'جارٍ رفع الصورة…':'جارٍ تجهيز الصورة…':'جارٍ الحفظ…'}</>:saved?'حفظ الصورة':to==='report'?'حفظ في التقرير':'حفظ في القضية'}</button></div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
const hourOf=(t:string)=>{const [h,m]=t.split(':').map(Number);return Number.isFinite(h)?clockOf(h*60+(m||0)):t};
