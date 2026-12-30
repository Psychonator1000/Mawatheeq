'use client';
import {useEffect,useState} from 'react';
import {COURTS} from '@/lib/choices';
import {ArrowUpLeft,Lock,RotateCcw,Scale,Undo2} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {type CaseRecord,formatDate,loggedJudgment,todayISO} from '@/lib/domain';
import {LEVEL_TITLE,currentLevel,nextLevel,stagesOf,canUndoMove,remandReason,remandReasonsFor,remandedFrom,REMAND_RULE,type MoveDetails,type RemandDetails} from '@/lib/case-stages';
import type {ExecutionMove} from '@/lib/execution-track';
import {Field,DateField} from './shared';
import {OfficeSelect} from './office-shared';
import Needs from './needs';

/** Close the current level and open the next one: the new level gets its own case number and court. */
export function MoveStageDialog({c,busy,onClose,onMove,onFinish}:{c:CaseRecord;busy:boolean;onClose:()=>void;onMove:(d:MoveDetails)=>void;onFinish?:(d:MoveDetails)=>void}){
 const from=currentLevel(c),to=nextLevel(c);
 const [d,setD]=useState<MoveDetails>({caseNumber:'',autoNumber:String(c.autoNumber||''),court:'',appealedBy:'',movedOn:todayISO(),note:''});
 const set=(k:keyof MoveDetails,v:string)=>setD(x=>({...x,[k]:v}));
 if(!to)return null;
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog move-stage-dialog"><DialogHeader><DialogTitle>نقل القضية إلى {LEVEL_TITLE[to]}</DialogTitle>
  <DialogDescription>النقل إلى {LEVEL_TITLE[to]} مرحلة تالية فقط: يُغلق سجل {LEVEL_TITLE[from]} كما هو الآن (لا يعدّله إلا مسؤول المكتب)، وتبدأ {LEVEL_TITLE[to]} بسجل إجراءات جديد. أما «حفظ القضية» فيُنهي القضية، ويكون فقط إذا كان الحكم لصالحنا.</DialogDescription></DialogHeader>
  <form onSubmit={e=>{e.preventDefault();if(d.appealedBy)onMove(d)}}><fieldset disabled={busy}><div className="form-grid">
   <OfficeSelect label="من طعن في الحكم؟" value={d.appealedBy} onChange={v=>set('appealedBy',v)} empty="اختر" options={[['الخصم','الخصم'],['نحن','نحن (الموكل)'],['الطرفان','طاعن ومطعون ضده']]}/>
   <DateField label="تاريخ الطعن / النقل" value={d.movedOn} onChange={v=>set('movedOn',v)}/>
   <Field label={'رقم القضية في '+LEVEL_TITLE[to]} value={d.caseNumber} onChange={v=>set('caseNumber',v)} placeholder="يمكن إضافته لاحقاً"/>
   <Field label="الرقم الآلي" value={d.autoNumber} onChange={v=>set('autoNumber',v)}/>
   <Field label="المحكمة / الدائرة" suggestions={COURTS} value={d.court} onChange={v=>set('court',v)} wide/>
   <Field label="ملاحظة النقل (اختياري)" value={d.note} onChange={v=>set('note',v)} multiline wide/>
  </div>{c.date?null:<p className="notice">لم يُسجل تاريخ حكم {LEVEL_TITLE[from]}. يمكنك النقل الآن، لكن يُفضل تسجيل الحكم أولاً ليبقى في سجل الدرجة.</p>}
  <Needs items={[!d.appealedBy&&'اختر «من طعن في الحكم؟»']}/>
  <div className="actions"><button type="submit" className="btn primary" disabled={busy||!d.appealedBy}>نقل إلى {LEVEL_TITLE[to]}</button>{onFinish&&(()=>{const ours=String(c.outcome||'').startsWith('لصالحنا');return <button type="button" className="btn" disabled={busy||!ours} title={ours?'إنهاء القضية لأن الحكم لصالحنا':'«حفظ القضية» يكون فقط إذا كان الحكم لصالحنا'} onClick={()=>onFinish(d)}>حفظ القضية</button>})()}<button type="button" className="btn" onClick={onClose}>إلغاء</button></div></fieldset></form>
 </DialogContent></Dialog>;
}

