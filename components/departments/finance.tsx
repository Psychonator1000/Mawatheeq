import {glide} from '@/lib/glide';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {useKeptState} from '@/lib/kept-state';
import {Plus,Printer,Paperclip,Download,Trash2,Send,CheckCircle2,Clock3,RotateCcw,FileText} from 'lucide-react';
import {toast} from 'sonner';
import {contractRequest,financeRequest,fileRequest} from '@/lib/local-auth';
import {CompactDate} from '../date-picker';
import {loadBackend} from '@/lib/supabase-client';
import {formatDate} from '@/lib/domain';
import type {CaseSummary} from '@/lib/departments';
import type {BooksSetup} from '@/lib/books';
import {CONTRACT_STATES,CONTRACT_TITLES,FREQUENCIES,PARTY_KINDS,SIDES,SIDE_SHORT,STATUSES,STATUS_TONES,buildSchedule,daysBetween,daysText,defaultEnd,dueState,fileName,fils,isMoney,kd,matchesAll,monthLabel,monthsLeft,monthsText,percent,plain,similar,workDate,
 type Contract,type FinFile,type FinanceData,type Frequency,type Instalment,type InstalmentStatus,type PartyKind,type Side} from '@/lib/finance';
import {contractCardHtml,paymentVoucherHtml,statementHtml} from '@/lib/finance-print';
import {printHtml} from '@/lib/print';
import {Field,DateField,Empty,PickOrType} from '../shared';
import {OfficeSelect} from '../office-shared';
import FilterSelect from '../filter-select';
import PageNavigation from '../page-navigation';
import {DayBars,PulseStrip,PulseTile} from '../pulse';
import RecordWindow,{useListNav} from '../record-window';

export const PER_PAGE=15;
export const fail=(e:unknown)=>toast.error((e as Error).message);
export const popupBlocked=()=>toast.error('اسمح بالنوافذ المنبثقة في المتصفح للطباعة.');
export const print=(html:string)=>{if(!printHtml(html))popupBlocked()};
export const nowText=()=>formatDate(new Date().toISOString().slice(0,10));
/** Money for reading, always left to right. */
export function Money({f,strong=false}:{f:number;strong?:boolean}){return strong?<b className="fin-money" dir="ltr">{kd(f)}</b>:<span className="fin-money" dir="ltr">{kd(f)}</span>}

/** Everything the accountant's pages show, loaded once and again after each change. */
export function useFinance(){
 const [data,setData]=useState<FinanceData|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;financeRequest<FinanceData>('load').then(d=>{if(live){setData(d);setError('')}},e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[version]);
 const reload=useCallback(()=>setVersion(v=>v+1),[]);
 return {data,error,reload,version};
}
/** The working day new items take (chosen in the accounting header), following changes to it. */
export function useWorkDate(today:string){
 const [,bump]=useState(0);
 useEffect(()=>{const on=()=>bump(n=>n+1);addEventListener('mawatheeq:work-date',on);return()=>removeEventListener('mawatheeq:work-date',on)},[]);
 return workDate(today);
}

/** Attachments of one item: sent under a name that says what they are, downloaded under the same name. */
export function Attachments({kind,ownerId,files,canEdit,name,onChanged}:{kind:'contract'|'instalment'|'expense'|'paper'|'cheque';ownerId:string;files:FinFile[];canEdit:boolean;name:(string|null|undefined)[];onChanged:()=>void}){
 const input=useRef<HTMLInputElement>(null),[busy,setBusy]=useState(false);
 async function send(list:FileList|null){
  if(!list?.length)return;setBusy(true);
  try{for(const f of Array.from(list)){
   if(f.size>10485760)throw new Error('حجم الملف يجب ألا يتجاوز 10 ميغابايت.');
   const ext=(/\.[A-Za-z0-9]{1,6}$/.exec(f.name)?.[0]||'.'+(f.type.split('/')[1]||'bin')).toLowerCase(),taken=files.length;
   const label=fileName([...name,taken?String(taken+1):''],ext);
   const up=await fileRequest('finance_upload',{kind,ownerId,name:label,size:f.size,mime:f.type});
   const {error}=await (await loadBackend()).storage.from('mawatheeq-finance').uploadToSignedUrl(up.path,up.token!,f,{contentType:f.type,upsert:false});
   if(error){await fileRequest('finance_delete',{path:up.path}).catch(()=>{});throw new Error('تعذر رفع الملف: '+error.message)}
  }toast.success('أُرفق الملف');onChanged()}catch(e){fail(e)}finally{setBusy(false);if(input.current)input.current.value=''}
 }
 const open=async(f:FinFile)=>{try{const r=await fileRequest('finance_download',{path:f.path});if(r.url){const a=document.createElement('a');a.href=r.url;a.download=f.name;a.rel='noopener';document.body.append(a);a.click();a.remove()}}catch(e){fail(e)}};
 const remove=async(f:FinFile)=>{if(!confirm('حذف المرفق «'+f.name+'»؟'))return;try{await fileRequest('finance_delete',{path:f.path});toast.success('حُذف المرفق');onChanged()}catch(e){fail(e)}};
 return <section className="fin-files" aria-label="المرفقات"><h3><Paperclip size={14}/> المرفقات {files.length>0&&<small>({files.length})</small>}</h3>
  {files.length?<ul>{files.map(f=><li key={f.path}><button type="button" className="link" onClick={()=>void open(f)} title="تنزيل بالاسم المحفوظ"><Download size={13}/> <bdi>{f.name}</bdi></button><small>{Math.max(1,Math.round(f.size/1024))} ك.ب</small>
   {canEdit&&<button type="button" className="icon-btn" aria-label={'حذف '+f.name} onClick={()=>void remove(f)}><Trash2 size={13}/></button>}</li>)}</ul>:<p className="muted">لا مرفقات بعد: الإيصال أو العقد أو صورة الشيك.</p>}
  {canEdit&&<><input ref={input} type="file" hidden multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt" onChange={e=>void send(e.target.files)}/>
   <button type="button" className="btn" disabled={busy} onClick={()=>input.current?.click()}><Paperclip size={14}/> {busy?'جارٍ الرفع…':'إرفاق ملف'}</button></>}
 </section>;
}

