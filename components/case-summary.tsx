import {useEffect,useState} from 'react';
import {BookOpenText,Layers,ScrollText} from 'lucide-react';
import {formatDate} from '@/lib/domain';
import {caseLaws} from '@/lib/case-laws';
import {articleName,loadLaws,type Hit} from '@/lib/law-library';
import {nightRequest,type NightCase} from '@/lib/night';
import {Written} from './night';

/** «ملخص القضية»: its story, the cases like it and the articles it may rest on, ready when the case is opened. */
export default function CaseSummary({id,revision,onOpen}:{id:string;revision:number;onOpen:(id:string)=>void}){
 const [s,setS]=useState<NightCase|null>(null),[error,setError]=useState(''),[laws,setLaws]=useState<Hit[]|null>(null);
 useEffect(()=>{let live=true;nightRequest<NightCase>('case',{id}).then(r=>{if(!live)return;setS(r);if(!r.hidden)loadLaws().then(b=>{if(live)setLaws(caseLaws(b,r.case,5))},()=>{if(live)setLaws([])})},e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[id,revision]);
 if(error)return <p className="notice" role="alert">{error}</p>;if(!s)return <p role="status">جارٍ التحميل…</p>;
 if(s.hidden)return <p className="notice">الملخص غير متاح لحسابك.</p>;
 return <><section className="tab-card"><header><span className="tab-card-icon"><ScrollText aria-hidden/></span><div><h3>القضية باختصار</h3><small>{s.text?`كتبه المساعد من سجل القضية${s.at?' في '+formatDate(s.at.slice(0,10)):''}. المرجع هو السجل نفسه.`:'يكتبه المساعد وحده من سجل القضية.'}</small></div></header>
   <div>{s.text?<><Written text={s.text}/>{!s.fresh&&<p className="muted">تغيرت القضية بعد كتابته، ويُحدَّث وحده.</p>}</>:<p className="muted">لم يُكتب بعد. يُكتب وحده عندما يعمل جهاز المساعد، والقضايا ذات الجلسات القادمة أولاً.</p>}</div></section>
  <section className="tab-card"><header><span className="tab-card-icon"><Layers aria-hidden/></span><div><h3>قضايا مشابهة</h3><small>من موضوع النزاع، وما عُرفت نتيجته أولاً.</small></div></header>
   <div>{s.similar.length?<ul className="night-list">{s.similar.map(x=><li key={x.id}><button type="button" onClick={()=>onOpen(x.id)}><b>{x.code||'—'}</b> <span>{[x.client,x.opponent&&'ضد '+x.opponent].filter(Boolean).join(' ')}</span>{x.outcome&&x.outcome!=='غير محدد'&&<i className={'tag '+(x.outcome==='لصالحنا'?'green':x.outcome==='غير صالحنا'?'red':'')}>{x.outcome}</i>}<small>{[x.topic,x.ruling].filter(Boolean).join(' · ')}</small></button></li>)}</ul>:<p className="muted">لا قضايا مشابهة حتى الآن. تزيد كلما كُتبت ملخصات القضايا.</p>}</div></section>
  <section className="tab-card"><header><span className="tab-card-icon"><BookOpenText aria-hidden/></span><div><h3>مواد قد تتصل بها</h3><small>من موضوع القضية وما حُكم به فيها. ما استندت إليه المحكمة في الحكم نفسه.</small></div></header>
   <div>{!laws?<p role="status" className="muted">جارٍ فتح القوانين…</p>:laws.length?<div className="night-laws">{laws.map(h=><details key={h.law.id+h.article.k}><summary><b>{articleName(h.article)}</b> {h.law.short}</summary>{h.article.p.map((t,i)=><p key={i}>{t}</p>)}</details>)}</div>:<p className="muted">لا مواد واضحة من موضوع القضية المسجل.</p>}</div></section></>;
}
