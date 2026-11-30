'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Lightbulb,LoaderCircle,Send,Trash2,X,ArrowUpLeft,Copy,KeyRound} from 'lucide-react';
import {toast} from 'sonner';
import {assistantRequest} from '@/lib/local-auth';
import {copyText} from '@/lib/polyfills';
import {useAssistantSlot} from './chat-slot';
import {VIEW_ITEMS} from '@/lib/view-map';
import {caseFiltersHash,EXTRA_FIELDS} from '@/lib/case-browse';
import {todayISO} from '@/lib/domain';

type Message={role:'user'|'assistant';text:string;open?:Open|null;at?:string};
type Open={page:string;filters?:Record<string,string>};
type Station={id:string;name:string;version?:string;lastSeen?:string;online:boolean};
type State={online:boolean;canManage:boolean;messages:Message[];stations:Station[]};

/** Ready-made requests (owner, 30 November 2026: «preset questions / requests for ease of use though leave free typing as is»). */
const PRESETS=['ما جلساتي اليوم وغداً؟','لخّص القضية رقم …','ما القضايا التي انتهت مهلة الطعن فيها؟','افتح قضايا الخبراء التي لها جلسة هذا الأسبوع','كيف أسجّل جلسة في تقريري اليومي؟','ما الذي ينقص ملفات التحصيل؟'];

// What the assistant may open: the pages of the cases workspace, and the register's filters (lib/case-browse.ts).
const PAGES=VIEW_ITEMS.filter(v=>v.kind==='page').map(v=>({page:v.id.replace(/^page:/,''),label:v.label}));
const FILTERS={cases:{search:'بحث نصي',code:'الكود',opponent:'الخصم',year:'سنة الحكم YYYY',month:'شهر الحكم MM',category:'execution|insurance|telecom',
 ...Object.fromEntries(EXTRA_FIELDS.map(f=>[f.key,f.label+(f.names?' ('+Object.keys(f.names).join('|')+')':'')])),from:'تاريخ الحكم من YYYY-MM-DD',to:'إلى YYYY-MM-DD',subject:'الموضوع'}};

/** The page an answer asks to open, by the person's own screen and rights. */
export function openTarget(o:Open){
 const page=String(o.page||'').replace(/^page:/,'');
 if(!PAGES.some(p=>p.page===page))return false;
 location.hash=page==='cases'?caseFiltersHash({...(o.filters||{})}):'#'+page;
 return true;
}

/**
 * «المساعد» (owner, 30 November 2026): questions about the office's cases and files and about the app, summaries, and
 * pages opened with their filters. It reads only what the person asking may see, sent with each question, and changes
 * nothing. One conversation a person, the same on every computer.
 */
