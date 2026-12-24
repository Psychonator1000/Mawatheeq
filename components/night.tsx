import {useEffect,useState} from 'react';
import {ArrowUpLeft,CalendarRange,Eye,Sunrise,TriangleAlert,X} from 'lucide-react';
import {toast} from 'sonner';
import {formatDate} from '@/lib/domain';
import {nightRequest,readable,type LookItem,type NightHome,type NightState,type NightWeek} from '@/lib/night';
import {EditorDialog} from './departments/shared';
import {Empty} from './shared';

/** What the assistant wrote, as plain text, a line at a time. */
export function Written({text}:{text:string}){return <div className="night-text">{readable(text).split('\n').map((l,i)=><p key={i} dir="auto">{l}</p>)}</div>}

/** «صباح اليوم»: today's sittings and what each still needs, the appeal dates near, and the open tasks; in the assistant's words when it has written them, and as a list either way. */
export function MorningCard({onOpen,onLook,wordsOnly=false}:{onOpen:(id:string)=>void;onLook?:()=>void;/** On «مهام اليوم», whose own list already has the lines. */wordsOnly?:boolean}){
 const [home,setHome]=useState<NightHome|null>(null),[week,setWeek]=useState(false);
 useEffect(()=>{let live=true,at=0;const load=()=>{at=Date.now();nightRequest<NightHome>('home').then(h=>{if(live)setHome(h)},()=>{})};load();
  // Back on the page after a while: the day may have moved on.
  const back=()=>{if(document.visibilityState==='visible'&&Date.now()-at>300000)load()};document.addEventListener('visibilitychange',back);return()=>{live=false;document.removeEventListener('visibilitychange',back)}},[]);
 const d=home?.day;if(!home||!d)return null;
 if(wordsOnly)return home.text?<section className="panel night-card words" aria-label="صباح اليوم"><Written text={home.text}/></section>:null;
 const n=d.sittingsTotal+d.deadlinesTotal+d.tasksTotal,look=onLook?home.look||0:0;
 if(!n&&!home.week&&!look)return null;
 const more=(total:number,shown:number)=>total>shown&&<li className="muted">و{total-shown} غيرها</li>;
 return <section className="panel night-card" aria-label="صباح اليوم">
  <div className="panel-head"><h2><Sunrise size={16} aria-hidden/> {d.office?'يوم المكتب':'يومك'}</h2><div className="actions">
   {look>0&&<button type="button" className="btn" onClick={onLook}><TriangleAlert size={14}/> يستحق نظرة ({look})</button>}
   {home.week&&<button type="button" className="btn" onClick={()=>setWeek(true)}><CalendarRange size={14}/> تقرير الأسبوع</button>}</div></div>
  <div className="panel-body">{home.text&&<Written text={home.text}/>}
   {n===0?<p className="muted">لا جلسات ولا مواعيد طعن قريبة ولا مهام مستحقة اليوم.</p>:<div className="night-day">
    {d.sittings.length>0&&<div><h3>جلسات اليوم <b>{d.sittingsTotal}</b></h3><ul>{d.sittings.map(s=><li key={s.id}><button type="button" onClick={()=>onOpen(s.id)}><b>{s.code||'—'}</b> <span>{[s.time,s.opponent,s.court].filter(Boolean).join(' · ')}</span>{s.last&&<small>آخر قرار: {s.last}</small>}</button></li>)}{more(d.sittingsTotal,d.sittings.length)}</ul></div>}
    {d.deadlines.length>0&&<div><h3>مواعيد طعن خلال أسبوع <b>{d.deadlinesTotal}</b></h3><ul>{d.deadlines.map(s=><li key={s.id}><button type="button" onClick={()=>onOpen(s.id)}><b>{s.code||'—'}</b> <span>{[s.due&&'آخر يوم '+formatDate(s.due),s.opponent].filter(Boolean).join(' · ')}</span></button></li>)}{more(d.deadlinesTotal,d.deadlines.length)}</ul></div>}
    {d.tasks.length>0&&<div><h3>مهام مستحقة <b>{d.tasksTotal}</b></h3><ul>{d.tasks.map((t,i)=><li key={i}><span className="night-task">{t.title}{t.due&&t.due<d.day&&<small>متأخرة منذ {formatDate(t.due)}</small>}</span></li>)}{more(d.tasksTotal,d.tasks.length)}</ul></div>}</div>}
  </div>{week&&home.week&&<WeekReport week={home.week} onClose={()=>setWeek(false)}/>}</section>;
}

