import {glide} from '@/lib/glide';
import {useState} from 'react';
import {Plus,Printer,RefreshCw,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {financeRequest} from '@/lib/local-auth';
import {formatDate} from '@/lib/domain';
import {EXPENSE_KINDS,PAPER_KINDS,PERIODS,addDays,addMonths,daysBetween,daysText,fils,indemnity,isMoney,kd,leaveBalance,matchesAll,percent,periodOf,serviceYears,similar,workDate,
 type Expense,type FinanceData,type Paper,type Period,type StaffMember,type StaffTerms} from '@/lib/finance';
import {endOfServiceHtml} from '@/lib/finance-print';
import {listHtml} from '@/lib/print';
import {Field,DateField,Empty,PickOrType} from '../shared';
import {OfficeSelect} from '../office-shared';
import PageNavigation from '../page-navigation';
import {PulseStrip,PulseTile} from '../pulse';
import RecordWindow,{useListNav} from '../record-window';
import {Attachments,Money,PER_PAGE,nowText,print} from './finance';

const TONES=['brand','amber','green','blue','red','grey'] as const;
const blankExpense=(day:string):Expense=>({id:'',day,category:'إقامة',department:'',employeeId:'',employeeName:'',paidTo:'',amount:'',note:'',paperId:'',revision:0,files:[]});

/**
 * «شئون العاملين · المصروفات»: residencies, the buffet, each department's spending and the rest, by day, week, month
 * or year, each kind with its share of the period's total, every figure opening its lines.
 */
export function StaffExpenses({data,reload}:{data:FinanceData;reload:()=>void}){
 const today=data.today,[period,setPeriod]=useState<Period>('month'),[at,setAt]=useState(today),[q,setQ]=useState(''),[kind,setKind]=useState(''),[dept,setDept]=useState(''),[who,setWho]=useState(''),[page,setPage]=useState(1);
 const [open,setOpenRaw]=useState<Expense|null>(null);
 const p=periodOf(at,period),inPeriod=data.expenses.filter(e=>e.day>=p.from&&e.day<=p.to);
 const list=inPeriod.filter(e=>(!kind||e.category===kind)&&(!dept||e.department===dept)&&(!who||e.employeeId===who||e.employeeName===who)&&matchesAll(q,e.category,e.department,e.employeeName,e.paidTo,e.note,e.amount));
 const {nav,step,enter,openItem}=useListNav(list,open,setOpenRaw);
 const total=inPeriod.reduce((n,e)=>n+fils(e.amount),0),shown=list.reduce((n,e)=>n+fils(e.amount),0);
 const by=(key:(e:Expense)=>string)=>{const m=new Map<string,number>();for(const e of inPeriod){const k=key(e)||'غير محدد';m.set(k,(m.get(k)||0)+fils(e.amount))}return [...m].sort((a,b)=>b[1]-a[1])};
 const kinds=by(e=>e.category),depts=by(e=>e.department);
 const move=(dir:number)=>setAt(period==='day'?addDays(p.from,dir):period==='week'?addDays(p.from,7*dir):period==='month'?addMonths(p.from,dir):addMonths(p.from,12*dir));
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages);
 const printList=()=>print(listHtml('مصروفات شئون العاملين',p.label+(kind?' · '+kind:'')+(dept?' · '+dept:''),['التاريخ','النوع','الموظف','القسم','المستفيد','المبلغ','ملاحظة'],
  list.map(e=>[formatDate(e.day),e.category,e.employeeName,e.department,e.paidTo,kd(fils(e.amount)),e.note]),nowText(),'',[['الإجمالي',kd(shown)],...kinds.map(([k,v])=>[k+' ('+percent(v,total)+'%)',kd(v)] as [string,string])]));
 return <>
  <div className="fin-bar"><div className="department-tabs view-switch" role="group" aria-label="الفترة">{(Object.keys(PERIODS) as Period[]).map(k=><button key={k} type="button" className={period===k?'active':''} aria-pressed={period===k} onClick={()=>{setPeriod(k);setPage(1)}}>{PERIODS[k]}</button>)}</div>
   <div className="actions"><button className="btn" onClick={()=>move(-1)} aria-label="الفترة السابقة">‹ السابق</button><b>{p.label}</b><button className="btn" onClick={()=>move(1)} aria-label="الفترة التالية">التالي ›</button><DateField label="اذهب إلى تاريخ" value={at} onChange={v=>setAt(v||today)}/>
    <button className="btn" onClick={printList}><Printer size={15}/> طباعة</button>{data.canEdit&&<button className="btn primary" onClick={()=>openItem(blankExpense(workDate(today)))}><Plus size={15}/> مصروف</button>}</div></div>
  <PulseStrip label="المصروفات حسب النوع">
   <PulseTile title={'مصروفات '+p.label} value={kd(total)} sub={inPeriod.length+' حركة · اضغط نوعاً لعرضه'} parts={kinds.slice(0,6).map(([k,v],i)=>({label:k+' '+percent(v,total)+'%',value:Math.round(v/1000),tone:TONES[i%TONES.length],on:kind===k,onClick:()=>{setKind(kind===k?'':k);setPage(1)}}))}/>
   <PulseTile title="حسب القسم" sub="النسبة من إجمالي الفترة" parts={depts.slice(0,6).map(([k,v],i)=>({label:k+' '+percent(v,total)+'%',value:Math.round(v/1000),tone:TONES[(i+2)%TONES.length],on:dept===k,onClick:()=>{setDept(dept===k?'':k);setPage(1)}}))}/>
  </PulseStrip>
  <div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={q} onChange={v=>{setQ(v);setPage(1)}}/>
   <OfficeSelect label="النوع" value={kind} onChange={v=>{setKind(v);setPage(1)}} empty="كل الأنواع" options={[...new Set([...EXPENSE_KINDS,...data.expenses.map(e=>e.category)])].map(k=>[k,k])}/>
   <OfficeSelect label="القسم" value={dept} onChange={v=>{setDept(v);setPage(1)}} empty="كل الأقسام" options={data.departments.map(d=>[d,d])}/>
   <OfficeSelect label="الموظف" value={who} onChange={v=>{setWho(v);setPage(1)}} empty="الكل" options={data.staff.filter(s=>!s.archived).map(s=>[s.id,s.name])}/></div>
  <section className="panel fin-block">{list.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[d] max-content [k] minmax(110px,max-content) [w] minmax(120px,1fr) [dep] minmax(90px,.8fr) [a] max-content [s] max-content [n] minmax(0,1.2fr)'}}>
   <li className="story-head" aria-hidden><span>التاريخ</span><span>النوع</span><span>الموظف / المستفيد</span><span>القسم</span><span>المبلغ</span><span>النسبة</span><span>ملاحظة</span></li>
   {list.slice((current-1)*PER_PAGE,current*PER_PAGE).map(e=><li key={e.id}><button type="button" className="story-row" onClick={()=>openItem(e)}><span className="story-num">{formatDate(e.day)}</span><span>{e.category}</span><span>{e.employeeName||e.paidTo||'—'}</span><span>{e.department||'—'}</span>
    <span><Money f={fils(e.amount)} strong/></span><span className="muted">{percent(fils(e.amount),total)}%</span><span className="line-story">{e.note}{e.files.length>0&&' · 📎'+e.files.length}</span></button></li>)}</ul>
   :<Empty title="لا مصروفات في هذه الفترة" text="أضف مصروفاً أو اختر فترة أخرى."/>}<PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/></section>
  {open&&<ExpenseWindow key={(open.id||'new')+':'+open.revision} data={data} initial={open} nav={nav} onNavigate={step} enter={enter} onClose={()=>setOpenRaw(null)} onSaved={e=>{reload();setOpenRaw(e)}} onDeleted={()=>{reload();setOpenRaw(null)}} onFiles={reload}/>}
 </>;
}
export function ExpenseWindow({data,initial,onClose,onSaved,onDeleted,onFiles,nav,onNavigate,enter}:{data:FinanceData;initial:Expense;onClose:()=>void;onSaved:(e:Expense)=>void;onDeleted:()=>void;onFiles:()=>void;nav?:Parameters<typeof RecordWindow>[0]['nav'];onNavigate?:(d:'prev'|'next')=>void;enter?:Parameters<typeof RecordWindow>[0]['enter']}){
 const [d,setD]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sure,setSure]=useState(false),isNew=!initial.id;
 const set=<K extends keyof Expense>(k:K,v:Expense[K])=>setD(x=>({...x,[k]:v}));
 const repeats=similar(data.expenses,{...d,id:d.id||'__new'},e=>({party:e.category+' '+(e.employeeName||e.paidTo),amount:e.amount,date:e.day}));
 const needs=[!d.day&&'اختر التاريخ',!d.category.trim()&&'اختر نوع المصروف',!(isMoney(d.amount)&&fils(d.amount)>0)&&'أدخل المبلغ'].filter(Boolean) as string[];
 async function save(){if(needs.length)return;if(repeats.length&&!sure){setSure(true);return}setBusy(true);setError('');try{const r=await financeRequest<Expense>('save_expense',{expense:d});toast.success('حُفظ المصروف');onSaved(r)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function remove(){if(!confirm('حذف هذا المصروف؟'))return;setBusy(true);try{await financeRequest('delete_expense',{id:d.id});toast.success('حُذف المصروف');onDeleted()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const pickEmployee=(id:string)=>{const s=data.staff.find(x=>x.id===id);setD(x=>({...x,employeeId:id,employeeName:s?.name||'',department:x.department||s?.department||''}))};
 return <RecordWindow size="compact" eyebrow={isNew?'مصروف جديد':'مصروف'} title={d.category||'مصروف'} subtitle={[formatDate(d.day),d.employeeName||d.paidTo].filter(Boolean).join(' · ')}
  nav={nav} onNavigate={onNavigate} enter={enter} unit="المصروف" dirty={JSON.stringify(d)!==JSON.stringify(initial)&&data.canEdit} busy={busy} onSave={data.canEdit?()=>void save():undefined} onClose={onClose} needs={data.canEdit?needs:[]}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>{sure?'حفظ رغم التشابه':'حفظ المصروف'}</button>}{!isNew&&data.canEdit&&<button type="button" className="btn" onClick={()=>void remove()}><Trash2 size={14}/> حذف</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  {repeats.length>0&&<p className="notice" role="alert">تنبيه تكرار: مصروف مشابه مسجل ({repeats.map(r=>r.category+' · '+formatDate(r.day)+' · '+kd(fils(r.amount))).join('؛ ')}).</p>}
  <fieldset disabled={busy||!data.canEdit} className="form-grid"><DateField label="التاريخ" value={d.day} onChange={v=>set('day',v)}/><PickOrType label="نوع المصروف" value={d.category} onChange={v=>set('category',v)} options={EXPENSE_KINDS}/>
   <Field label="المبلغ (د.ك)" value={d.amount} onChange={v=>set('amount',v)} placeholder="0.000"/>
   <OfficeSelect label="الموظف" value={d.employeeId} onChange={pickEmployee} empty="غير مرتبط بموظف" options={data.staff.filter(s=>!s.archived||s.id===d.employeeId).map(s=>[s.id,s.name])}/>
   <Field label="القسم" value={d.department} onChange={v=>set('department',v)} suggestions={data.departments}/><Field label="المستفيد / الجهة" value={d.paidTo} onChange={v=>set('paidTo',v)}/>
   <Field label="ملاحظة" value={d.note} onChange={v=>set('note',v)} multiline wide/></fieldset>
  {!isNew&&<Attachments kind="expense" ownerId={d.id} files={data.expenses.find(x=>x.id===d.id)?.files||initial.files} canEdit={data.canEdit} name={['مصروف',d.category,d.employeeName||d.paidTo,d.day]} onChanged={onFiles}/>}
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

const paperState=(p:Paper,today:string)=>{if(p.status==='cancelled')return {tone:'',label:'ملغى',left:0};if(!p.expiryDate)return {tone:'',label:'بلا تاريخ انتهاء',left:0};
 const left=daysBetween(today,p.expiryDate);return left<0?{tone:'e-red',label:'منتهٍ منذ '+daysText(left).replace('متأخر ',''),left}:left<=p.warnDays?{tone:'e-amber',label:'ينتهي '+daysText(left),left}:{tone:'e-green',label:'ساري · '+daysText(left),left}};
const blankPaper=(kind:string):Paper=>({id:'',kind,holder:'',employeeId:'',number:'',issueDate:null,expiryDate:null,cost:'',warnDays:30,status:'active',notes:'',revision:0,files:[]});
/**
 * «الإقامات وأوراق الشئون»: each employee's residency and the office's papers (licence, signature authorisation,
 * company licence, the extract, the owner's civil IDs), warned a month before they expire, with what renewing costs.
 */
export function StaffPapers({data,reload}:{data:FinanceData;reload:()=>void}){
 const today=data.today,[q,setQ]=useState(''),[kind,setKind]=useState(''),[state,setState]=useState(''),[page,setPage]=useState(1),[open,setOpenRaw]=useState<Paper|null>(null);
 const list=data.papers.filter(p=>{const s=paperState(p,today);return (!kind||p.kind===kind)&&(!state||(state==='expired'?s.left<0&&p.status==='active'&&!!p.expiryDate:state==='soon'?s.tone==='e-amber':state==='ok'?s.tone==='e-green':p.status==='cancelled'))&&matchesAll(q,p.kind,p.holder,p.number,p.notes)})
  .sort((a,b)=>(a.expiryDate||'9999').localeCompare(b.expiryDate||'9999'));
 const {nav,step,enter,openItem}=useListNav(list,open,setOpenRaw);
 const live=data.papers.filter(p=>p.status==='active'&&p.expiryDate),expired=live.filter(p=>p.expiryDate!<today),soon=live.filter(p=>p.expiryDate!>=today&&daysBetween(today,p.expiryDate!)<=p.warnDays);
 const residency=data.papers.filter(p=>p.kind==='إقامة'&&p.status==='active'),cost=soon.concat(expired).reduce((n,p)=>n+fils(p.cost),0);
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages);
 const withoutResidency=data.staff.filter(s=>!s.archived&&!residency.some(p=>p.employeeId===s.id));
 return <>
  <div className="fin-bar"><div className="actions">{data.canEdit&&<><button className="btn primary" onClick={()=>openItem(blankPaper('إقامة'))}><Plus size={15}/> إقامة</button><button className="btn" onClick={()=>openItem(blankPaper('رخصة مزاولة المهنة'))}><Plus size={15}/> ورقة للمكتب</button></>}</div></div>
  <PulseStrip label="المستندات"><PulseTile title="الإقامات والأوراق" value={data.papers.filter(p=>p.status==='active').length} sub={'تكلفة تجديد ما ينتهي قريباً '+kd(cost)+' د.ك'}
   parts={[{label:'منتهية',value:expired.length,tone:'red',on:state==='expired',onClick:()=>setState(state==='expired'?'':'expired')},{label:'تنتهي خلال المهلة',value:soon.length,tone:'amber',on:state==='soon',onClick:()=>setState(state==='soon'?'':'soon')},
    {label:'سارية',value:live.length-expired.length-soon.length,tone:'green',on:state==='ok',onClick:()=>setState(state==='ok'?'':'ok')}]}/>
   <PulseTile title="إقامات الموظفين" value={residency.length} sub={withoutResidency.length?withoutResidency.length+' موظف بلا إقامة مسجلة':'كل الموظفين لهم إقامة مسجلة'} parts={[{label:'إقامة مسجلة',value:residency.length,tone:'green'},{label:'غير مسجلة',value:withoutResidency.length,tone:'grey'}]}/></PulseStrip>
  {(expired.length>0||soon.length>0)&&<p className="notice" role="alert">{expired.length>0&&`${expired.length} منتهية: ${expired.slice(0,4).map(p=>p.kind+' '+(p.holder||'')).join('، ')}. `}{soon.length>0&&`${soon.length} تنتهي خلال شهر: ${soon.slice(0,4).map(p=>p.kind+' '+(p.holder||'')+' ('+formatDate(p.expiryDate!)+')').join('، ')}.`}</p>}
  <div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={q} onChange={v=>{setQ(v);setPage(1)}}/><OfficeSelect label="النوع" value={kind} onChange={v=>{setKind(v);setPage(1)}} empty="كل الأنواع" options={[...new Set([...PAPER_KINDS,...data.papers.map(p=>p.kind)])].map(k=>[k,k])}/>
   <OfficeSelect label="الحالة" value={state} onChange={v=>{setState(v);setPage(1)}} empty="الكل" options={[['expired','منتهية'],['soon','تنتهي قريباً'],['ok','سارية'],['cancelled','ملغاة']]}/></div>
  <section className="panel fin-block">{list.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[k] minmax(130px,max-content) [h] minmax(140px,1.2fr) [n] max-content [e] max-content [s] minmax(150px,1fr) [c] max-content'}}>
   <li className="story-head" aria-hidden><span>المستند</span><span>صاحبه</span><span>الرقم</span><span>الانتهاء</span><span>الحالة</span><span>التكلفة</span></li>
   {list.slice((current-1)*PER_PAGE,current*PER_PAGE).map(p=>{const s=paperState(p,today);return <li key={p.id}><button type="button" className={'story-row '+s.tone} onClick={()=>openItem(p)}><span><b>{p.kind}</b></span><span>{p.holder||'المكتب'}</span><span className="story-num">{p.number||'—'}</span>
    <span className="story-num">{p.expiryDate?formatDate(p.expiryDate):'—'}</span><span>{s.label}</span><span><Money f={fils(p.cost)}/></span></button></li>})}</ul>
   :<Empty title="لا مستندات" text="سجل إقامات الموظفين وأوراق المكتب لتنبيهك قبل انتهائها بشهر."/>}<PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/></section>
  {open&&<PaperWindow key={(open.id||'new')+':'+open.revision} data={data} initial={open} nav={nav} onNavigate={step} enter={enter} onClose={()=>setOpenRaw(null)} onSaved={p=>{reload();setOpenRaw(p)}} onDeleted={()=>{reload();setOpenRaw(null)}} onFiles={reload}/>}
 </>;
}
export function PaperWindow({data,initial,onClose,onSaved,onDeleted,onFiles,nav,onNavigate,enter}:{data:FinanceData;initial:Paper;onClose:()=>void;onSaved:(p:Paper)=>void;onDeleted:()=>void;onFiles:()=>void;nav?:Parameters<typeof RecordWindow>[0]['nav'];onNavigate?:(d:'prev'|'next')=>void;enter?:Parameters<typeof RecordWindow>[0]['enter']}){
 const today=data.today,[d,setD]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(''),[renew,setRenew]=useState(false),[newExpiry,setNewExpiry]=useState(initial.expiryDate?addMonths(initial.expiryDate,12):addMonths(today,12)),[renewCost,setRenewCost]=useState(initial.cost||''),isNew=!initial.id;
 const set=<K extends keyof Paper>(k:K,v:Paper[K])=>setD(x=>({...x,[k]:v}));
 const s=paperState(initial,today);
 const needs=[!d.kind.trim()&&'اختر نوع المستند',d.cost&&!isMoney(d.cost)&&'راجع التكلفة'].filter(Boolean) as string[];
 async function save(){if(needs.length)return;setBusy(true);setError('');try{const r=await financeRequest<Paper>('save_paper',{paper:d});toast.success('حُفظ المستند');onSaved(r)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function doRenew(){setBusy(true);setError('');try{const r=await financeRequest<Paper>('renew_paper',{id:initial.id,revision:initial.revision,expiryDate:newExpiry,cost:renewCost,day:workDate(today)});toast.success('سُجل التجديد'+(fils(renewCost)>0?' وأُضيفت تكلفته إلى المصروفات':''));onSaved(r)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function remove(){if(!confirm('حذف هذا المستند؟'))return;setBusy(true);try{await financeRequest('delete_paper',{id:d.id});toast.success('حُذف');onDeleted()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const pickEmployee=(id:string)=>{const m=data.staff.find(x=>x.id===id);setD(x=>({...x,employeeId:id,holder:m?.name||x.holder}))};
 return <RecordWindow size="compact" eyebrow={isNew?'مستند جديد':'مستند'} title={d.kind||'مستند'} subtitle={[d.holder||'المكتب',d.number].filter(Boolean).join(' · ')} badges={!isNew?<span className={'tag '+(s.tone==='e-red'?'':s.tone==='e-amber'?'amber':'green')}>{s.label}</span>:undefined}
  facts={!isNew?[['الإصدار',initial.issueDate?formatDate(initial.issueDate):'—'],['الانتهاء',initial.expiryDate?formatDate(initial.expiryDate):'—'],['تكلفة التجديد',kd(fils(initial.cost))]]:undefined}
  quick={!isNew&&data.canEdit?<button type="button" className="btn" onClick={()=>setRenew(!renew)}><RefreshCw size={15}/> تجديد</button>:undefined}
  nav={nav} onNavigate={onNavigate} enter={enter} unit="المستند" dirty={JSON.stringify(d)!==JSON.stringify(initial)&&data.canEdit} busy={busy} onSave={data.canEdit?()=>void save():undefined} onClose={onClose} needs={data.canEdit?needs:[]}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>حفظ المستند</button>}{!isNew&&data.canEdit&&<button type="button" className="btn" onClick={()=>void remove()}><Trash2 size={14}/> حذف</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  {renew&&<section className="fin-choose"><h3>تجديد {initial.kind}</h3><div className="form-grid"><DateField label="تاريخ الانتهاء الجديد" value={newExpiry} onChange={setNewExpiry}/><Field label="تكلفة التجديد (د.ك)" value={renewCost} onChange={setRenewCost}/>
   <div className="actions wide"><button type="button" className="btn primary" disabled={busy||!newExpiry||(!!renewCost&&!isMoney(renewCost))} onClick={()=>void doRenew()}>تسجيل التجديد</button><small className="muted">تُسجل التكلفة مصروفاً من نوع «{initial.kind}».</small></div></div></section>}
  <fieldset disabled={busy||!data.canEdit} className="form-grid"><PickOrType label="نوع المستند" value={d.kind} onChange={v=>set('kind',v)} options={PAPER_KINDS}/>
   <OfficeSelect label="الموظف" value={d.employeeId} onChange={pickEmployee} empty="المكتب" options={data.staff.filter(x=>!x.archived||x.id===d.employeeId).map(x=>[x.id,x.name])}/>
   <Field label="صاحب المستند" value={d.holder} onChange={v=>set('holder',v)}/><Field label="الرقم" value={d.number} onChange={v=>set('number',v)}/>
   <DateField label="تاريخ الإصدار" value={d.issueDate||''} onChange={v=>set('issueDate',v||null)}/><DateField label="تاريخ الانتهاء" value={d.expiryDate||''} onChange={v=>set('expiryDate',v||null)}/>
   <Field label="تكلفة التجديد (د.ك)" value={d.cost} onChange={v=>set('cost',v)} placeholder="0.000"/><Field label="التنبيه قبل الانتهاء (يوم)" value={String(d.warnDays)} onChange={v=>set('warnDays',Math.max(0,Math.min(365,parseInt(v)||0)))}/>
   <OfficeSelect label="الحالة" value={d.status} onChange={v=>set('status',(v||'active') as Paper['status'])} options={[['active','ساري'],['cancelled','ملغى']]}/>
   <Field label="ملاحظات" value={d.notes} onChange={v=>set('notes',v)} multiline wide/></fieldset>
  {d.kind==='إقامة'&&<p className="muted">للتذكير: رسوم تجديد الإقامة والتأمين الصحي تتغير بقرارات الداخلية والصحة (التأمين الصحي 100 د.ك سنوياً لأغلب المقيمين منذ ديسمبر 2025)؛ اكتب التكلفة الفعلية في «تكلفة التجديد».</p>}
  {!isNew&&<Attachments kind="paper" ownerId={d.id} files={data.papers.find(x=>x.id===d.id)?.files||initial.files} canEdit={data.canEdit} name={[d.kind,d.holder||'المكتب',d.number,d.expiryDate]} onChanged={onFiles}/>}
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

const yearsText=(y:number)=>{const whole=Math.floor(y),months=Math.round((y-whole)*12);return [whole?whole+' سنة':'',months?months+' شهر':''].filter(Boolean).join(' و')||'أقل من شهر'};
/**
 * «الإجازات ونهاية الخدمة»: for each employee, the annual leave earned, used and left (and its cash value), and the
 * end-of-service indemnity whether the office ends the service or the employee resigns, under Kuwait's Labour Law.
 */
export function StaffLeave({data,reload}:{data:FinanceData;reload:()=>void}){
 const today=data.today,[q,setQ]=useState(''),[dept,setDept]=useState(''),[page,setPage]=useState(1),[open,setOpen]=useState<StaffMember|null>(null),[showArchived,setShowArchived]=useState(false);
 const rows=data.staff.filter(s=>(showArchived||!s.archived)&&(!dept||s.department===dept)&&matchesAll(q,s.name,s.number,s.department,s.title)).map(s=>{const t=data.staffTerms[s.id],end=t?.endDate||today,salary=fils(s.salary)/1000,
  lb=leaveBalance(s,t,today),years=serviceYears(s.startDate,end),ind=indemnity(salary,years,t?.endReason||'terminate'),allowance=Math.max(0,lb.balance)*ind.day;return {s,t,lb,years,salary,ind,allowance,end}});
 const pages=Math.max(1,Math.ceil(rows.length/PER_PAGE)),current=Math.min(page,pages);
 const totalInd=rows.reduce((n,r)=>n+r.ind.due,0),totalAllow=rows.reduce((n,r)=>n+r.allowance,0),noSalary=rows.filter(r=>!r.salary).length,noStart=rows.filter(r=>!r.s.startDate).length;
 return <>
  <PulseStrip label="المستحقات"><PulseTile title="المستحق لو انتهت الخدمة اليوم" value={kd(Math.round((totalInd+totalAllow)*1000))} sub="مكافأة نهاية الخدمة + بدل رصيد الإجازات" parts={[{label:'مكافآت',value:Math.round(totalInd),tone:'brand'},{label:'بدل إجازات',value:Math.round(totalAllow),tone:'amber'}]}/>
   <PulseTile title="بيانات ناقصة" sub="لا يُحسب الموظف بدونها" parts={[{label:'بلا راتب (يُسجل في الرواتب والحضور)',value:noSalary,tone:'red'},{label:'بلا تاريخ تعيين (في الموارد البشرية)',value:noStart,tone:'amber'}]}/></PulseStrip>
  <div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={q} onChange={v=>{setQ(v);setPage(1)}}/><OfficeSelect label="القسم" value={dept} onChange={v=>{setDept(v);setPage(1)}} empty="كل الأقسام" options={data.departments.map(d=>[d,d])}/>
   <label className="check"><input type="checkbox" checked={showArchived} onChange={e=>setShowArchived(e.target.checked)}/> الموظفون السابقون</label></div>
  <section className="panel fin-block">{rows.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[n] minmax(140px,1.3fr) [y] minmax(100px,max-content) [s] max-content [l] minmax(130px,max-content) [a] max-content [i] max-content'}}>
   <li className="story-head" aria-hidden><span>الموظف</span><span>مدة الخدمة</span><span>الراتب</span><span>رصيد الإجازات</span><span>بدل الرصيد</span><span>مكافأة نهاية الخدمة</span></li>
   {rows.slice((current-1)*PER_PAGE,current*PER_PAGE).map(r=><li key={r.s.id}><button type="button" className={'story-row '+(!r.salary||!r.s.startDate?'e-amber':'')} onClick={()=>glide(()=>setOpen(r.s))}><span><b>{r.s.name}</b><small className="muted"> · {r.s.department||r.s.title||r.s.number}</small></span>
    <span>{r.s.startDate?yearsText(r.years):<small className="office-alert">بلا تاريخ تعيين</small>}</span><span>{r.salary?<Money f={Math.round(r.salary*1000)}/>:<small className="office-alert">بلا راتب</small>}</span>
    <span>{r.lb.balance} يوم <small className="muted">({r.lb.used} مستهلك من {Math.round((r.lb.accrued+r.lb.opening)*10)/10})</small></span><span><Money f={Math.round(r.allowance*1000)}/></span><span><Money f={Math.round(r.ind.due*1000)} strong/></span></button></li>)}</ul>
   :<Empty title="لا موظفين" text="ملفات الموظفين تأتي من الموارد البشرية."/>}<PageNavigation page={current} pages={pages} total={rows.length} onChange={setPage}/></section>
  <p className="muted fin-law">الحساب حسب قانون العمل في القطاع الأهلي رقم 6 لسنة 2010: أجر اليوم = الراتب ÷ 26؛ الإجازة السنوية 30 يوماً (م 70)؛ المكافأة 15 يوماً عن كل سنة من الخمس الأولى وشهر عن كل سنة بعدها بحد أقصى أجر 18 شهراً (م 51)؛ وعند الاستقالة لا شيء قبل 3 سنوات، والنصف حتى 5، والثلثان حتى 10، وكاملة بعدها (م 53).</p>
  {open&&<TermsWindow key={open.id} data={data} member={open} onClose={()=>setOpen(null)} onSaved={()=>{reload();setOpen(null)}}/>}
 </>;
}
function TermsWindow({data,member,onClose,onSaved}:{data:FinanceData;member:StaffMember;onClose:()=>void;onSaved:()=>void}){
 const today=data.today,t=data.staffTerms[member.id];
 const [d,setD]=useState<StaffTerms>(t||{leaveDaysYear:'30',openingBalance:'0',openingDate:null,endDate:null,endReason:'',revision:0}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const end=d.endDate||today,salary=fils(member.salary)/1000,years=serviceYears(member.startDate,end),lb=leaveBalance(member,d,today),ind=indemnity(salary,years,d.endReason||'terminate'),allowance=Math.max(0,lb.balance)*ind.day;
 const needs=[!/^\d+(\.\d+)?$/.test(d.leaveDaysYear)&&'أيام الإجازة السنوية أرقام فقط',!/^-?\d+(\.\d+)?$/.test(d.openingBalance||'0')&&'الرصيد الافتتاحي أرقام فقط'].filter(Boolean) as string[];
 async function save(){if(needs.length)return;setBusy(true);setError('');try{await financeRequest('save_staff_terms',{employeeId:member.id,...d});toast.success('حُفظت بيانات الإجازات ونهاية الخدمة');onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const sheet=()=>print(endOfServiceHtml({name:member.name,number:member.number,start:member.startDate,end,years:yearsText(years),salary:Math.round(salary*1000),day:Math.round(ind.day*1000),balance:String(lb.balance),allowance:Math.round(allowance*1000),
  indemnityFull:Math.round(ind.full*1000),share:Math.round(ind.share*100)+'%',indemnityDue:Math.round(ind.due*1000),reason:d.endReason==='resign'?'استقالة':d.endReason==='terminate'?'إنهاء من المكتب':'احتساب تقديري حتى اليوم'},nowText()));
 return <RecordWindow size="compact" eyebrow="الإجازات ونهاية الخدمة" title={member.name} subtitle={[member.number,member.department,member.title].filter(Boolean).join(' · ')}
  facts={[['التعيين',member.startDate?formatDate(member.startDate):'غير مسجل'],['مدة الخدمة',yearsText(years)],['الراتب',salary?kd(Math.round(salary*1000)):'غير مسجل'],['أجر اليوم',kd(Math.round(ind.day*1000))]]}
  quick={<button type="button" className="btn" onClick={sheet}><Printer size={15}/> بيان المستحقات</button>}
  dirty={JSON.stringify(d)!==JSON.stringify(t||{leaveDaysYear:'30',openingBalance:'0',openingDate:null,endDate:null,endReason:'',revision:0})&&data.canEdit} busy={busy} onSave={data.canEdit?()=>void save():undefined} onClose={onClose} needs={data.canEdit?needs:[]}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>حفظ</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  <dl className="summary-grid"><dt>الإجازة المكتسبة</dt><dd>{lb.accrued} يوم منذ {lb.from?formatDate(lb.from):'—'}</dd><dt>الرصيد الافتتاحي</dt><dd>{lb.opening} يوم</dd><dt>المستهلك (إجازات سنوية معتمدة)</dt><dd>{lb.used} يوم</dd>
   <dt>الرصيد المتبقي</dt><dd><b>{lb.balance} يوم</b></dd><dt>بدل الرصيد</dt><dd><Money f={Math.round(allowance*1000)} strong/></dd>
   <dt>المكافأة كاملة</dt><dd><Money f={Math.round(ind.full*1000)}/></dd><dt>النسبة المستحقة</dt><dd>{Math.round(ind.share*100)}%</dd><dt>المكافأة المستحقة</dt><dd><Money f={Math.round(ind.due*1000)} strong/></dd>
   <dt>الإجمالي</dt><dd><Money f={Math.round((ind.due+allowance)*1000)} strong/></dd></dl>
  <fieldset disabled={busy||!data.canEdit} className="form-grid"><Field label="أيام الإجازة السنوية" value={d.leaveDaysYear} onChange={v=>setD({...d,leaveDaysYear:v})}/>
   <Field label="رصيد افتتاحي (يوم)" value={d.openingBalance} onChange={v=>setD({...d,openingBalance:v})}/><DateField label="الرصيد الافتتاحي في تاريخ" value={d.openingDate||''} onChange={v=>setD({...d,openingDate:v||null})}/>
   <DateField label="تاريخ انتهاء الخدمة" value={d.endDate||''} onChange={v=>setD({...d,endDate:v||null})}/>
   <OfficeSelect label="سبب الانتهاء" value={d.endReason} onChange={v=>setD({...d,endReason:(v||'') as StaffTerms['endReason']})} empty="لم تنتهِ (احتساب تقديري)" options={[['terminate','إنهاء من المكتب'],['resign','استقالة']]}/></fieldset>
  <p className="muted">الرصيد الافتتاحي لما تبقى للموظف قبل بدء التسجيل هنا. الإجازات المستهلكة هي الإجازات السنوية المعتمدة في الموارد البشرية.</p>
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}