/** The rows behind a figure, opened from the figure («everything I say should be pressed to show more»). */
export type DrillRow={key:string;cells:ReactNode[];tone?:string;onOpen?:()=>void};
export function Drill({title,subtitle,headers,rows,cols,foot,onClose}:{title:string;subtitle?:string;headers:string[];rows:DrillRow[];cols:string;foot?:ReactNode;onClose:()=>void}){
 const [page,setPage]=useState(1),pages=Math.max(1,Math.ceil(rows.length/PER_PAGE)),current=Math.min(page,pages);
 return <RecordWindow size="wide" eyebrow="التفاصيل" title={title} subtitle={subtitle} onClose={onClose} footer={<button className="btn" onClick={onClose}>إغلاق</button>}>
  {rows.length?<ul className="story-list" style={{['--cols' as string]:cols}}><li className="story-head" aria-hidden>{headers.map(h=><span key={h}>{h}</span>)}</li>
   {rows.slice((current-1)*PER_PAGE,current*PER_PAGE).map(r=><li key={r.key}>{r.onOpen?<button type="button" className={'story-row '+(r.tone||'')} onClick={r.onOpen}>{r.cells.map((c,i)=><span key={i}>{c}</span>)}</button>
    :<div className={'story-row '+(r.tone||'')} style={{cursor:'default'}}>{r.cells.map((c,i)=><span key={i}>{c}</span>)}</div>}</li>)}</ul>:<Empty text="لا شيء هنا."/>}
  <PageNavigation page={current} pages={pages} total={rows.length} onChange={setPage}/>{foot}
 </RecordWindow>;
}

const blankContract=(side:Side,kind:PartyKind,date:string):Contract=>({id:'',side,partyKind:kind,party:'',clientEntityId:'',partnerId:'',phone:'',email:'',title:side==='income'?'عقد أتعاب سنوي':'إيجار المكتب',number:'',category:'',scope:'',
 startDate:date,endDate:defaultEnd(date),amount:'',frequency:'monthly',caseIds:[],lawyerId:'',lawyer:'',department:'',accountId:'',costCentreId:'',status:'active',notes:'',revision:0,files:[]});
type Ctx={data:FinanceData;setup:BooksSetup;cases:CaseSummary[];reload:()=>void};
const contractOf=(data:FinanceData,i:Instalment)=>data.contracts.find(c=>c.id===i.contractId);
/** A contract window opens again on its fresh schedule once the saved one comes back from the server. */
const windowKey=(data:FinanceData,c:Contract)=>(c.id||'new')+':'+c.revision+':'+data.instalments.filter(i=>i.contractId===c.id).map(i=>i.revision).join('.');
const remaining=(i:Instalment)=>i.status==='paid'?0:fils(i.amount);
const settled=(i:Instalment)=>i.status==='paid'?fils(i.paidAmount||i.amount):0;
const toneOf=(i:Instalment,today:string)=>{const s=dueState(i,today);return s==='paid'?'e-green':s==='late'?'e-red':s==='soon'?'e-amber':''};

/** A payment's line: who, what, when (and how far off), how much, where it stands. */
function PaymentLine({i,data,onOpen}:{i:Instalment;data:FinanceData;onOpen:()=>void}){
 const c=contractOf(data,i),left=daysBetween(data.today,i.dueDate);
 return <button type="button" className={'story-row '+toneOf(i,data.today)} onClick={onOpen}>
  <span className="story-num">{formatDate(i.dueDate)}<small> · {i.status==='paid'?'سُددت '+formatDate(i.paidOn||''):daysText(left)}</small></span>
  <span><b>{c?.party||'—'}</b><small className="muted"> · {c?(c.title||SIDES[c.side]):''}{c&&c.frequency!=='once'?' · دفعة '+i.seq:''}</small></span>
  <span className={'tag '+(c?.side==='income'?'green':'amber')}>{c?SIDE_SHORT[c.side]:''}</span>
  <span><Money f={fils(i.amount)} strong/></span>
  <span><span className={'tag fin-'+STATUS_TONES[i.status]}>{STATUSES[i.status]}</span>{i.originalDue&&<small className="muted"> كان {formatDate(i.originalDue)}</small>}</span>
 </button>;
}
const PAY_COLS='[when] minmax(150px,max-content) [who] minmax(160px,1.6fr) [side] max-content [amount] max-content [status] minmax(110px,max-content)';

/**
 * «الدفعات والعقود السنوية»: the accountant's first page. What falls due and when (days left), the year's contracts
 * and the months they still run, and how much of what the office owes and is owed has been paid, each figure opening
 * the lines behind it.
 */
