'use client';
import {useEffect,useState} from 'react';
import {useKeptState} from '@/lib/kept-state';
import {Plus,Printer,LogOut,Pencil,Trash2,ChevronRight,ChevronLeft,CalendarCheck,UserCheck,CheckCheck,UserX,X} from 'lucide-react';
import {toast} from 'sonner';
import {receptionRequest} from '@/lib/local-auth';
import type {Permissions} from '@/lib/permissions';
import {todayISO,formatDate} from '@/lib/domain';
import {Field,DateField,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import PageNavigation from '../page-navigation';
import {PulseStrip,PulseTile} from '../pulse';
import {EditorDialog,StatusMessage} from './shared';
import Consultations from './consultations';
import {DeskTitle,useDeskPages} from '../desk/frame';
import {useRoomy} from '@/lib/use-look';

type Person={id:string;name:string};
type Visit={id:string;day:string;name:string;phone:string;host_id:string|null;host_name:string;host?:string;purpose:string;time_in:string;time_out:string;notes:string;booking_id:string|null;revision:number};
type Booking={id:string;advisor_id:string;advisor?:string;day:string;start_time:string;minutes:number;client_name:string;phone:string;purpose:string;status:Status;notes:string;revision:number};
type Tab='moves'|'bookings'|'consult'|'report';
type Status='booked'|'arrived'|'done'|'cancelled'|'noshow';
type Day={date:string;canEdit:boolean;visits:Visit[];bookings:Booking[];advisors:Person[];people:Person[]};
const STATUS:Record<Status,[string,string]>={booked:['محجوز','blue'],arrived:['وصل','amber'],done:['انتهى','green'],cancelled:['أُلغي','grey'],noshow:['لم يحضر','red']};
const PER_PAGE=15,MINUTES=[15,30,45,60,90,120];
const now=()=>new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Kuwait'}).format(new Date());
const shift=(d:string,n:number)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
const endOf=(t:string,m:number)=>{const [h,mi]=t.split(':').map(Number),e=h*60+mi+m;return `${String(Math.floor(e/60)%24).padStart(2,'0')}:${String(e%60).padStart(2,'0')}`};
const blankVisit=(day:string):Visit=>({id:'',day,name:'',phone:'',host_id:null,host_name:'',purpose:'',time_in:now(),time_out:'',notes:'',booking_id:null,revision:0});
const blankBooking=(day:string):Booking=>({id:'',advisor_id:'',day,start_time:'',minutes:30,client_name:'',phone:'',purpose:'',status:'booked',notes:'',revision:0});
const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));

/**
 * «الاستقبال» (owner, 30 November 2026: «all they do is report "daily movements" and reservations with the advisors»):
 * the day's movements (who came, their phone, whom they came for and why, in and out) and the bookings with the office's
 * advisors and lawyers, one at a time each. A booking marked «وصل» is written in the day's movements by itself, and
 * «انتهى» writes the time out.
 */