/** «نقل إلى التنفيذ»: the case goes on the execution list from a date; its degree and its judgment stay as they are. */
export function MoveToExecutionDialog({c,open,busy,onClose,onMove}:{c:CaseRecord;/** What is left of the appeal window, said before moving. */open?:string;busy:boolean;onClose:()=>void;onMove:(d:ExecutionMove)=>void}){
 const [d,setD]=useState<ExecutionMove>({movedOn:todayISO(),note:''});
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog move-stage-dialog"><DialogHeader><DialogTitle>نقل القضية إلى التنفيذ</DialogTitle>
  <DialogDescription>تدخل القضية قائمة التنفيذ من هذا التاريخ ويُكتب النقل في سجل إجراءاتها. تبقى في {LEVEL_TITLE[currentLevel(c)]} كما هي، ولا يتغير الحكم ولا نتيجته ولا الطعن.</DialogDescription></DialogHeader>
  <form onSubmit={e=>{e.preventDefault();if(d.movedOn)onMove(d)}}><fieldset disabled={busy}><div className="form-grid">
   <DateField label="تاريخ النقل" value={d.movedOn} onChange={v=>setD(x=>({...x,movedOn:v}))}/>
   <Field label="ملاحظة النقل (اختياري)" value={d.note} onChange={v=>setD(x=>({...x,note:v}))} multiline wide/>
  </div>{open&&<p className="notice">{open}</p>}
  <Needs items={[!d.movedOn&&'اختر «تاريخ النقل»']}/>
  <div className="actions"><button type="submit" className="btn primary" disabled={busy||!d.movedOn}>نقل إلى التنفيذ</button><button type="button" className="btn" onClick={onClose}>إلغاء</button></div></fieldset></form>
 </DialogContent></Dialog>;
}

/** Send the case back to first instance (إعادة إلى أول درجة): pick the reason, each shown with why it sends the case back. */
export function RemandDialog({c,busy,onClose,onRemand}:{c:CaseRecord;busy:boolean;onClose:()=>void;onRemand:(d:RemandDetails)=>void}){
 const from=currentLevel(c),reasons=remandReasonsFor(c);
 const [d,setD]=useState<RemandDetails>({reason:'',date:String(c.date||'')||todayISO(),ruling:'',caseNumber:'',autoNumber:'',court:'',note:''});
 const set=(k:keyof RemandDetails,v:string)=>setD(x=>({...x,[k]:v}));
 if(!reasons.length)return null;
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent dir="rtl" className="office-dialog move-stage-dialog"><DialogHeader><DialogTitle>إعادة القضية إلى أول درجة</DialogTitle>
  <DialogDescription>يُغلق سجل {LEVEL_TITLE[from]} بحكم الإعادة، وتُفتح أول درجة من جديد بسجل إجراءات جديد دون حكم، فتبدأ مواعيد الطعن من الحكم الجديد.</DialogDescription></DialogHeader>
  <form onSubmit={e=>{e.preventDefault();if(d.reason)onRemand(d)}}><fieldset disabled={busy}>
   <div className="remand-reasons" role="radiogroup" aria-label="سبب الإعادة">{reasons.map(r=><label key={r.id} className={'remand-reason'+(d.reason===r.id?' on':'')}><input type="radio" name="remand-reason" value={r.id} checked={d.reason===r.id} onChange={()=>set('reason',r.id)}/><span><b>{r.label}</b><small>{r.why}</small></span></label>)}</div>
   <p className="notice">{REMAND_RULE}</p>
   <div className="form-grid">
   <DateField label="تاريخ حكم الإعادة" value={d.date} onChange={v=>set('date',v)}/>
   <Field label="منطوق حكم الإعادة (اختياري)" value={d.ruling} onChange={v=>set('ruling',v)} placeholder="إلغاء الحكم وإعادة الدعوى إلى محكمة أول درجة"/>
   <Field label="رقم القضية في أول درجة" value={d.caseNumber} onChange={v=>set('caseNumber',v)} placeholder="يبقى رقمها السابق إن تُرك فارغاً"/>
   <Field label="الرقم الآلي" value={d.autoNumber} onChange={v=>set('autoNumber',v)} placeholder="يبقى السابق إن تُرك فارغاً"/>
   <Field label="المحكمة / الدائرة" suggestions={COURTS} value={d.court} onChange={v=>set('court',v)} placeholder="تبقى دائرة أول درجة إن تُركت فارغة" wide/>
   <Field label="ملاحظة (اختياري)" value={d.note} onChange={v=>set('note',v)} multiline wide/>
  </div>
  <Needs items={[!d.reason&&'اختر سبب الإعادة']}/>
  <div className="actions"><button type="submit" className="btn primary" disabled={busy||!d.reason}>إعادة إلى أول درجة</button><button type="button" className="btn" onClick={onClose}>إلغاء</button></div></fieldset></form>
 </DialogContent></Dialog>;
}