export function Overview({data,setup,cases,reload,onPage}:Ctx&{onPage:(p:string)=>void}){
 const today=data.today,[year,setYear]=useState(today.slice(0,4)),[open,setOpen]=useState<Instalment|null>(null),[contract,setContract]=useState<Contract|null>(null),[drill,setDrill]=useState<{side:Side;what:'all'|'paid'|'left'}|null>(null),[page,setPage]=useState(1);
 const live=data.contracts.filter(c=>c.status!=='cancelled'),ids=new Set(live.map(c=>c.id));
 const ofYear=data.instalments.filter(i=>ids.has(i.contractId)&&i.dueDate.startsWith(year));
 const sum=(side:Side,f:(i:Instalment)=>number)=>ofYear.filter(i=>contractOf(data,i)?.side===side).reduce((n,i)=>n+f(i),0);
 const fig=(side:Side)=>{const all=sum(side,i=>fils(i.amount)),paid=sum(side,settled),left=sum(side,remaining);return {all,paid,left}};
 const exp=fig('expense'),inc=fig('income');
 const upcoming=data.instalments.filter(i=>ids.has(i.contractId)&&i.status!=='paid').sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
 const late=upcoming.filter(i=>i.dueDate<today),soon=upcoming.filter(i=>i.dueDate>=today&&daysBetween(today,i.dueDate)<=30);
 const SHOW=10,pages=Math.max(1,Math.ceil(upcoming.length/SHOW)),current=Math.min(page,pages);
 const years=[...new Set([today.slice(0,4),...data.instalments.map(i=>i.dueDate.slice(0,4))])].sort().reverse();
 const yearly=live.filter(c=>c.status==='active').map(c=>{const end=c.endDate||defaultEnd(c.startDate),ins=data.instalments.filter(i=>i.contractId===c.id);
  return {c,end,left:monthsLeft(today,end),days:daysBetween(today,end),paid:ins.reduce((n,i)=>n+settled(i),0),total:fils(c.amount),next:ins.filter(i=>i.status!=='paid').sort((a,b)=>a.dueDate.localeCompare(b.dueDate))[0]}}).sort((a,b)=>a.end.localeCompare(b.end));
 const shareTile=(side:Side,f:{all:number;paid:number;left:number})=><div className="pulse-tile pulse-tree fin-share">
  <button type="button" className="pulse-head pulse-root" onClick={()=>setDrill({side,what:'all'})}><span className="pulse-title">{side==='expense'?'المصروفات (على المكتب)':'الإيرادات (للمكتب)'} {year}</span><b className="pulse-value" dir="ltr">{kd(f.all)}</b><small>اضغط لعرض لمن وكم</small></button>
  <ul className="pulse-branches">{([['paid',side==='expense'?'ما دُفع':'ما حُصّل',f.paid,'green'],['left','ما تبقى',f.left,'amber']] as const).map(([k,l,v,t])=><li key={k}>
   <button type="button" className="pulse-branch" onClick={()=>setDrill({side,what:k})}><i className={'t-'+t} aria-hidden/><span>{l} <b>{percent(v,f.all)}%</b></span><b dir="ltr">{kd(v)}</b><em aria-hidden><s className={'t-'+t} style={{width:percent(v,f.all)+'%'}}/></em></button></li>)}</ul></div>;
 const drillRows=()=>{if(!drill)return [];const by=new Map<string,{party:string;all:number;paid:number;left:number;items:Instalment[]}>();
  for(const i of ofYear){const c=contractOf(data,i);if(!c||c.side!==drill.side)continue;const k=c.party;const g=by.get(k)||{party:k,all:0,paid:0,left:0,items:[]};g.all+=fils(i.amount);g.paid+=settled(i);g.left+=remaining(i);g.items.push(i);by.set(k,g)}
  return [...by.values()].filter(g=>drill.what==='all'||(drill.what==='paid'?g.paid>0:g.left>0)).sort((a,b)=>b[drill.what==='paid'?'paid':drill.what==='left'?'left':'all']-a[drill.what==='paid'?'paid':drill.what==='left'?'left':'all'])
   .flatMap(g=>g.items.filter(i=>drill.what==='all'||(drill.what==='paid'?i.status==='paid':i.status!=='paid')).map(i=>({key:i.id,tone:toneOf(i,today),onOpen:()=>{setDrill(null);setOpen(i)},
    cells:[<b key="p">{g.party}</b>,contractOf(data,i)?.title||'',formatDate(i.dueDate),<Money key="m" f={fils(i.amount)}/>,STATUSES[i.status],<small key="s" className="muted">{kd(g.left)} متبقٍ من {kd(g.all)}</small>]})))};
 return <>
  <div className="fin-bar"><OfficeSelect label="السنة" value={year} onChange={v=>{setYear(v||today.slice(0,4))}} options={years.map(y=>[y,y])}/>
   <div className="actions">{data.canEdit&&<><button className="btn primary" onClick={()=>setContract(blankContract('income','company',workDate(today)))}><Plus size={15}/> عقد موكل</button>
    <button className="btn" onClick={()=>setContract(blankContract('expense','company',workDate(today)))}><Plus size={15}/> التزام على المكتب</button></>}
    <button className="btn" onClick={()=>onPage('year:board')}>مجمع الدفعات</button></div></div>
  <PulseStrip label="الدفعات والعقود">{shareTile('expense',exp)}{shareTile('income',inc)}
   <PulseTile title="ما يستحق" sub="اضغط لعرضه" parts={[{label:'متأخر',value:late.length,tone:'red',onClick:()=>onPage('year:board')},{label:'خلال 30 يوماً',value:soon.length,tone:'amber',onClick:()=>onPage('year:board')},{label:'العقود السارية',value:yearly.length,tone:'green',onClick:()=>onPage('year:contracts')}]}/>
  </PulseStrip>
  <div className="fin-two">
   <section className="panel fin-block"><div className="department-toolbar"><h2>الدفعات القادمة والمتأخرة</h2><small className="muted">{upcoming.length} دفعة لم تُسدد</small></div>
    {upcoming.length?<ul className="story-list fin-lines" style={{['--cols' as string]:PAY_COLS}}>{upcoming.slice((current-1)*SHOW,current*SHOW).map(i=><li key={i.id}><PaymentLine i={i} data={data} onOpen={()=>setOpen(i)}/></li>)}</ul>
     :<Empty title="لا دفعات مستحقة" text="أضف عقد موكل أو التزاماً على المكتب ليظهر جدول دفعاته هنا."/>}
    <PageNavigation page={current} pages={pages} total={upcoming.length} onChange={setPage}/></section>
   <section className="panel fin-block"><div className="department-toolbar"><h2>العقود السنوية</h2><small className="muted">متى تنتهي وكم شهراً بقي</small></div>
    {yearly.length?<ul className="fin-years">{yearly.slice(0,8).map(y=><li key={y.c.id}><button type="button" className={'fin-year'+(y.days<0?' late':y.days<=30?' soon':'')} onClick={()=>setContract(y.c)}>
     <span><b>{y.c.party}</b><small>{y.c.title||SIDES[y.c.side]} · {PARTY_KINDS[y.c.partyKind]}</small></span>
     <span className="fin-left"><b>{y.days<0?'انتهى':monthsText(y.left)}</b><small>حتى {formatDate(y.end)}{y.next?' · التالية '+formatDate(y.next.dueDate):''}</small></span>
     <span className="fin-meter" title={percent(y.paid,y.total)+'% مسدد'}><s style={{width:percent(y.paid,y.total)+'%'}}/></span></button></li>)}</ul>:<Empty title="لا عقود سارية" text="العقود السنوية تظهر هنا مع ما بقي من مدتها."/>}
    {yearly.length>8&&<button className="btn" onClick={()=>onPage('year:contracts')}>كل العقود ({yearly.length})</button>}</section>
  </div>
  {drill&&<Drill title={(drill.side==='expense'?'المصروفات':'الإيرادات')+' '+year+(drill.what==='paid'?' · ما سُدد':drill.what==='left'?' · ما تبقى':'')} subtitle="لمن، ومتى، وكم؛ اضغط سطراً لفتح الدفعة"
   headers={['الطرف','العقد','الاستحقاق','المبلغ','الحالة','الرصيد']} cols="[p] minmax(140px,1.3fr) [c] minmax(100px,1fr) [d] max-content [m] max-content [s] max-content [r] minmax(120px,1fr)" rows={drillRows()} onClose={()=>setDrill(null)}/>}
  {open&&<InstalmentWindow key={open.id+':'+open.revision} ctx={{data,setup,cases,reload}} initial={open} onOpenContract={c=>{setOpen(null);setContract(c)}} onClose={()=>setOpen(null)} onSaved={i=>{reload();setOpen(i)}}/>}
  {contract&&<ContractWindow key={windowKey(data,contract)} ctx={{data,setup,cases,reload}} initial={contract} onClose={()=>setContract(null)} onSaved={c=>{reload();setContract(c)}} onOpenInstalment={i=>{setContract(null);setOpen(i)}}/>}
 </>;
}