export default function Reception({access}:{access:Permissions}){
 const [tab,setTab]=useKeptState<Tab>('reception-tab','moves'),[date,setDate]=useState(todayISO()),[day,setDay]=useState<Day|null>(null),[error,setError]=useState('');
 const [visit,setVisit]=useState<Visit|null>(null),[booking,setBooking]=useState<Booking|null>(null),[busy,setBusy]=useState(false),[page,setPage]=useState(1),[filter,setFilter]=useState(''),[advisor,setAdvisor]=useState('');
 const roomy=useRoomy(),[saved,setSaved]=useState(0);
 const [version,setVersion]=useState(0),load=async()=>{setVersion(v=>v+1)};
 useEffect(()=>{let live=true;receptionRequest<Day>('day',{date}).then(d=>{if(live){setDay(d);setError('')}}).catch(e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[date,version]);
 const edit=!!day?.canEdit&&access.canEdit;
 async function saveVisit(v:Visit){setBusy(true);try{await receptionRequest('save_visit',{visit:{...v,day:v.day||date}});setVisit(null);setSaved(n=>n+1);toast.success('حُفظت الحركة');await load()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function out(v:Visit){await saveVisit({...v,time_out:now()})}
 async function remove(v:Visit){if(!window.confirm(`حذف حركة «${v.name}»؟`))return;try{await receptionRequest('delete_visit',{id:v.id});await load()}catch(e){toast.error((e as Error).message)}}
 async function saveBooking(b:Booking){setBusy(true);try{await receptionRequest('save_booking',{booking:b});setBooking(null);setSaved(n=>n+1);toast.success('حُفظ الحجز');if(b.day!==date)setDate(b.day);else await load()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function setStatus(b:Booking,status:Status){if(status==='cancelled'&&!window.confirm(`إلغاء حجز «${b.client_name}»؟`))return;try{await receptionRequest('booking_status',{id:b.id,status});await load()}catch(e){toast.error((e as Error).message)}}
 function print(){
  if(!day)return;const w=window.open('','_blank');if(!w){toast.error('اسمح للمتصفح بفتح نافذة الطباعة.');return}
  const rows=day.visits.map((v,i)=>`<tr><td>${i+1}</td><td>${esc(v.time_in)}</td><td>${esc(v.time_out)}</td><td>${esc(v.name)}</td><td dir="ltr">${esc(v.phone)}</td><td>${esc(v.host||v.host_name||'')}</td><td>${esc(v.purpose)}</td><td>${esc(v.notes)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>الحركة اليومية ${esc(formatDate(date))}</title><style>body{font-family:system-ui,'Segoe UI',Tahoma,sans-serif;margin:24px}h1{font-size:18px;margin:0 0 4px}p{margin:0 0 12px;color:#555}table{width:100%;border-collapse:collapse;font-size:12.5px}th,td{border:1px solid #999;padding:5px 6px;text-align:start;vertical-align:top}th{background:#eee}</style></head><body><h1>الحركة اليومية للاستقبال</h1><p>${esc(formatDate(date))} · ${day.visits.length} حركة</p><table><thead><tr><th>#</th><th>دخول</th><th>خروج</th><th>الاسم</th><th>الهاتف</th><th>لمن</th><th>الغرض</th><th>ملاحظات</th></tr></thead><tbody>${rows||'<tr><td colspan="8">لا حركة في هذا اليوم.</td></tr>'}</tbody></table></body></html>`);
  w.document.close();w.focus();w.print();
 }
 const visits=(day?.visits||[]).filter(v=>!filter||(filter==='in'?!v.time_out:filter==='out'?!!v.time_out:filter==='booked'?!!v.booking_id:true));
 const bookings=(day?.bookings||[]).filter(b=>(!advisor||b.advisor_id===advisor)&&(!filter||b.status===filter));
 const list=tab==='moves'?visits:bookings,pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages);
 const pick=(t:Tab)=>{setTab(t);setFilter('');setPage(1)};
 const inside=(day?.visits||[]).filter(v=>!v.time_out).length,live=(day?.bookings||[]).filter(b=>b.status!=='cancelled');
 const chip=(t:Tab,label:string,n?:number)=><button className={'work-chip'+(tab===t?' on':'')} aria-pressed={tab===t} onClick={()=>pick(t)}>{label}{n!==undefined&&<b>{n}</b>}</button>;
 const desk=useDeskPages({here:tab,go:id=>pick(id as Tab),counts:day?{moves:{n:day.visits.length},bookings:{n:live.length}}:{}});
 const chips=!desk&&<div className="work-chips" role="group" aria-label="سجلات الاستقبال">{chip('moves','الحركة اليومية',day?.visits.length)}{chip('bookings','الحجوزات',day?live.length:undefined)}{chip('consult','سجل الاستشارات')}{chip('report','تقرير الاستشارات')}</div>;
 if(tab==='consult'||tab==='report')return <div className="work-desk-grid solo"><Consultations access={access} view={tab} chips={chips} desk={desk}/></div>;
 // At the front desk the next visitor is already at the counter: in the new look the form stays open beside the day's list,
 // ready for a name, and goes back to empty once saved. A line's pencil brings that line into it.
 const beside=desk&&edit&&roomy;
 const side=beside&&day&&<aside className="dk-side" aria-label={tab==='moves'?'حركة':'حجز'}>{tab==='moves'
  ?<><h2>{visit?.id?'تعديل حركة':'حركة جديدة'}</h2><VisitForm key={visit?.id||'new'+saved+date} value={visit||blankVisit(date)} people={day.people} busy={busy} onSave={v=>void saveVisit(v)} onClose={visit?.id?()=>setVisit(null):undefined}/></>
  :<><h2>{booking?.id?'تعديل حجز':'حجز جديد'}</h2><BookingForm key={booking?.id||'new'+saved+date} value={booking||blankBooking(date)} advisors={day.advisors} busy={busy} onSave={b=>void saveBooking(b)} onClose={booking?.id?()=>setBooking(null):undefined}/></>}</aside>;
 return <div className={'work-desk-grid'+(beside?' dk-split':' solo')}>{side}
  <section className="panel work-desk reception-desk">
   <div className="work-desk-head"><DeskTitle desk={desk} classic="الاستقبال" title={tab==='moves'?'الحركة اليومية':'الحجوزات'} count={day?list.length:undefined}/>
    {chips}
    <div className="actions">
     <button className="icon-btn" aria-label="اليوم السابق" title="اليوم السابق" onClick={()=>{setDate(shift(date,-1));setPage(1)}}><ChevronRight size={16}/></button>
     <DateField label="اليوم" value={date} onChange={v=>{if(v){setDate(v);setPage(1)}}}/>
     <button className="icon-btn" aria-label="اليوم التالي" title="اليوم التالي" onClick={()=>{setDate(shift(date,1));setPage(1)}}><ChevronLeft size={16}/></button>
     {date!==todayISO()&&<button className="btn" onClick={()=>{setDate(todayISO());setPage(1)}}>اليوم</button>}
     {tab==='moves'&&access.canExport&&<button className="btn" onClick={print}><Printer size={15}/> طباعة الحركة اليومية</button>}
     {edit&&!beside&&(tab==='moves'?<button className="btn primary" onClick={()=>setVisit(blankVisit(date))}><Plus size={15}/> حركة جديدة</button>:<button className="btn primary" onClick={()=>setBooking(blankBooking(date))}><Plus size={15}/> حجز جديد</button>)}
    </div></div>
   {day&&<PulseStrip label="ملخص الاستقبال">
    {tab==='moves'?<PulseTile title="الحركة اليومية" value={day.visits.length} sub={'حركة · '+formatDate(date)} parts={[
      {label:'في المكتب الآن',value:inside,tone:'amber',on:filter==='in',onClick:()=>{setFilter(filter==='in'?'':'in');setPage(1)}},
      {label:'خرج',value:day.visits.length-inside,tone:'green',on:filter==='out',onClick:()=>{setFilter(filter==='out'?'':'out');setPage(1)}},
      {label:'بموعد محجوز',value:day.visits.filter(v=>v.booking_id).length,tone:'blue',on:filter==='booked',onClick:()=>{setFilter(filter==='booked'?'':'booked');setPage(1)}}]}/>
    :<PulseTile title="الحجوزات" value={live.length} sub={'موعد · '+formatDate(date)} parts={(Object.keys(STATUS) as Status[]).map(k=>({label:STATUS[k][0],value:day.bookings.filter(b=>b.status===k).length,tone:STATUS[k][1] as 'blue',on:filter===k,onClick:()=>{setFilter(filter===k?'':k);setPage(1)}}))}/>}
    {tab==='bookings'&&<PulseTile title="المستشارون" parts={day.advisors.filter(a=>day.bookings.some(b=>b.advisor_id===a.id&&b.status!=='cancelled')).slice(0,5).map((a,i)=>({label:a.name,value:day.bookings.filter(b=>b.advisor_id===a.id&&b.status!=='cancelled').length,tone:(['brand','blue','green','amber','grey'] as const)[i],on:advisor===a.id,onClick:()=>{setAdvisor(advisor===a.id?'':a.id);setPage(1)}}))}/>}
   </PulseStrip>}
   {tab==='bookings'&&day&&<div className="work-desk-filters"><OfficeSelect label="المستشار أو المحامي" value={advisor} onChange={v=>{setAdvisor(v);setPage(1)}} empty="الكل" options={day.advisors.map(a=>[a.id,a.name])}/></div>}
   <div className="work-desk-body"><StatusMessage loading={!day&&!error} error={error}/>
    {day&&(!list.length?<Empty title={tab==='moves'?'لا حركة في هذا اليوم':'لا حجوزات في هذا اليوم'} text={tab==='moves'?'سجّل كل زائر عند دخوله، واضغط «خروج» عند مغادرته.':'احجز موعداً مع مستشار أو محامٍ؛ لا يُقبل حجزان متداخلان لنفس الشخص.'}/>
     :tab==='moves'?<ul className="story-list reception-lines" aria-label="الحركة اليومية"><li className="story-head" aria-hidden><span>الوقت</span><span>الزائر</span><span>لمن</span><span>الغرض</span><span/></li>
      {visits.slice((current-1)*PER_PAGE,current*PER_PAGE).map(v=><li key={v.id}><div className={'story-row e-'+(v.time_out?'green':'amber')}>
       <span className="story-num">{v.time_in||'—'}{' – '}{v.time_out||'…'}</span>
       <span><b>{v.name}</b>{v.phone&&<small dir="ltr"> {v.phone}</small>}</span>
       <span>{v.host||v.host_name||'—'}{v.booking_id&&<span className="tag blue"> بموعد</span>}</span>
       <span className="line-story">{[v.purpose,v.notes].filter(Boolean).join(' · ')||'—'}</span>
       <span className="actions">{edit&&!v.time_out&&<button className="btn" onClick={()=>void out(v)}><LogOut size={14}/> خروج</button>}
        {edit&&<button className="icon-btn" aria-label={'تعديل '+v.name} onClick={()=>setVisit(v)}><Pencil size={14}/></button>}
        {edit&&<button className="icon-btn" aria-label={'حذف '+v.name} onClick={()=>void remove(v)}><Trash2 size={14}/></button>}</span></div></li>)}</ul>
     :<ul className="story-list reception-lines" aria-label="الحجوزات"><li className="story-head" aria-hidden><span>الوقت</span><span>العميل</span><span>المستشار</span><span>الغرض</span><span/></li>
      {bookings.slice((current-1)*PER_PAGE,current*PER_PAGE).map(b=>{const [label,tone]=STATUS[b.status];return <li key={b.id}><div className={'story-row e-'+tone}>
       <span className="story-num">{b.start_time}{' – '}{endOf(b.start_time,b.minutes)}</span>
       <span><b>{b.client_name}</b>{b.phone&&<small dir="ltr"> {b.phone}</small>}</span>
       <span>{b.advisor}</span>
       <span className="line-story"><span className={'tag '+tone}>{label}</span> {b.purpose}</span>
       <span className="actions">{edit&&b.status==='booked'&&<><button className="btn" onClick={()=>void setStatus(b,'arrived')}><UserCheck size={14}/> وصل</button><button className="icon-btn" aria-label={'لم يحضر '+b.client_name} title="لم يحضر" onClick={()=>void setStatus(b,'noshow')}><UserX size={14}/></button></>}
        {edit&&b.status==='arrived'&&<button className="btn" onClick={()=>void setStatus(b,'done')}><CheckCheck size={14}/> انتهى</button>}
        {edit&&(b.status==='booked'||b.status==='arrived')&&<button className="icon-btn" aria-label={'تعديل '+b.client_name} onClick={()=>setBooking(b)}><Pencil size={14}/></button>}
        {edit&&b.status==='booked'&&<button className="icon-btn" aria-label={'إلغاء '+b.client_name} title="إلغاء الحجز" onClick={()=>void setStatus(b,'cancelled')}><X size={14}/></button>}
        {edit&&(b.status==='cancelled'||b.status==='noshow')&&<button className="icon-btn" aria-label={'إعادة حجز '+b.client_name} title="إعادة الحجز" onClick={()=>void setStatus(b,'booked')}><CalendarCheck size={14}/></button>}</span></div></li>})}</ul>)}
    {list.length>PER_PAGE&&<PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/>}
   </div>
  </section>
  {visit&&day&&!beside&&<VisitDialog value={visit} people={day.people} busy={busy} onSave={v=>void saveVisit(v)} onClose={()=>setVisit(null)}/>}
  {booking&&day&&!beside&&<BookingDialog value={booking} advisors={day.advisors} busy={busy} onSave={b=>void saveBooking(b)} onClose={()=>setBooking(null)}/>}
 </div>;
}

function VisitDialog({value,people,busy,onSave,onClose}:{value:Visit;people:Person[];busy:boolean;onSave:(v:Visit)=>void;onClose:()=>void}){
 return <EditorDialog title={value.id?'تعديل حركة':'حركة جديدة'} description="من دخل المكتب، ولمن جاء، ولماذا." busy={busy} onClose={onClose}><VisitForm value={value} people={people} busy={busy} onSave={onSave} onClose={onClose}/></EditorDialog>;
}
function VisitForm({value,people,busy,onSave,onClose}:{value:Visit;people:Person[];busy:boolean;onSave:(v:Visit)=>void;/** Missing where the form stays open: there is nothing to close. */onClose?:()=>void}){
 const [v,setV]=useState(value),set=(p:Partial<Visit>)=>setV(x=>({...x,...p}));
 // A form that stayed open since the last visitor takes the time of this one, unless a time was typed.
 const timed=()=>!onClose&&!v.id&&v.time_in===value.time_in?{...v,time_in:now()}:v;
 return <form className="office-form" onSubmit={e=>{e.preventDefault();if(!v.name.trim()){toast.error('اكتب اسم الزائر.');return}onSave(timed())}}><div className="form-grid">
   <Field label="اسم الزائر" value={v.name} onChange={x=>set({name:x})}/>
   <Field label="الهاتف" value={v.phone} onChange={x=>set({phone:x})}/>
   <OfficeSelect label="جاء إلى" value={v.host_id||''} onChange={x=>set({host_id:x||null})} empty="غير محدد" options={people.map(p=>[p.id,p.name])}/>
   {!v.host_id&&<Field label="أو اكتب لمن جاء" value={v.host_name} onChange={x=>set({host_name:x})} placeholder="مثلاً: قسم التحصيل"/>}
   <label className="field"><span>وقت الدخول</span><input type="time" value={v.time_in} onChange={e=>set({time_in:e.target.value})}/></label>
   <label className="field"><span>وقت الخروج</span><input type="time" value={v.time_out} onChange={e=>set({time_out:e.target.value})}/></label>
   <Field label="الغرض" value={v.purpose} onChange={x=>set({purpose:x})} wide/>
   <Field label="ملاحظات" value={v.notes} onChange={x=>set({notes:x})} wide multiline/>
  </div><div className="actions"><button className="btn primary" disabled={busy}>حفظ</button>{onClose&&<button type="button" className="btn" onClick={onClose}>إلغاء</button>}</div></form>;
}

function BookingDialog({value,advisors,busy,onSave,onClose}:{value:Booking;advisors:Person[];busy:boolean;onSave:(b:Booking)=>void;onClose:()=>void}){
 return <EditorDialog title={value.id?'تعديل حجز':'حجز جديد'} description="موعد مع مستشار أو محامٍ. لا يُقبل حجزان متداخلان لنفس الشخص." busy={busy} onClose={onClose}><BookingForm value={value} advisors={advisors} busy={busy} onSave={onSave} onClose={onClose}/></EditorDialog>;
}
function BookingForm({value,advisors,busy,onSave,onClose}:{value:Booking;advisors:Person[];busy:boolean;onSave:(b:Booking)=>void;onClose?:()=>void}){
 const [b,setB]=useState(value),set=(p:Partial<Booking>)=>setB(x=>({...x,...p}));
 return <form className="office-form" onSubmit={e=>{e.preventDefault();if(!b.advisor_id){toast.error('اختر المستشار أو المحامي.');return}if(!b.start_time){toast.error('اختر وقت الموعد.');return}if(!b.client_name.trim()){toast.error('اكتب اسم العميل.');return}onSave(b)}}><div className="form-grid">
   <OfficeSelect label="المستشار أو المحامي" value={b.advisor_id} onChange={x=>set({advisor_id:x})} empty="اختر" options={advisors.map(a=>[a.id,a.name])}/>
   <DateField label="اليوم" value={b.day} onChange={x=>set({day:x})}/>
   <label className="field"><span>الوقت</span><input type="time" value={b.start_time} onChange={e=>set({start_time:e.target.value})}/></label>
   <OfficeSelect label="المدة" value={String(b.minutes)} onChange={x=>set({minutes:Number(x)||30})} options={MINUTES.map(m=>[String(m),m<60?`${m} دقيقة`:m===60?'ساعة':m===90?'ساعة ونصف':'ساعتان'])}/>
   <Field label="اسم العميل" value={b.client_name} onChange={x=>set({client_name:x})}/>
   <Field label="الهاتف" value={b.phone} onChange={x=>set({phone:x})}/>
   <Field label="الغرض" value={b.purpose} onChange={x=>set({purpose:x})} wide/>
   <Field label="ملاحظات" value={b.notes} onChange={x=>set({notes:x})} wide multiline/>
  </div><div className="actions"><button className="btn primary" disabled={busy}>حفظ الحجز</button>{onClose&&<button type="button" className="btn" onClick={onClose}>إلغاء</button>}</div></form>;
}