/** Every level the case has been through, newest first; closed levels are read-only records. */
export function CaseStagesTab({c,focus,canEdit,canUndo,busy,onMove,onRemand,onUndo,onOpenCurrent}:{c:CaseRecord;focus?:string;canEdit:boolean;canUndo:boolean;busy:boolean;onMove:()=>void;onRemand?:()=>void;onUndo:()=>void;onOpenCurrent:()=>void}){
 const logged=c.date?null:loggedJudgment(c);
 const stages=stagesOf(c),level=currentLevel(c),next=nextLevel(c),back=remandedFrom(c),canRemand=remandReasonsFor(c).length>0;
 useEffect(()=>{if(focus)document.getElementById('stage-'+focus)?.scrollIntoView({block:'start',behavior:'smooth'})},[focus]);
 return <div className="stage-list">
  <article className="stage-card current"><header><span className="stage-level"><Scale size={16}/> {LEVEL_TITLE[level]} <small>الدرجة الحالية</small></span>{c.caseNumber&&<b className="mono">{String(c.caseNumber)}</b>}</header>
   <dl className="stage-facts"><div><dt>المحكمة</dt><dd>{String(c.court||'')||'—'}</dd></div><div><dt>تاريخ الحكم</dt><dd>{c.date?formatDate(c.date):logged?formatDate(logged.date)+' (لم يُثبت)':'لم يصدر بعد'}</dd></div><div><dt>النتيجة</dt><dd>{c.outcome||'—'}</dd></div><div><dt>الإجراءات</dt><dd>{(c.procedures||[]).length}</dd></div></dl>
   <div className="actions"><button type="button" className="btn" onClick={onOpenCurrent}><ArrowUpLeft size={15}/> بيانات الحكم الحالي</button>{canEdit&&next&&<button type="button" className="btn primary" disabled={busy} onClick={onMove}>نقل إلى {LEVEL_TITLE[next]}</button>}{canEdit&&canRemand&&onRemand&&<button type="button" className="btn" disabled={busy} onClick={onRemand}><Undo2 size={15}/> إعادة إلى أول درجة</button>}</div>
   {back&&<p className="notice">أُعيدت القضية إلى أول درجة من {LEVEL_TITLE[back.level]}: {remandReason(back.remand)?.label}. {remandReason(back.remand)?.why}</p>}</article>
  {!stages.length&&<p className="muted">لم تنتقل القضية إلى درجة أعلى بعد. عند الطعن في الحكم، انقلها من هنا ليُحفظ ملف هذه الدرجة كاملاً.</p>}
  {[...stages].reverse().map((s,i)=><details key={s.id} id={'stage-'+s.id} className="stage-card closed" open={focus?focus===s.id:i===0}>
   <summary><span className="stage-level"><Lock size={14}/> {LEVEL_TITLE[s.level]}</span>{s.caseNumber&&<b className="mono">{s.caseNumber}</b>}<span className="muted">{s.date?formatDate(s.date):'دون تاريخ حكم'}{s.outcome&&s.outcome!=='غير محدد'?' · '+s.outcome:''}</span></summary>
   <dl className="stage-facts">{([['المحكمة',s.court],['الرقم الآلي',s.autoNumber],['نوع الحكم',s.type],['تاريخ الحكم',s.date&&formatDate(s.date)],['النتيجة',s.outcome],['صفة الموكل',s.role],['المحامي',s.lawyer],['حكم غيابي',s.absent],['الطاعن',s.appealedBy],['تاريخ الطعن',s.movedOn&&formatDate(s.movedOn)],['أغلقه',s.closedBy],['وقت الإغلاق',s.closedAt?formatDate(s.closedAt.slice(0,10))+' '+s.closedAt.slice(11,16):'']] as const).filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   {s.ruling&&<p className="stage-ruling"><b>منطوق الحكم:</b> {s.ruling}</p>}{s.remand?<p className="stage-ruling"><b>أعادت القضية إلى أول درجة:</b> {remandReason(s.remand)?.label||s.note}{remandReason(s.remand)&&<small style={{display:'block'}}>{remandReason(s.remand)!.why}</small>}</p>:s.note&&<p className="stage-ruling"><b>ملاحظة النقل:</b> {s.note}</p>}
   <h4>إجراءات {LEVEL_TITLE[s.level]} ({s.procedures.length})</h4>
   <div className="timeline">{[...s.procedures].reverse().map(p=><div className="timeline-item" key={p.id}><small>{formatDate(p.date)}{p.lawyer&&' · '+p.lawyer}</small><p>{p.text}</p>{p.followup&&<small style={{display:'block'}}>موعد المتابعة: {formatDate(p.followup)}</small>}</div>)}{!s.procedures.length&&<p className="muted">لا توجد إجراءات مسجلة في هذه الدرجة.</p>}</div>
   {canUndo&&i===0&&canUndoMove(c)&&<button type="button" className="btn" disabled={busy} onClick={onUndo}><RotateCcw size={15}/> التراجع عن النقل وإعادة فتح هذه الدرجة</button>}
  </details>)}
 </div>;
}