type BoardFilter={q:string;side:string;kind:string;status:string;lawyer:string;department:string;centre:string};
const blankFilter:BoardFilter={q:'',side:'',kind:'',status:'',lawyer:'',department:'',centre:''};
/** The filters every list of contracts and payments shares: any word, side, company or person, state, lawyer, department, cost centre. */
function ContractFilters({data,f,set,statuses}:{data:FinanceData;f:BoardFilter;set:(f:BoardFilter)=>void;statuses:[string,string][]}){
 const put=(k:keyof BoardFilter)=>(v:string)=>set({...f,[k]:v});
 return <div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={f.q} onChange={put('q')} placeholder="اسم، رقم، مبلغ، ملاحظة…"/>
  <OfficeSelect label="النوع" value={f.side} onChange={put('side')} empty="الكل" options={Object.entries(SIDES)}/>
  <OfficeSelect label="الطرف" value={f.kind} onChange={put('kind')} empty="شركات وأفراد" options={[['company','الشركات'],['individual','الأفراد']]}/>
  <OfficeSelect label="الحالة" value={f.status} onChange={put('status')} empty="كل الحالات" options={statuses}/>
  <OfficeSelect label="المحامي / المستشار" value={f.lawyer} onChange={put('lawyer')} empty="الكل" options={data.people.filter(p=>p.legal||data.contracts.some(c=>c.lawyerId===p.id)).map(p=>[p.id,p.name])}/>
  <OfficeSelect label="القسم" value={f.department} onChange={put('department')} empty="كل الأقسام" options={data.departments.map(d=>[d,d])}/>
  <OfficeSelect label="مركز التكلفة" value={f.centre} onChange={put('centre')} empty="الكل" options={data.costCentres.map(c=>[c.id,(c.code?c.code+' · ':'')+c.name])}/>
  {Object.values(f).some(Boolean)&&<button type="button" className="btn" onClick={()=>set(blankFilter)}>مسح التصفية</button>}</div>;
}
const contractFits=(c:Contract|undefined,f:BoardFilter,extra:unknown[]=[])=>!!c&&(!f.side||c.side===f.side)&&(!f.kind||c.partyKind===f.kind)&&(!f.lawyer||c.lawyerId===f.lawyer)&&(!f.department||c.department===f.department)&&(!f.centre||c.costCentreId===f.centre)
 &&matchesAll(f.q,c.party,c.title,c.number,c.category,c.scope,c.notes,c.phone,c.email,c.lawyer,c.department,c.amount,...extra);

/** «مجمع الدفعات»: the year month by month; each payment marked sent, paid or postponed once it is dealt with. */
export function Board({data,setup,cases,reload}:Ctx){
 const today=data.today,[month,setMonth]=useState(today.slice(0,7)),[f,setF]=useState<BoardFilter>(blankFilter),[page,setPage]=useState(1),[open,setOpenRaw]=useState<Instalment|null>(null),[contract,setContract]=useState<Contract|null>(null);
 const year=month.slice(0,4),months=Array.from({length:12},(_,k)=>year+'-'+String(k+1).padStart(2,'0'));
 const fits=(i:Instalment)=>{const c=contractOf(data,i);return c?.status!=='cancelled'&&contractFits(c,f,[i.amount,i.reference,i.note,i.method])&&(!f.status||(f.status==='late'?i.status!=='paid'&&i.dueDate<today:i.status===f.status))};
 const inMonth=data.instalments.filter(i=>i.dueDate.startsWith(month)&&fits(i)).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.seq-b.seq);
 const {nav,step,enter,openItem}=useListNav(inMonth,open,setOpenRaw);
 const count=(s:InstalmentStatus)=>inMonth.filter(i=>i.status===s).length,total=inMonth.reduce((n,i)=>n+fils(i.amount),0),paid=inMonth.reduce((n,i)=>n+settled(i),0);
 const pages=Math.max(1,Math.ceil(inMonth.length/PER_PAGE)),current=Math.min(page,pages);
 const quick=async(i:Instalment,status:InstalmentStatus)=>{if(status==='postponed'){openItem(i);return}
  try{await financeRequest('set_instalment',{id:i.id,revision:i.revision,status,date:workDate(today)});toast.success(STATUSES[status]);reload()}catch(e){fail(e)}};
 return <>
  <DayBars title={'الدفعات شهراً بشهر · '+year} sub="اضغط شهراً لعرض دفعاته" days={months.map(m=>({label:monthLabel(m).split(' ')[0],value:data.instalments.filter(i=>i.dueDate.startsWith(m)&&fits(i)).length,tone:m<today.slice(0,7)?'grey':'brand',on:m===month,onClick:()=>{setMonth(m);setPage(1)}}))}/>
  <div className="fin-bar"><div className="actions"><button className="btn" onClick={()=>setMonth(String(+year-1)+month.slice(4))}>السنة السابقة</button><button className="btn" onClick={()=>setMonth(today.slice(0,7))}>هذا الشهر</button><button className="btn" onClick={()=>setMonth(String(+year+1)+month.slice(4))}>السنة التالية</button></div></div>
  <ContractFilters data={data} f={f} set={v=>{setF(v);setPage(1)}} statuses={[...Object.entries(STATUSES),['late','متأخرة']] as [string,string][]}/>
  <PulseStrip label={'دفعات '+monthLabel(month)}>
   <PulseTile title={'دفعات '+monthLabel(month)} value={inMonth.length} sub={'بقيمة '+kd(total)+' · سُدد '+percent(paid,total)+'%'} parts={(Object.keys(STATUSES) as InstalmentStatus[]).map(s=>({label:STATUSES[s],value:count(s),tone:STATUS_TONES[s],on:f.status===s,onClick:()=>setF({...f,status:f.status===s?'':s})}))}/>
  </PulseStrip>
  <section className="panel fin-block"><div className="department-toolbar"><h2>{monthLabel(month)}</h2><small className="muted">انتهيت من دفعة؟ اختر: تم الإرسال، تم السداد، أو مؤجل.</small></div>
   {inMonth.length?<ul className="story-list fin-lines" style={{['--cols' as string]:PAY_COLS+' [do] max-content'}}>{inMonth.slice((current-1)*PER_PAGE,current*PER_PAGE).map(i=><li key={i.id} className="fin-line"><PaymentLine i={i} data={data} onOpen={()=>openItem(i)}/>
    {data.canEdit&&<span className="fin-do">{i.status!=='paid'?<><button type="button" className="btn" title="تم الإرسال" onClick={()=>void quick(i,'sent')} disabled={i.status==='sent'}><Send size={13}/> إرسال</button>
     <button type="button" className="btn" title="تم السداد" onClick={()=>void quick(i,'paid')}><CheckCircle2 size={13}/> سداد</button><button type="button" className="btn" title="مؤجل" onClick={()=>void quick(i,'postponed')}><Clock3 size={13}/> تأجيل</button></>
     :<button type="button" className="btn" onClick={()=>void quick(i,'pending')}><RotateCcw size={13}/> تراجع</button>}</span>}</li>)}</ul>:<Empty title="لا دفعات في هذا الشهر" text="اختر شهراً آخر أو غيّر التصفية."/>}
   <PageNavigation page={current} pages={pages} total={inMonth.length} onChange={setPage}/></section>
  {open&&<InstalmentWindow key={open.id+':'+open.revision} ctx={{data,setup,cases,reload}} initial={open} nav={nav} onNavigate={step} enter={enter} onOpenContract={c=>{setOpenRaw(null);setContract(c)}} onClose={()=>setOpenRaw(null)} onSaved={i=>{reload();setOpenRaw(i)}}/>}
  {contract&&<ContractWindow key={windowKey(data,contract)} ctx={{data,setup,cases,reload}} initial={contract} onClose={()=>setContract(null)} onSaved={c=>{reload();setContract(c)}} onOpenInstalment={i=>{setContract(null);setOpenRaw(i)}}/>}
 </>;
}

