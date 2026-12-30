import {Check} from 'lucide-react';
import {type CaseRecord,type Rules,caseState,loggedJudgment,formatDate,elapsedDaysLabel} from '@/lib/domain';
import {LEVELS,LEVEL_TYPE,LEVEL_LABEL,LEVEL_TITLE,currentLevel,remandedFrom,stagesOf,type CaseStage} from '@/lib/case-stages';
import {inExecutionSince} from '@/lib/execution-track';
import {Badge} from './shared';

export type Step={label:string;value:string;note?:string;state:'done'|'current'|'next'|'todo'|'late';stage?:CaseStage};
const LEVEL_TYPES=[...Object.values(LEVEL_TYPE),'حكم ابتدائي'];
/** The case's steps through the courts and its appeal deadline in words, for the bar below and the new page's header. */
export function progressOf(c:CaseRecord,rules:Rules,asOf:string){
 const st=caseState(c,rules,asOf),stages=stagesOf(c);
 // Objections and records needing review sit outside the three levels until the case has been moved through them.
 const other=!c.stage&&!stages.length&&!LEVEL_TYPES.includes(c.type);
 const level=LEVELS.indexOf(currentLevel(c)),back=remandedFrom(c);
 const appealed=st.appeal==='تم',final=st.days===0&&!!(c.date||st.logged),late=!appealed&&!final&&st.remaining!==null&&st.remaining<0;
 const deadline=st.awaiting?'بانتظار حكم هذه الدرجة':appealed?'تم الطعن':final?'حكم نهائي':st.remaining===null?'مهلة الطعن غير معروفة':st.remaining<0?'انتهت مهلة الطعن':`متبقٍ للطعن ${st.remaining} يوم`;
 // A judgment that stands only in the log shows at its own degree, with its time.
 const logged=loggedJudgment(c,asOf),at=logged?Math.max(level,LEVELS.findIndex(l=>LEVEL_TYPE[l]===logged.type)):-1;
 const steps:Step[]=LEVELS.map((l,i)=>{const done=[...stages].reverse().find(s=>s.level===l);
  return i<level?{label:LEVEL_LABEL[l],value:done?.date?formatDate(done.date)+(done.outcome&&done.outcome!=='غير محدد'?' · '+done.outcome:''):'صدر الحكم',note:done?.caseNumber||undefined,state:'done',stage:done}
  :i===at?{label:LEVEL_LABEL[l],value:formatDate(logged!.date),note:deadline,state:late?'late':final?'done':'current'}
  :i===level&&at>level?{label:LEVEL_LABEL[l],value:c.date?formatDate(c.date):'تاريخ الحكم غير مسجل',state:'done'}
  :i===level?{label:LEVEL_LABEL[l]+(back?' (مُعادة)':''),value:c.date?formatDate(c.date):st.awaiting?'بانتظار الحكم':'تاريخ الحكم غير مسجل',note:back&&!c.date?'أُعيدت من '+LEVEL_TITLE[back.level]:st.awaiting?undefined:deadline,state:late?'late':final?'done':'current'}
  :i===level+1&&appealed?{label:LEVEL_LABEL[l],value:'تم الطعن — انقل الملف',state:'next'}
  :{label:LEVEL_LABEL[l],value:'—',state:'todo'}});
 // Execution stands after the three degrees, whichever of them the case is at («نقل إلى التنفيذ»).
 const moved=inExecutionSince(c);steps.push({label:'التنفيذ',value:moved?formatDate(moved):'—',note:moved&&c.executionStage?String(c.executionStage):undefined,state:moved?'done':'todo'});
 return {st,other,deadline,appealed,steps};
}
/** Where the case stands at a glance: first instance → appeal → cassation, the appeal deadline, and the latest procedure. Closed levels open their record. */
export default function CaseProgress({c,rules,asOf,onStage}:{c:CaseRecord;rules:Rules;asOf:string;onStage?:(id:string)=>void}){
 const {st,other,deadline,appealed,steps}=progressOf(c,rules,asOf);
 // How much of the appeal window has gone (0–100), while it is running.
 const window=!other&&st.days&&st.remaining!==null&&!appealed?Math.min(100,Math.max(0,Math.round((st.days-st.remaining)/st.days*100))):null;
 const latest=[...(c.procedures||[])].filter(p=>p.text).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
 return <section className="case-progress" aria-label="تقدم القضية">
  {other?<p className="progress-other"><b>{c.type||'نوع الحكم غير محدد'}</b>{c.date&&<> · {formatDate(c.date)}</>} · {deadline}</p>
  :<ol className="progress-steps">{steps.map((s,i)=>{const body=<><span className="step-dot" aria-hidden>{s.state==='done'?<Check size={13}/>:i+1}</span><span className="step-text"><small>{s.label}</small><b>{s.value}</b>{s.note&&<em>{s.note}</em>}</span></>;
   return <li key={s.label} className={'step '+s.state}>{s.stage&&onStage?<button type="button" className="step-open" onClick={()=>onStage(s.stage!.id)} aria-label={'فتح سجل '+s.label}>{body}</button>:body}</li>})}</ol>}
  {window!==null&&<div className={'appeal-window'+(st.remaining!==null&&st.remaining<=rules.warning?' urgent':'')} role="meter" aria-label="مهلة الطعن المنقضية" aria-valuenow={window} aria-valuemin={0} aria-valuemax={100}><i style={{width:window+'%'}}/></div>}
  <div className="progress-foot"><Badge value={st.outcome}/><Badge value={st.status}/>{c.date&&<span className="tag">منذ الحكم {elapsedDaysLabel(st.elapsed)}{st.executionRemaining!==null&&st.executionRemaining>=0?` · للتنفيذ ${st.executionRemaining} يوم`:''}</span>}
   {latest?<span className="latest-step" title={latest.text}><small>آخر إجراء{latest.date?' · '+formatDate(latest.date):''}</small>{latest.text}</span>:<span className="latest-step muted">لا توجد إجراءات مسجلة في هذه الدرجة</span>}</div>
 </section>;
}