export default function Assistant(){
 const slot=useAssistantSlot();
 const [open,setOpen]=useState(false),[state,setState]=useState<State|null>(null),[text,setText]=useState(''),[busy,setBusy]=useState(false),[made,setMade]=useState<{name:string;code:string}|null>(null);
 const list=useRef<HTMLDivElement>(null);
 const load=useCallback(async()=>{try{setState(await assistantRequest<State>('state'))}catch{/* not installed yet */}},[]);
 useEffect(()=>{if(!open)return;const t=setInterval(()=>{if(!document.hidden&&!busy)void load()},20000);return()=>clearInterval(t)},[open,busy,load]);
 useEffect(()=>{list.current?.scrollTo({top:list.current.scrollHeight})},[state?.messages.length,busy]);
 async function ask(q:string){
  const question=q.trim();if(!question||busy)return;
  setBusy(true);setText('');
  setState(s=>s&&{...s,messages:[...s.messages,{role:'user',text:question}]});
  try{
   // The facts: the cases this person may see that match the numbers or words asked about (at most three searches).
   const terms=[...new Set([...(question.match(/\d{3,12}/g)||[]),...(question.match(/(?:ضد|الخصم|الموكل)\s+([ء-ي]+(?:\s+[ء-ي]+)?)/g)||[]).map(t=>t.replace(/^(?:ضد|الخصم|الموكل)\s+/,''))])].slice(0,3);
   const cases=(await Promise.all(terms.map(t=>assistantRequest<unknown[]>('facts',{q:t}).catch(()=>[])))).flat().slice(0,12);
   const context={today:todayISO(),page:location.hash||'',pages:PAGES,filters:FILTERS,cases};
   const {id}=await assistantRequest<{id:string}>('ask',{question,context});
   for(let i=0;i<150;i++){
    await new Promise(r=>setTimeout(r,i<10?1200:2000));
    const r=await assistantRequest<{status:string;answer?:{text:string;open?:Open|null};error?:string}>('poll',{id});
    if(r.status==='done'){await load();break}
    if(r.status==='failed'){toast.error(r.error||'تعذرت الإجابة.');await load();break}
   }
  }catch(e){toast.error((e as Error).message);await load()}finally{setBusy(false)}
 }
 async function clear(){if(!window.confirm('بدء محادثة جديدة؟ تُمحى المحادثة الحالية.'))return;await assistantRequest('clear');await load()}
 async function makeStation(){
  const name=window.prompt('اسم الجهاز الذي يعمل عليه المساعد:','جهازي');if(!name)return;
  try{const r=await assistantRequest<{key:string}>('create_station',{name});
   const cfg=await (await fetch(new URL('app-config.json',document.baseURI))).json() as {supabaseUrl:string;supabasePublishableKey:string};
   setMade({name,code:btoa(JSON.stringify({url:cfg.supabaseUrl,apikey:cfg.supabasePublishableKey,key:r.key}))});await load()}
  catch(e){toast.error((e as Error).message)}
 }
 async function revoke(s:Station){if(!window.confirm(`إيقاف «${s.name}»؟`))return;await assistantRequest('revoke_station',{id:s.id});await load()}
 const button=<button type="button" className={'icon-btn assistant-btn'+(open?' on':'')} aria-label="المساعد" title="المساعد" onClick={()=>{if(!open)void load();setOpen(!open)}}><Lightbulb size={18}/></button>;
 return <>{slot&&createPortal(button,slot)}
  {open&&<aside className="assistant-panel" dir="rtl" role="dialog" aria-label="المساعد">
   <header><b>المساعد</b><span className={'tag '+(state?.online?'green':'')}>{state?state.online?'متاح':'غير متاح الآن':'…'}</span>
    <button type="button" className="icon-btn" aria-label="محادثة جديدة" title="محادثة جديدة" onClick={()=>void clear()}><Trash2 size={15}/></button>
    <button type="button" className="icon-btn" aria-label="إغلاق" onClick={()=>setOpen(false)}><X size={16}/></button></header>
   <div className="assistant-messages" ref={list}>
    {!state?.messages.length&&<p className="muted">اسأل عن قضاياك وملفاتك وجلساتك، أو اطلب ملخصاً، أو اطلب فتح صفحة بتصفية معينة. يجيب مما يحق لك رؤيته فقط، ولا يغيّر شيئاً.</p>}
    {state?.messages.map((m,i)=><div key={i} className={'assistant-msg '+m.role}><p>{m.text}</p>
     {m.open&&<button type="button" className="btn" onClick={()=>{if(!openTarget(m.open!))toast.error('لا يمكن فتح هذه الصفحة.')}}><ArrowUpLeft size={14}/> فتح {PAGES.find(p=>p.page===String(m.open!.page).replace(/^page:/,''))?.label||'الصفحة'}</button>}</div>)}
    {busy&&<p className="assistant-msg assistant" role="status"><LoaderCircle className="spin" size={14}/> يكتب…</p>}
   </div>
   <div className="assistant-presets">{PRESETS.map(p=><button key={p} type="button" className="chip" disabled={busy||!state?.online} onClick={()=>p.includes('…')?setText(p.replace('…','')):void ask(p)}>{p}</button>)}</div>
   <form className="assistant-input" onSubmit={e=>{e.preventDefault();void ask(text)}}>
    <textarea value={text} rows={2} placeholder={state?.online?'اكتب سؤالك…':'المساعد غير متاح الآن'} disabled={!state?.online} onChange={e=>setText(e.target.value)}
     onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void ask(text)}}}/>
    <button className="btn primary" disabled={busy||!text.trim()||!state?.online} aria-label="إرسال"><Send size={15}/></button></form>
   {state?.canManage&&<details className="assistant-stations"><summary>جهاز المساعد</summary>
    {state.stations.map(s=><p key={s.id}><span className={'tag '+(s.online?'green':'')}>{s.online?'متصل':'غير متصل'}</span> {s.name}{s.version?` · ${s.version}`:''} <button type="button" className="text-link" onClick={()=>void revoke(s)}>إيقاف</button></p>)}
    {made?<div className="notice"><p>رمز الربط لـ«{made.name}» (يظهر مرة واحدة). شغّل برنامج المساعد على ذلك الجهاز والصقه عند السؤال:</p>
      <button type="button" className="btn" onClick={()=>void copyText(made.code).then(()=>toast.success('نُسخ رمز الربط'))}><Copy size={14}/> نسخ رمز الربط</button></div>
     :<button type="button" className="btn" onClick={()=>void makeStation()}><KeyRound size={14}/> ربط جهاز</button>}
    <p className="muted"><a href={new URL('helper/mawatheeq-assistant.mjs',document.baseURI).href} download>تنزيل برنامج المساعد</a> · <a href={new URL('helper/start-mawatheeq-assistant.bat',document.baseURI).href} download>ملف التشغيل</a></p>
   </details>}
  </aside>}
 </>;
}