/** The contracts, companies and individuals apart (the accountant's wish), with every filter. */
export function Contracts({data,setup,cases,reload}:Ctx){
 const [tab,setTab]=useKeptState<PartyKind>('finance-contracts-tab','company'),[f,setF]=useState<BoardFilter>(blankFilter),[caseLink,setCaseLink]=useState(''),[page,setPage]=useState(1),[open,setOpenRaw]=useState<Contract|null>(null),[pay,setPay]=useState<Instalment|null>(null);
 const today=data.today;
 const list=data.contracts.filter(c=>c.partyKind===tab&&contractFits(c,{...f,kind:''})&&(!f.status||c.status===f.status)&&(!caseLink||(caseLink==='yes'?c.caseIds.length>0:c.caseIds.length===0)));
 const {nav,step,enter,openItem}=useListNav(list,open,setOpenRaw);
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages),n=(k:PartyKind)=>data.contracts.filter(c=>c.partyKind===k).length;
 const stats=(c:Contract)=>{const ins=data.instalments.filter(i=>i.contractId===c.id);return {paid:ins.reduce((s,i)=>s+settled(i),0),late:ins.filter(i=>i.status!=='paid'&&i.dueDate<today).length,count:ins.length}};
 return <>
  <div className="fin-bar"><div className="department-tabs view-switch" role="group" aria-label="نوع الطرف">{(['company','individual'] as const).map(k=><button key={k} type="button" className={tab===k?'active':''} aria-pressed={tab===k} onClick={()=>glide(()=>{setTab(k);setPage(1)})}>{k==='company'?'عقود الشركات':'عقود الأفراد'} <small>({n(k)})</small></button>)}</div>
   {data.canEdit&&<div className="actions"><button className="btn primary" onClick={()=>openItem(blankContract('income',tab,workDate(today)))}><Plus size={15}/> عقد موكل</button><button className="btn" onClick={()=>openItem(blankContract('expense',tab,workDate(today)))}><Plus size={15}/> التزام على المكتب</button></div>}</div>
  <ContractFilters data={data} f={{...f,kind:''}} set={v=>{setF(v);setPage(1)}} statuses={Object.entries(CONTRACT_STATES)}/>
  <div className="department-filters"><OfficeSelect label="الربط بقضية" value={caseLink} onChange={v=>{setCaseLink(v);setPage(1)}} empty="الكل" options={[['yes','مرتبط بقضية'],['no','غير مرتبط (مثل إقرار دين)']]}/></div>
  <section className="panel fin-block">
   {list.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[who] minmax(170px,1.5fr) [what] minmax(120px,1fr) [when] max-content [amount] max-content [paid] minmax(90px,max-content) [by] minmax(90px,.8fr) [state] max-content'}}>
    <li className="story-head" aria-hidden><span>الطرف</span><span>العقد</span><span>المدة</span><span>القيمة</span><span>المسدد</span><span>المسؤول</span><span>الحالة</span></li>
    {list.slice((current-1)*PER_PAGE,current*PER_PAGE).map(c=>{const s=stats(c),total=fils(c.amount);return <li key={c.id}><button type="button" className={'story-row '+(c.status!=='active'?'':s.late?'e-red':'e-green')} onClick={()=>openItem(c)}>
     <span><b>{c.party}</b>{(c.phone||c.email)&&<small className="muted"> · <bdi>{c.phone||c.email}</bdi></small>}</span><span>{c.title||SIDES[c.side]}<small className="muted"> · {SIDE_SHORT[c.side]}</small></span>
     <span className="story-num">{formatDate(c.startDate)}<small> ← {formatDate(c.endDate||defaultEnd(c.startDate))}</small></span><span><Money f={total} strong/><small className="muted"> {FREQUENCIES[c.frequency]}</small></span>
     <span><Money f={s.paid}/> <small className="muted">{percent(s.paid,total)}%</small></span><span>{c.lawyer||c.department||'—'}</span><span><span className={'tag '+(c.status==='active'?'green':'')}>{CONTRACT_STATES[c.status]}</span>{s.late>0&&<small className="office-alert"> {s.late} متأخرة</small>}</span></button></li>})}</ul>
    :<Empty title={tab==='company'?'لا عقود شركات':'لا عقود أفراد'} text="أضف عقداً أو غيّر التصفية."/>}
   <PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/></section>
  {open&&<ContractWindow key={windowKey(data,open)} ctx={{data,setup,cases,reload}} initial={open} nav={nav} onNavigate={step} enter={enter} onClose={()=>setOpenRaw(null)} onSaved={c=>{reload();setOpenRaw(c)}} onOpenInstalment={i=>{setOpenRaw(null);setPay(i)}}/>}
  {pay&&<InstalmentWindow key={pay.id+':'+pay.revision} ctx={{data,setup,cases,reload}} initial={pay} onOpenContract={c=>{setPay(null);setOpenRaw(c)}} onClose={()=>setPay(null)} onSaved={i=>{reload();setPay(i)}}/>}
 </>;
}