function WeekReport({week,onClose}:{week:NightWeek;onClose:()=>void}){
 const n=week.numbers,rows:[string,number,number?][]=[['أحكام صدرت',n.rulings,n.before.rulings],['لصالحنا',n.won,n.before.won],['غير صالحنا',n.lost,n.before.lost],['جلسات',n.sittings,n.before.sittings],['منها أُجّلت',n.postponed,n.before.postponed],['لم تُسجَّل نتيجتها',n.noResult,n.before.noResult],
  ['قضايا جديدة',n.newCases,n.before.newCases],['مهام أُنجزت',n.tasksDone,n.before.tasksDone],['مهام متأخرة الآن',n.tasksLate],['مواعيد طعن الأسبوع القادم',n.deadlinesNext],['متداولة لم تُحدَّث منذ 60 يوماً',n.untouched]];
 return <EditorDialog title="تقرير الأسبوع" description={`من ${formatDate(n.from)} إلى ${formatDate(n.to)}. الأعداد محسوبة من السجلات.`} busy={false} onClose={onClose}>
  <Written text={week.text}/><table className="night-week"><thead><tr><th scope="col">البند</th><th scope="col">هذا الأسبوع</th><th scope="col">السابق</th></tr></thead><tbody>{rows.map(([l,a,b])=><tr key={l}><th scope="row">{l}</th><td>{a}</td><td>{b??'—'}</td></tr>)}</tbody></table>
  {n.byLawyer.length>0&&<p className="muted">الجلسات حسب المحامي: {n.byLawyer.map(x=>`${x.name} ${x.sittings}`).join('، ')}</p>}</EditorDialog>;
}

/** «يستحق نظرة»: rulings that read against their recorded result, and dates that cannot be right. A person decides. */
export function WorthLook({onOpen,canEdit}:{onOpen:(id:string)=>void;canEdit:boolean}){
 const [rows,setRows]=useState<LookItem[]|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;nightRequest<LookItem[]>('look').then(r=>{if(live)setRows(r)},e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[]);
 const fine=(r:LookItem)=>{nightRequest('dismiss',{key:r.key}).then(()=>{setRows(x=>x&&x.filter(y=>y.key!==r.key));toast.success('أُزيلت من القائمة')},e=>toast.error((e as Error).message))};
 return <section className="panel desk-panel"><div className="panel-head"><p className="panel-note">يقارن المساعد كل حكم بنتيجته المسجلة وتواريخ الملف ببعضها. لا يغير شيئاً: افتح القضية وصحح، أو اضغط «ليس خطأ».</p></div><div className="panel-body">
  {error?<p role="alert" className="notice">{error}</p>:!rows?<p role="status">جارٍ التحميل…</p>:!rows.length?<Empty title="لا شيء يستحق نظرة الآن" text="تُحدَّث القائمة وحدها عندما يعمل جهاز المساعد."/>:
  <ul className="night-list look" aria-label="يستحق نظرة">{rows.map(r=><li key={r.key}><div><b>{r.code||'—'}</b> <span>{[r.client,r.opponent&&'ضد '+r.opponent].filter(Boolean).join(' ')}</span><strong><TriangleAlert size={13} aria-hidden/> {r.why}{r.date?' · '+formatDate(r.date):''}</strong>{r.quote&&<small>من المنطوق: «{r.quote}»</small>}</div>
   <span className="actions">{canEdit&&<button type="button" className="btn" onClick={()=>fine(r)}><X size={14}/> ليس خطأ</button>}<button type="button" className="btn" onClick={()=>onOpen(r.id)}><ArrowUpLeft size={15}/> فتح القضية</button></span></li>)}</ul>}</div></section>;
}

/** Under «جهاز المساعد», for those who run the office: whether it works by itself, and how far it is. */
export function NightSwitch(){
 const [s,setS]=useState<NightState|null>(null);
 useEffect(()=>{let live=true;nightRequest<NightState>('state').then(r=>{if(live)setS(r)},()=>{});return()=>{live=false}},[]);
 if(!s)return null;
 return <p className="night-switch"><Eye size={13} aria-hidden/> العمل الذاتي: {s.running?'يعمل':'متوقف'} · ملخصات {s.stories} من {s.cases} · {s.today} خلال 24 ساعة <button type="button" onClick={()=>nightRequest<NightState>('set',{running:!s.running}).then(setS,e=>toast.error((e as Error).message))}>{s.running?'إيقاف':'تشغيل'}</button></p>;
}