type Row={id:string;dueDate:string;amount:string;status:InstalmentStatus};
/** A contract: the party and how to reach them, what it is for, its value and schedule, who is responsible, attachments; printed as the client's card. */
export function ContractWindow({ctx,initial,onClose,onSaved,onOpenInstalment,nav,onNavigate,enter}:{ctx:Ctx;initial:Contract;onClose:()=>void;onSaved:(c:Contract)=>void;onOpenInstalment:(i:Instalment)=>void;nav?:Parameters<typeof RecordWindow>[0]['nav'];onNavigate?:(d:'prev'|'next')=>void;enter?:Parameters<typeof RecordWindow>[0]['enter']}){
 const {data,setup,cases,reload}=ctx,isNew=!initial.id,existing=data.instalments.filter(i=>i.contractId===initial.id).sort((a,b)=>a.seq-b.seq);
 const [d,setD]=useState(initial),[rows,setRows]=useState<Row[]>(()=>isNew?buildSchedule(initial.startDate,initial.endDate,initial.frequency,initial.amount||'0').map(r=>({...r,id:'',status:'pending' as const})):existing.map(i=>({id:i.id,dueDate:i.dueDate,amount:plain(fils(i.amount)),status:i.status})));
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[schedDirty,setSchedDirty]=useState(isNew),[addCase,setAddCase]=useState(''),[confirmRepeat,setConfirmRepeat]=useState(false);
 // A fee contract covers one case, under a number no other case has; left blank it takes the next (owner, 19 December 2026).
 const fee=d.side==='income',[nextNumber,setNextNumber]=useState('');
 useEffect(()=>{if(!fee||d.number.trim())return;let live=true;contractRequest<{next:string}>('next').then(r=>{if(live)setNextNumber(r.next)},()=>{});return()=>{live=false}},[fee,d.number]);
 const set=<K extends keyof Contract>(k:K,v:Contract[K])=>setD(x=>({...x,[k]:v}));
 const pickClient=(name:string)=>{const c=data.clients.find(x=>x.name===name);setD(x=>({...x,party:name,...(c?{clientEntityId:c.id,phone:x.phone||c.phones[0]||'',email:x.email||c.email,partyKind:c.kind==='individual'?'individual':x.partyKind}:{clientEntityId:''})}))};
 const regen=()=>{const kept=rows.filter(r=>r.status!=='pending');const fresh=buildSchedule(d.startDate,d.endDate,d.frequency,plain(Math.max(0,fils(d.amount)-kept.reduce((n,r)=>n+fils(r.amount),0)))).filter(r=>!kept.some(k=>k.dueDate===r.dueDate));
  setRows([...kept,...fresh.map(r=>({...r,id:'',status:'pending' as const}))].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)));setSchedDirty(true)};
 const sched=rows.reduce((n,r)=>n+fils(r.amount),0),total=fils(d.amount),badRow=rows.some(r=>!r.dueDate||!isMoney(r.amount));
 const repeats=isNew?similar(data.contracts,{...d,id:'__new'},c=>({party:c.party,amount:c.amount,date:c.startDate,ref:c.number})):[];
 const needs=[!d.party.trim()&&'اكتب اسم الطرف',!d.startDate&&'اختر بداية العقد',!isMoney(d.amount||'')&&'أدخل قيمة العقد (أرقام وحتى ثلاث خانات عشرية)',badRow&&'راجع تواريخ الدفعات ومبالغها',
  rows.length>0&&sched!==total&&`مجموع الدفعات ${kd(sched)} لا يساوي قيمة العقد ${kd(total)}`].filter(Boolean) as string[];
 const dirty=JSON.stringify(d)!==JSON.stringify(initial)||schedDirty;
 async function save(){if(needs.length)return;if(repeats.length&&!confirmRepeat){setConfirmRepeat(true);return}
  setBusy(true);setError('');try{const r=await financeRequest<{contract:Contract;instalments:Instalment[]}>('save_contract',{contract:d,instalments:rows.filter(r=>r.status==='pending'||r.id).map(r=>({id:r.id,dueDate:r.dueDate,amount:r.amount}))});
   toast.success('حُفظ العقد وجدول دفعاته');setSchedDirty(false);onSaved(r.contract)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function remove(){if(!confirm('حذف هذا العقد ودفعاته؟'))return;setBusy(true);try{await financeRequest('delete_contract',{id:d.id});toast.success('حُذف العقد');reload();onClose()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const caseLabel=(id:string)=>{const c=cases.find(x=>x.id===id);return c?(c.code||c.autoNumber||'بلا كود')+' · '+(c.clientEntityName||c.client)+' / '+c.opponent:id};
 const printCard=()=>print(contractCardHtml({party:d.party,kind:PARTY_KINDS[d.partyKind],side:SIDES[d.side],title:d.title,number:d.number,start:d.startDate,end:d.endDate||defaultEnd(d.startDate),frequency:FREQUENCIES[d.frequency],amount:total,
  phone:d.phone,email:d.email,lawyer:data.people.find(p=>p.id===d.lawyerId)?.name||'',department:d.department,cases:d.caseIds.map(caseLabel).join('، '),scope:d.scope,notes:d.notes,status:CONTRACT_STATES[d.status],
  schedule:existing.map(i=>({seq:i.seq,due:i.dueDate,amount:fils(i.amount),status:STATUSES[i.status],paidOn:i.paidOn||''}))},nowText()));
 const printStatement=()=>print(statementHtml({party:d.party,scope:(d.title||SIDES[d.side])+(d.number?' رقم '+d.number:''),lines:existing.flatMap(i=>[{date:i.dueDate,text:'دفعة '+i.seq+' مستحقة',due:fils(i.amount),paid:0},...(i.status==='paid'?[{date:i.paidOn||i.dueDate,text:'سداد الدفعة '+i.seq+(i.reference?' · '+i.reference:''),due:0,paid:settled(i)}]:[])]).sort((a,b)=>a.date.localeCompare(b.date))},nowText()));
 const accounts=setup.accounts.filter(a=>!a.deprecated&&(d.side==='income'?a.type.startsWith('income'):a.type.startsWith('expense')||a.type.startsWith('liability')||a.type.startsWith('asset_prepay')));
 return <RecordWindow eyebrow={isNew?(d.side==='income'?'عقد موكل جديد':'التزام جديد على المكتب'):SIDES[d.side]} title={d.party||'طرف غير مسجل'} subtitle={[d.title,PARTY_KINDS[d.partyKind],d.number&&'رقم '+d.number].filter(Boolean).join(' · ')}
  badges={<span className={'tag '+(d.status==='active'?'green':'')}>{CONTRACT_STATES[d.status]}</span>}
  facts={[['القيمة',<Money key="v" f={total}/>],['الدورية',FREQUENCIES[d.frequency]],['من',formatDate(d.startDate)],['إلى',formatDate(d.endDate||defaultEnd(d.startDate))],['الدفعات',String(rows.length)],...(initial.createdBy?[['أنشأه',initial.createdBy] as [string,string]]:[])]}
  quick={!isNew?<><button type="button" className="btn" onClick={printCard}><Printer size={15}/> بطاقة التعاقد</button><button type="button" className="btn" onClick={printStatement}><FileText size={15}/> كشف حساب</button></>:undefined}
  nav={nav} onNavigate={onNavigate} enter={enter} unit="العقد" dirty={dirty&&data.canEdit} busy={busy} onSave={data.canEdit?()=>void save():undefined} onClose={onClose} needs={data.canEdit?needs:[]}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>{confirmRepeat?'حفظ رغم التشابه':'حفظ العقد'}</button>}{!isNew&&data.canEdit&&<button type="button" className="btn" disabled={busy} onClick={()=>void remove()}><Trash2 size={14}/> حذف</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  {repeats.length>0&&<p className="notice" role="alert">تنبيه تكرار: يوجد عقد مشابه ({repeats.map(r=>r.party+' · '+formatDate(r.startDate)+' · '+kd(fils(r.amount))).join('؛ ')}). تأكد قبل الحفظ.</p>}
  <fieldset disabled={busy||!data.canEdit} className="form-grid">
   <OfficeSelect label="نوع العقد" value={d.side} onChange={v=>set('side',(v||'income') as Side)} options={Object.entries(SIDES)}/>
   <OfficeSelect label="الطرف" value={d.partyKind} onChange={v=>set('partyKind',(v||'company') as PartyKind)} options={[['company','شركة'],['individual','فرد']]}/>
   <Field label={d.side==='income'?'الموكل':'الجهة المستفيدة'} value={d.party} onChange={pickClient} suggestions={data.clients.map(c=>c.name)}/>
   <PickOrType label="موضوع العقد" value={d.title} onChange={v=>set('title',v)} options={CONTRACT_TITLES}/>
   <Field label="رقم العقد" value={d.number} onChange={v=>set('number',v)} placeholder={fee&&nextNumber?'تلقائياً: '+nextNumber:undefined}/><Field label="الهاتف" value={d.phone} onChange={v=>set('phone',v)}/><Field label="البريد الإلكتروني" value={d.email} onChange={v=>set('email',v)}/>
   <DateField label="بداية العقد" value={d.startDate} onChange={v=>set('startDate',v)}/><DateField label="نهاية العقد" value={d.endDate||''} onChange={v=>set('endDate',v||null)}/>
   <Field label="قيمة العقد (د.ك)" value={d.amount} onChange={v=>set('amount',v)} placeholder="0.000"/>
   <OfficeSelect label="الدورية" value={d.frequency} onChange={v=>set('frequency',(v||'monthly') as Frequency)} options={Object.entries(FREQUENCIES)}/>
   <OfficeSelect label="المحامي / المستشار المسؤول" value={d.lawyerId} onChange={v=>set('lawyerId',v)} empty="غير محدد" options={data.people.filter(p=>p.legal||p.id===d.lawyerId).map(p=>[p.id,p.name])}/>
   <Field label="القسم" value={d.department} onChange={v=>set('department',v)} suggestions={data.departments}/>
   <OfficeSelect label="الحساب (الأتعاب أو المصروف)" value={d.accountId} onChange={v=>set('accountId',v)} empty="غير محدد" options={accounts.map(a=>[a.id,a.code+' · '+a.name])}/>
   <OfficeSelect label="مركز التكلفة" value={d.costCentreId} onChange={v=>set('costCentreId',v)} empty="غير محدد" options={data.costCentres.filter(c=>c.active||c.id===d.costCentreId).map(c=>[c.id,(c.code?c.code+' · ':'')+c.name])}/>
   <OfficeSelect label="حالة العقد" value={d.status} onChange={v=>set('status',(v||'active') as Contract['status'])} options={Object.entries(CONTRACT_STATES)}/>
   <Field label="نطاق العمل" value={d.scope} onChange={v=>set('scope',v)} multiline wide/><Field label="ملاحظات" value={d.notes} onChange={v=>set('notes',v)} multiline wide/>
  </fieldset>
  <section className="fin-cases"><h3>{fee?'القضية المرتبطة':'القضايا المرتبطة'} <small className="muted">{fee?'(قضية واحدة لكل عقد أتعاب؛ يظهر العقد في بطاقة «عقد الأتعاب» للقضية. اختياري: إقرار الدين مثلاً لا قضية له)':'(اختياري)'}</small></h3>
   {d.caseIds.length>0&&<ul className="chip-list">{d.caseIds.map(id=><li key={id} className="tag">{caseLabel(id)}{data.canEdit&&<button type="button" className="icon-btn" aria-label="إزالة القضية" onClick={()=>set('caseIds',d.caseIds.filter(x=>x!==id))}>×</button>}</li>)}</ul>}
   {data.canEdit&&<FilterSelect label={fee?(d.caseIds.length?'تغيير القضية':'ربط قضية'):'ربط قضية'} value={addCase} onChange={v=>{if(v&&!d.caseIds.includes(v))set('caseIds',fee?[v]:[...d.caseIds,v]);setAddCase('')}} empty="اختر قضية" options={cases.filter(c=>!c.archived&&!d.caseIds.includes(c.id)).map(c=>({value:c.id,label:caseLabel(c.id)}))}/>}</section>
  <section className="fin-schedule"><div className="department-toolbar"><h3>جدول الدفعات <small className="muted">{rows.length} دفعة · المجموع <bdi dir="ltr">{kd(sched)}</bdi></small></h3>
   {data.canEdit&&<button type="button" className="btn" onClick={regen}><RotateCcw size={14}/> توزيع الدفعات من القيمة والدورية</button>}</div>
   {rows.length?<table className="office-table fin-table"><thead><tr><th>#</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th><th/></tr></thead><tbody>{rows.map((r,k)=>{const ins=existing.find(i=>i.id===r.id),locked=r.status!=='pending';return <tr key={r.id||'n'+k}>
    <td>{k+1}</td><td>{locked?formatDate(r.dueDate):<CompactDate label={'تاريخ الدفعة '+(k+1)} value={r.dueDate} disabled={!data.canEdit} onChange={v=>{if(!v)return;setRows(rows.map((x,j)=>j===k?{...x,dueDate:v}:x));setSchedDirty(true)}}/>}</td>
    <td>{locked?<Money f={fils(r.amount)}/>:<input inputMode="decimal" dir="ltr" aria-label={'مبلغ الدفعة '+(k+1)} value={r.amount} disabled={!data.canEdit} onChange={e=>{setRows(rows.map((x,j)=>j===k?{...x,amount:e.target.value}:x));setSchedDirty(true)}}/>}</td>
    <td><span className={'tag fin-'+STATUS_TONES[r.status]}>{STATUSES[r.status]}</span></td>
    <td className="actions">{ins&&<button type="button" className="btn row-open" onClick={()=>onOpenInstalment(ins)}>فتح</button>}{!locked&&data.canEdit&&<button type="button" className="icon-btn" aria-label={'حذف الدفعة '+(k+1)} onClick={()=>{setRows(rows.filter((_,j)=>j!==k));setSchedDirty(true)}}><Trash2 size={13}/></button>}</td></tr>})}</tbody></table>:<p className="muted">لا دفعات: أدخل القيمة والدورية ثم «توزيع الدفعات».</p>}
   {data.canEdit&&<button type="button" className="btn" onClick={()=>{setRows([...rows,{id:'',dueDate:workDate(data.today),amount:'0.000',status:'pending'}]);setSchedDirty(true)}}><Plus size={14}/> دفعة</button>}
   {!isNew&&dirty&&schedDirty&&<p className="muted">الدفعات المرسلة أو المسددة لا تتغير؛ يُعاد توزيع ما ينتظر فقط.</p>}</section>
  {!isNew&&<Attachments kind="contract" ownerId={d.id} files={data.contracts.find(x=>x.id===d.id)?.files||initial.files} canEdit={data.canEdit} name={['عقد',d.party,d.title,d.number]} onChanged={reload}/>}
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

/** A payment: mark it sent, paid (how and with what reference) or postponed (to when); its voucher, attachments and contract. */
export function InstalmentWindow({ctx,initial,onClose,onSaved,onOpenContract,nav,onNavigate,enter}:{ctx:Ctx;initial:Instalment;onClose:()=>void;onSaved:(i:Instalment)=>void;onOpenContract:(c:Contract)=>void;nav?:Parameters<typeof RecordWindow>[0]['nav'];onNavigate?:(d:'prev'|'next')=>void;enter?:Parameters<typeof RecordWindow>[0]['enter']}){
 const {data,reload}=ctx,c=contractOf(data,initial),today=data.today,wd=workDate(today);
 const [choice,setChoice]=useState<InstalmentStatus|''>(''),[date,setDate]=useState(wd),[to,setTo]=useState(''),[amount,setAmount]=useState(plain(fils(initial.amount))),[method,setMethod]=useState(initial.method||'تحويل بنكي'),[reference,setReference]=useState(initial.reference),[note,setNote]=useState(initial.note),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const needs=choice==='postponed'&&!to?['اختر التاريخ الجديد للدفعة']:choice==='paid'&&!isMoney(amount)?['أدخل المبلغ المسدد']:[];
 async function save(status:InstalmentStatus){setBusy(true);setError('');try{const r=await financeRequest<Instalment>('set_instalment',{id:initial.id,revision:initial.revision,status,date,postponedTo:to,paidAmount:amount,method,reference,note});
  toast.success(status==='pending'?'أُعيدت الدفعة إلى الانتظار':STATUSES[status]);onSaved(r)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const voucher=()=>c&&print(paymentVoucherHtml({receipt:c.side==='income',number:initial.reference,date:initial.paidOn||today,party:c.party,amount:settled(initial)||fils(initial.amount),method:initial.method,reference:initial.reference,
  about:(c.title||SIDES[c.side])+(c.frequency!=='once'?' · الدفعة '+initial.seq+' المستحقة في '+formatDate(initial.dueDate):''),contract:c.number,note:initial.note},nowText()));
 const left=daysBetween(today,initial.dueDate);
 return <RecordWindow size="compact" eyebrow={c?SIDES[c.side]:'دفعة'} title={<span dir="ltr">{kd(fils(initial.amount))}</span>} subtitle={(c?.party||'')+(c&&c.frequency!=='once'?' · الدفعة '+initial.seq:'')}
  badges={<span className={'tag fin-'+STATUS_TONES[initial.status]}>{STATUSES[initial.status]}</span>}
  facts={[['الاستحقاق',formatDate(initial.dueDate)],['المتبقي',initial.status==='paid'?'سُددت':daysText(left)],...(initial.originalDue?[['الاستحقاق الأصلي',formatDate(initial.originalDue)] as [string,string]]:[]),
   ...(initial.sentOn?[['أُرسلت',formatDate(initial.sentOn)] as [string,string]]:[]),...(initial.paidOn?[['سُددت',formatDate(initial.paidOn)] as [string,string]]:[]),...(initial.updatedBy?[['آخر تعديل',initial.updatedBy] as [string,string]]:[])]}
  quick={<>{c&&<button type="button" className="btn" onClick={()=>onOpenContract(c)}>فتح العقد</button>}{initial.status==='paid'&&<button type="button" className="btn" onClick={voucher}><Printer size={15}/> {c?.side==='income'?'سند قبض':'سند صرف'}</button>}</>}
  nav={nav} onNavigate={onNavigate} enter={enter} unit="الدفعة" busy={busy} onClose={onClose} needs={needs}
  footer={<button type="button" className="btn" onClick={onClose}>إغلاق</button>}>
  {data.canEdit&&<section className="fin-choose"><h3>{initial.status==='paid'?'سُددت هذه الدفعة':'انتهيت منها؟ اختر'}</h3>
   <div className="fin-choices" role="group" aria-label="حالة الدفعة">
    {([['sent','تم الإرسال',Send],['paid','تم السداد',CheckCircle2],['postponed','مؤجل',Clock3]] as const).map(([k,l,Icon])=><button key={k} type="button" className={'fin-choice fin-'+STATUS_TONES[k]+(choice===k?' on':'')} aria-pressed={choice===k} onClick={()=>setChoice(k)}><Icon size={18}/>{l}</button>)}
    {initial.status!=='pending'&&<button type="button" className={'fin-choice'+(choice==='pending'?' on':'')} onClick={()=>setChoice('pending')}><RotateCcw size={18}/>إعادة إلى الانتظار</button>}</div>
   {choice&&<div className="form-grid">
    {choice!=='postponed'&&choice!=='pending'&&<DateField label={choice==='paid'?'تاريخ السداد':'تاريخ الإرسال'} value={date} onChange={setDate}/>}
    {choice==='postponed'&&<DateField label="التاريخ الجديد" value={to} onChange={setTo}/>}
    {choice==='paid'&&<><Field label="المبلغ المسدد" value={amount} onChange={setAmount}/><PickOrType label="طريقة الدفع" value={method} onChange={setMethod} options={['تحويل بنكي','شيك','نقداً','كي نت','رابط دفع']}/></>}
    {choice!=='pending'&&<Field label="المرجع (رقم الإيصال أو الشيك أو التحويل)" value={reference} onChange={setReference}/>}
    <Field label="ملاحظة" value={note} onChange={setNote} multiline wide/>
    <div className="actions wide"><button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save(choice)}>حفظ: {choice==='pending'?'بانتظار':STATUSES[choice]}</button></div></div>}</section>}
  {initial.note&&!choice&&<p className="muted">ملاحظة: {initial.note}</p>}
  <Attachments kind="instalment" ownerId={initial.id} files={data.instalments.find(x=>x.id===initial.id)?.files||initial.files} canEdit={data.canEdit} name={[c?.side==='income'?'إيصال قبض':'إيصال صرف',c?.party,'دفعة '+initial.seq,initial.paidOn||initial.dueDate]} onChanged={reload}/>
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

/** Before a voucher is saved: the same partner and amount within ten days, or the same reference, already in the books («warn for repetition»). */
export function RepeatWarning({partnerId,amount,date,reference,excludeId}:{partnerId:string;amount:string;date:string;reference:string;excludeId:string}){
 const [hits,setHits]=useState<{id:string;name:string;date:string;ref:string;amount:string;state:string}[]>([]);
 const key=[partnerId,amount,date,reference.trim(),excludeId].join('|'),ready=!!reference.trim()||(!!partnerId&&fils(amount)>0&&!!date);
 useEffect(()=>{if(!ready)return;let live=true;const t=setTimeout(()=>{financeRequest<typeof hits>('similar_moves',{partnerId,amount:plain(fils(amount)),date,ref:reference,excludeId}).then(r=>{if(live)setHits(r)},()=>{})},400);return()=>{live=false;clearTimeout(t)}},[key,ready,partnerId,amount,date,reference,excludeId]);
 const shown=ready?hits:[];
 return shown.length?<p className="notice" role="alert">تنبيه تكرار: {shown.map(h=>(h.name==='/'?'مسودة':h.name)+' · '+formatDate(h.date)+' · '+kd(fils(h.amount))+(h.ref?' · '+h.ref:'')).join('؛ ')}. تأكد أنه ليس السند نفسه قبل الحفظ.</p>:null;
}
