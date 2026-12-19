import {useEffect,useState} from 'react';
import {Printer,Download} from 'lucide-react';
import {financeRequest} from '@/lib/local-auth';
import {formatDate} from '@/lib/domain';
import type {BooksSetup} from '@/lib/books';
import {SIDES,STATUSES,daysBetween,fils,kd,matchesAll,percent,periodOf,type Contract,type Facts,type FinanceData,type Instalment,type Period,PERIODS} from '@/lib/finance';
import {detailedReceiptHtml,statementHtml} from '@/lib/finance-print';
import {listHtml} from '@/lib/print';
import {Field,DateField,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import PageNavigation from '../page-navigation';
import {PulseStrip,PulseTile} from '../pulse';
import {exportCsv} from './shared';
import {Drill,Money,PER_PAGE,nowText,print,type DrillRow} from './finance';

/** The figures from the cases and the books, loaded when a report first needs them. */
export function useFacts(version:number){
 const [facts,setFacts]=useState<Facts|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;financeRequest<Facts>('facts').then(f=>{if(live){setFacts(f);setError('')}},e=>{if(live)setError((e as Error).message)});return()=>{live=false}},[version]);
 return {facts,error};
}
const settledF=(i:Instalment)=>i.status==='paid'?fils(i.paidAmount||i.amount):0;
const leftF=(i:Instalment)=>i.status==='paid'?0:fils(i.amount);
type Col={key:string;label:string;width:string;money?:boolean};
type Line={key:string;cells:Record<string,React.ReactNode>;text:Record<string,string>;tone?:string;onOpen?:()=>void;search:string};
/** A report's table: every column filterable by the search box, pages of fifteen, printed or exported as it is shown. */
function ReportTable({title,scope,cols,lines,totals,canExport,extraFilters,empty}:{title:string;scope:string;cols:Col[];lines:Line[];totals?:[string,string][];canExport:boolean;extraFilters?:React.ReactNode;empty:string}){
 const [q,setQ]=useState(''),[page,setPage]=useState(1),shown=lines.filter(l=>matchesAll(q,l.search)),pages=Math.max(1,Math.ceil(shown.length/PER_PAGE)),current=Math.min(page,pages);
 const printIt=()=>print(listHtml(title,scope,cols.map(c=>c.label),shown.map(l=>cols.map(c=>l.text[c.key]??'')),nowText(),'',totals||[]));
 const csv=()=>void exportCsv('accounting','Mawatheeq-'+title.replace(/\s+/g,'-'),[cols.map(c=>c.label),...shown.map(l=>cols.map(c=>l.text[c.key]??''))]).catch(()=>{});
 return <><div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={q} onChange={v=>{setQ(v);setPage(1)}}/>{extraFilters}
  <div className="actions"><button className="btn" onClick={printIt}><Printer size={15}/> طباعة</button>{canExport&&<button className="btn" onClick={csv}><Download size={15}/> تصدير</button>}</div></div>
  <section className="panel fin-block">{shown.length?<ul className="story-list fin-lines" style={{['--cols' as string]:cols.map(c=>`[${c.key}] ${c.width}`).join(' ')}}>
   <li className="story-head" aria-hidden>{cols.map(c=><span key={c.key}>{c.label}</span>)}</li>
   {shown.slice((current-1)*PER_PAGE,current*PER_PAGE).map(l=><li key={l.key}>{l.onOpen?<button type="button" className={'story-row '+(l.tone||'')} onClick={l.onOpen}>{cols.map(c=><span key={c.key}>{l.cells[c.key]??l.text[c.key]}</span>)}</button>
    :<div className={'story-row '+(l.tone||'')} style={{cursor:'default'}}>{cols.map(c=><span key={c.key}>{l.cells[c.key]??l.text[c.key]}</span>)}</div>}</li>)}</ul>:<Empty text={empty}/>}
   <PageNavigation page={current} pages={pages} total={shown.length} onChange={setPage}/>
   {totals&&totals.length>0&&<p className="fin-totals">{totals.map(([k,v])=><span key={k}>{k}: <b dir="ltr">{v}</b></span>)}</p>}</section></>;
}
const instalmentRows=(data:FinanceData,list:Instalment[],today:string):DrillRow[]=>list.map(i=>{const c=data.contracts.find(x=>x.id===i.contractId);return {key:i.id,tone:i.status==='paid'?'e-green':i.dueDate<today?'e-red':'',
 cells:[<b key="p">{c?.party}</b>,c?.title||(c?SIDES[c.side]:''),formatDate(i.dueDate),<Money key="a" f={fils(i.amount)}/>,STATUSES[i.status],i.paidOn?formatDate(i.paidOn):'']}});
const INST_HEAD=['الطرف','العقد','الاستحقاق','المبلغ','الحالة','السداد'],INST_COLS='[p] minmax(140px,1.3fr) [c] minmax(100px,1fr) [d] max-content [a] max-content [s] max-content [o] max-content';

export type ReportKind='lawyers'|'expenses'|'clients'|'centres'|'payments'|'dues'|'execution'|'statement';
export const REPORT_PAGES:[ReportKind,string,string][]=[
 ['clients','الموكلون (بعقود وبدون)','كل موكل: عقوده وأتعابه وما حُصّل وما تبقى، وقضاياه كل سنة.'],
 ['lawyers','المحامون والمستشارون','قضايا كل محامٍ ومستشار وموكلوه وعقوده وأتعابها.'],
 ['expenses','المصروفات','التزامات المكتب ومصروفات العاملين حسب النوع والجهة، بنسبها.'],
 ['centres','مراكز التكلفة والشركات','لكل شركة: قضاياها في السنة، والأتعاب وحساباتها، والمسؤول عنها.'],
 ['payments','المدفوعات والمقبوضات','كل ما دُفع وقُبض في فترة: الدفعات والسندات والشيكات.'],
 ['dues','الاستحقاقات','ما لم يُسدد بعد، حسب أيام التأخير ولمن.'],
 ['execution','كشف قضايا التنفيذ','قضايا التنفيذ لكل موكل ومحامٍ، وحالتها وما يتصل بها من أتعاب.'],
 ['statement','كشف حساب','كشف حساب أي طرف: موكل، مورد، جهة، موظف؛ وإيصال تفصيلي بالأتعاب والمصروفات.'],
];

/** The office's reports (the accountant's list, with what «الشامل» keeps: payments, dues, case expenses, statements). */
export function OfficeReports({kind,data,setup,version,canExport}:{kind:ReportKind;data:FinanceData;setup:BooksSetup;version:number;canExport:boolean}){
 const {facts,error}=useFacts(version),today=data.today,[year,setYear]=useState(today.slice(0,4)),[drill,setDrill]=useState<{title:string;rows:DrillRow[]}|null>(null);
 const [withContract,setWithContract]=useState(''),[period,setPeriod]=useState<Period>('month'),[at,setAt]=useState(today),[party,setParty]=useState(''),[from,setFrom]=useState(today.slice(0,4)+'-01-01'),[to,setTo]=useState(today),[execStatus,setExecStatus]=useState('');
 if(error)return <p className="notice" role="alert">{error}</p>;
 if(!facts)return <p role="status">جارٍ تجميع الأرقام…</p>;
 const years=[...new Set([today.slice(0,4),...facts.byClient.map(x=>x.year).filter(y=>/^\d{4}$/.test(y)),...data.instalments.map(i=>i.dueDate.slice(0,4))])].sort().reverse();
 const yearSel=<OfficeSelect label="السنة" value={year} onChange={v=>setYear(v||today.slice(0,4))} options={years.map(y=>[y,y])}/>;
 const live=data.contracts.filter(c=>c.status!=='cancelled');
 const insOf=(cs:Contract[])=>{const ids=new Set(cs.map(c=>c.id));return data.instalments.filter(i=>ids.has(i.contractId))};
 const money=(f:number)=>({node:<Money f={f}/>,text:kd(f)});
 const clientName=(id:string)=>data.clients.find(c=>c.id===id)?.name||'';
 const open=(title:string,list:Instalment[])=>setDrill({title,rows:instalmentRows(data,list,today)});
 let body:React.ReactNode=null;

 if(kind==='clients'){
  const names=new Map<string,{name:string;entityId:string}>();
  for(const c of live.filter(c=>c.side==='income'))names.set(c.clientEntityId||'n:'+c.party,{name:c.party,entityId:c.clientEntityId});
  for(const x of facts.byClient)if(!names.has(x.entityId))names.set(x.entityId,{name:clientName(x.entityId)||'—',entityId:x.entityId});
  const lines:Line[]=[...names.entries()].map(([key,v])=>{const cs=live.filter(c=>c.side==='income'&&(v.entityId?c.clientEntityId===v.entityId:c.party===v.name)),ins=insOf(cs).filter(i=>i.dueDate.startsWith(year)),
   caseRow=facts.byClient.filter(x=>x.entityId===v.entityId),inYear=caseRow.find(x=>x.year===year),total=ins.reduce((n,i)=>n+fils(i.amount),0),paid=ins.reduce((n,i)=>n+settledF(i),0),client=data.clients.find(c=>c.id===v.entityId);
   const contact=[client?.phones[0]||cs[0]?.phone||'',client?.email||cs[0]?.email||''].filter(Boolean).join(' · ');
   return {key,search:[v.name,contact,cs.map(c=>c.title+' '+c.lawyer).join(' ')].join(' '),tone:cs.length?'e-green':'',onOpen:ins.length?()=>open('دفعات '+v.name+' '+year,ins):undefined,
    cells:{name:<b>{v.name}</b>,total:money(total).node,paid:money(paid).node,left:money(total-paid).node},
    text:{name:v.name,contact,contracts:cs.length?cs.length+' عقد':'بدون عقد',cases:String(inYear?.cases||0),all:String(caseRow.reduce((n,x)=>n+x.cases,0)),lawyers:[...new Set(caseRow.flatMap(x=>x.lawyers).concat(cs.map(c=>c.lawyer).filter(Boolean)))].slice(0,3).join('، '),total:kd(total),paid:kd(paid),left:kd(total-paid)},
    has:cs.length>0} as Line&{has:boolean}}).filter(l=>!withContract||(withContract==='yes'?(l as Line&{has:boolean}).has:!(l as Line&{has:boolean}).has)).sort((a,b)=>Number(b.text.all)-Number(a.text.all));
  const sum=(k:'total'|'paid')=>lines.reduce((n,l)=>n+fils(l.text[k].replace(/,/g,'')),0);
  body=<><PulseStrip label="الموكلون"><PulseTile title="الموكلون" value={names.size} parts={[{label:'بعقود',value:[...names.values()].filter(v=>live.some(c=>c.side==='income'&&(v.entityId?c.clientEntityId===v.entityId:c.party===v.name))).length,tone:'green',on:withContract==='yes',onClick:()=>setWithContract(withContract==='yes'?'':'yes')},
   {label:'بدون عقود',value:[...names.values()].filter(v=>!live.some(c=>c.side==='income'&&(v.entityId?c.clientEntityId===v.entityId:c.party===v.name))).length,tone:'grey',on:withContract==='no',onClick:()=>setWithContract(withContract==='no'?'':'no')}]}/></PulseStrip>
   <ReportTable title="تقرير الموكلين" scope={year+(withContract==='yes'?' · بعقود':withContract==='no'?' · بدون عقود':'')} canExport={canExport} empty="لا موكلين مطابقين."
    extraFilters={<>{yearSel}<OfficeSelect label="العقود" value={withContract} onChange={setWithContract} empty="الكل" options={[['yes','بعقود'],['no','بدون عقود']]}/></>}
    cols={[{key:'name',label:'الموكل',width:'minmax(150px,1.4fr)'},{key:'contact',label:'الهاتف والبريد',width:'minmax(120px,1fr)'},{key:'contracts',label:'العقود',width:'max-content'},{key:'cases',label:'قضايا '+year,width:'max-content'},{key:'all',label:'كل القضايا',width:'max-content'},
     {key:'lawyers',label:'المحامون',width:'minmax(110px,1fr)'},{key:'total',label:'أتعاب '+year,width:'max-content'},{key:'paid',label:'المحصل',width:'max-content'},{key:'left',label:'المتبقي',width:'max-content'}]}
    lines={lines} totals={[['الأتعاب',kd(sum('total'))],['المحصل',kd(sum('paid'))],['المتبقي',kd(sum('total')-sum('paid'))]]}/></>;
 }
 if(kind==='lawyers'){
  const names=new Set([...facts.byLawyer.map(x=>x.lawyer),...live.map(c=>c.lawyer).filter(Boolean)]);
  const lines:Line[]=[...names].map(n=>{const f=facts.byLawyer.find(x=>x.lawyer===n),cs=live.filter(c=>c.lawyer===n),ins=insOf(cs.filter(c=>c.side==='income')).filter(i=>i.dueDate.startsWith(year)),total=ins.reduce((s,i)=>s+fils(i.amount),0),paid=ins.reduce((s,i)=>s+settledF(i),0);
   return {key:n,search:n,onOpen:ins.length?()=>open('أتعاب عقود '+n+' '+year,ins):undefined,cells:{name:<b>{n}</b>,total:money(total).node,paid:money(paid).node},
    text:{name:n,cases:String(f?.cases||0),exec:String(f?.exec||0),clients:String(f?.clients||0),contracts:String(cs.length),total:kd(total),paid:kd(paid),share:percent(paid,total)+'%'}}}).sort((a,b)=>Number(b.text.cases)-Number(a.text.cases));
  body=<ReportTable title="تقرير المحامين والمستشارين" scope={year} canExport={canExport} empty="لا بيانات." extraFilters={yearSel} lines={lines}
   cols={[{key:'name',label:'المحامي / المستشار',width:'minmax(150px,1.4fr)'},{key:'cases',label:'القضايا',width:'max-content'},{key:'exec',label:'تنفيذ',width:'max-content'},{key:'clients',label:'الموكلون',width:'max-content'},{key:'contracts',label:'العقود',width:'max-content'},
    {key:'total',label:'أتعاب '+year,width:'max-content'},{key:'paid',label:'المحصل',width:'max-content'},{key:'share',label:'النسبة',width:'max-content'}]}/>;
 }
 if(kind==='expenses'){
  const p=periodOf(at,period),inP=(d:string)=>d>=p.from&&d<=p.to;
  const obligations=insOf(live.filter(c=>c.side==='expense')).filter(i=>inP(i.dueDate)),staff=data.expenses.filter(e=>inP(e.day));
  const groups=new Map<string,{label:string;kind:string;due:number;paid:number;items:Instalment[]}>();
  for(const i of obligations){const c=data.contracts.find(x=>x.id===i.contractId)!,k='o:'+c.party,g=groups.get(k)||{label:c.party,kind:c.title||'التزام',due:0,paid:0,items:[]};g.due+=fils(i.amount);g.paid+=settledF(i);g.items.push(i);groups.set(k,g)}
  for(const e of staff){const k='s:'+e.category,g=groups.get(k)||{label:e.category,kind:'شئون العاملين',due:0,paid:0,items:[]};g.due+=fils(e.amount);g.paid+=fils(e.amount);groups.set(k,g)}
  const all=[...groups.values()].reduce((n,g)=>n+g.due,0),paid=[...groups.values()].reduce((n,g)=>n+g.paid,0);
  const lines:Line[]=[...groups.entries()].map(([k,g])=>({key:k,search:g.label+' '+g.kind,onOpen:g.items.length?()=>open(g.label+' · '+p.label,g.items):undefined,cells:{label:<b>{g.label}</b>,due:<Money f={g.due}/>,paid:<Money f={g.paid}/>,left:<Money f={g.due-g.paid}/>},
   text:{label:g.label,kind:g.kind,due:kd(g.due),share:percent(g.due,all)+'%',paid:kd(g.paid),left:kd(g.due-g.paid)},tone:g.due-g.paid>0?'e-amber':'e-green'})).sort((a,b)=>fils(b.text.due.replace(/,/g,''))-fils(a.text.due.replace(/,/g,'')));
  body=<><PulseStrip label="المصروفات"><PulseTile title={'مصروفات '+p.label} value={kd(all)} sub="اضغط سطراً لعرض تفاصيله" parts={[{label:'مدفوع '+percent(paid,all)+'%',value:Math.round(paid/1000),tone:'green'},{label:'متبقٍ '+percent(all-paid,all)+'%',value:Math.round((all-paid)/1000),tone:'amber'}]}/></PulseStrip>
   <ReportTable title="تقرير المصروفات" scope={p.label} canExport={canExport} empty="لا مصروفات في هذه الفترة." lines={lines} totals={[['الإجمالي',kd(all)],['المدفوع',kd(paid)],['المتبقي',kd(all-paid)]]}
    extraFilters={<><OfficeSelect label="الفترة" value={period} onChange={v=>setPeriod((v||'month') as Period)} options={Object.entries(PERIODS)}/><DateField label="التاريخ" value={at} onChange={v=>setAt(v||today)}/></>}
    cols={[{key:'label',label:'الجهة / النوع',width:'minmax(150px,1.4fr)'},{key:'kind',label:'البند',width:'minmax(100px,1fr)'},{key:'due',label:'المستحق',width:'max-content'},{key:'share',label:'النسبة',width:'max-content'},{key:'paid',label:'المدفوع',width:'max-content'},{key:'left',label:'المتبقي',width:'max-content'}]}/></>;
 }
 if(kind==='centres'){
  const companies=data.clients.filter(c=>c.kind!=='individual');
  const lines:Line[]=companies.map(cl=>{const row=facts.byClient.find(x=>x.entityId===cl.id&&x.year===year),cs=live.filter(c=>c.clientEntityId===cl.id),ins=insOf(cs).filter(i=>i.dueDate.startsWith(year)),total=ins.reduce((n,i)=>n+fils(i.amount),0);
   const accounts=[...new Set(cs.map(c=>setup.accounts.find(a=>a.id===c.accountId)).filter(Boolean).map(a=>a!.code+' '+a!.name))].join('، '),centres=[...new Set(cs.map(c=>data.costCentres.find(x=>x.id===c.costCentreId)?.name).filter(Boolean))].join('، ');
   const who=[...new Set([...(row?.lawyers||[]),...cs.map(c=>c.lawyer).filter(Boolean),...cs.map(c=>c.department).filter(Boolean)])].slice(0,4).join('، ');
   return {key:cl.id,search:[cl.name,accounts,centres,who].join(' '),onOpen:ins.length?()=>open(cl.name+' '+year,ins):undefined,cells:{name:<b>{cl.name}</b>,fees:<Money f={total}/>},
    text:{name:cl.name,cases:String(row?.cases||0),exec:String(row?.exec||0),fees:kd(total),accounts:accounts||'—',centre:centres||'—',who:who||'—'}}}).filter(l=>l.text.cases!=='0'||l.text.fees!=='0.000').sort((a,b)=>Number(b.text.cases)-Number(a.text.cases));
  body=<ReportTable title="مراكز التكلفة والشركات" scope={year} canExport={canExport} empty="لا شركات لها قضايا أو أتعاب في هذه السنة." extraFilters={yearSel} lines={lines}
   cols={[{key:'name',label:'الشركة',width:'minmax(150px,1.4fr)'},{key:'cases',label:'قضايا '+year,width:'max-content'},{key:'exec',label:'تنفيذ',width:'max-content'},{key:'fees',label:'الأتعاب',width:'max-content'},
    {key:'accounts',label:'حساب الأتعاب',width:'minmax(110px,1fr)'},{key:'centre',label:'مركز التكلفة',width:'minmax(100px,.9fr)'},{key:'who',label:'المحامي / القسم',width:'minmax(120px,1fr)'}]}/>;
 }
 if(kind==='payments'){
  const inR=(d:string|null)=>!!d&&d>=from&&d<=to;
  const lines:Line[]=[
   ...data.instalments.filter(i=>i.status==='paid'&&inR(i.paidOn)).map(i=>{const c=data.contracts.find(x=>x.id===i.contractId);const inc=c?.side==='income';return {key:'i'+i.id,search:[c?.party,i.reference,i.method].join(' '),tone:inc?'e-green':'e-amber',
    cells:{amount:<Money f={settledF(i)}/>},text:{date:formatDate(i.paidOn||''),kind:inc?'مقبوض':'مدفوع',party:c?.party||'',about:(c?.title||'')+' · دفعة '+i.seq,method:i.method,ref:i.reference,amount:kd(settledF(i))}}}),
   ...facts.moves.filter(m=>m.paymentType&&inR(m.date)).map(m=>({key:'m'+m.id,search:[m.partner,m.ref,m.name,m.chequeNumber].join(' '),tone:m.paymentType==='inbound'?'e-green':'e-amber',cells:{amount:<Money f={fils(m.amount)}/>},
    text:{date:formatDate(m.date),kind:m.paymentType==='inbound'?'سند قبض':'سند صرف',party:m.partner,about:m.name,method:m.method,ref:m.chequeNumber||m.ref,amount:kd(fils(m.amount))}})),
   ...data.cheques.filter(c=>c.status!=='void'&&inR(c.day)).map(c=>({key:'c'+c.id,search:[c.payee,c.number,c.bank,c.memo].join(' '),tone:'e-amber',cells:{amount:<Money f={fils(c.amount)}/>},
    text:{date:formatDate(c.day),kind:'شيك صادر',party:c.payee,about:c.memo,method:c.bank,ref:c.number,amount:kd(fils(c.amount))}})),
   ...data.expenses.filter(e=>inR(e.day)).map(e=>({key:'e'+e.id,search:[e.category,e.employeeName,e.paidTo,e.note].join(' '),tone:'e-amber',cells:{amount:<Money f={fils(e.amount)}/>},
    text:{date:formatDate(e.day),kind:'مصروف عاملين',party:e.employeeName||e.paidTo,about:e.category,method:'',ref:'',amount:kd(fils(e.amount))}}))].sort((a,b)=>b.text.date.split('/').reverse().join('').localeCompare(a.text.date.split('/').reverse().join('')));
  const inn=lines.filter(l=>['مقبوض','سند قبض'].includes(l.text.kind)).reduce((n,l)=>n+fils(l.text.amount.replace(/,/g,'')),0),out=lines.reduce((n,l)=>n+fils(l.text.amount.replace(/,/g,'')),0)-inn;
  body=<ReportTable title="تقرير المدفوعات والمقبوضات" scope={formatDate(from)+' – '+formatDate(to)} canExport={canExport} empty="لا حركات في هذه الفترة." lines={lines} totals={[['المقبوضات',kd(inn)],['المدفوعات',kd(out)],['الصافي',kd(inn-out)]]}
   extraFilters={<><DateField label="من" value={from} onChange={setFrom}/><DateField label="إلى" value={to} onChange={setTo}/></>}
   cols={[{key:'date',label:'التاريخ',width:'max-content'},{key:'kind',label:'النوع',width:'max-content'},{key:'party',label:'الطرف',width:'minmax(130px,1.2fr)'},{key:'about',label:'البيان',width:'minmax(110px,1fr)'},{key:'method',label:'الطريقة / البنك',width:'max-content'},{key:'ref',label:'المرجع',width:'max-content'},{key:'amount',label:'المبلغ',width:'max-content'}]}/>;
 }
 if(kind==='dues'){
  const open2=data.instalments.filter(i=>i.status!=='paid'&&live.some(c=>c.id===i.contractId));
  const bucket=(i:Instalment)=>{const d=-daysBetween(today,i.dueDate);return d>90?'متأخر أكثر من 90 يوماً':d>60?'متأخر 61–90 يوماً':d>30?'متأخر 31–60 يوماً':d>0?'متأخر حتى 30 يوماً':'لم يحن بعد'};
  const lines:Line[]=open2.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).map(i=>{const c=data.contracts.find(x=>x.id===i.contractId)!;return {key:i.id,search:[c.party,c.title,bucket(i),c.lawyer].join(' '),tone:i.dueDate<today?'e-red':'',
   cells:{amount:<Money f={fils(i.amount)}/>},text:{party:c.party,side:c.side==='income'?'لنا':'علينا',about:(c.title||'')+' · دفعة '+i.seq,due:formatDate(i.dueDate),bucket:bucket(i),status:STATUSES[i.status],amount:kd(fils(i.amount))}}});
  const sum=(f:(i:Instalment)=>boolean)=>open2.filter(f).reduce((n,i)=>n+leftF(i),0),isInc=(i:Instalment)=>data.contracts.find(c=>c.id===i.contractId)?.side==='income';
  body=<><PulseStrip label="الاستحقاقات"><PulseTile title="المستحق لنا" value={kd(sum(isInc))} parts={[{label:'متأخر',value:open2.filter(i=>isInc(i)&&i.dueDate<today).length,tone:'red'},{label:'لم يحن',value:open2.filter(i=>isInc(i)&&i.dueDate>=today).length,tone:'grey'}]}/>
   <PulseTile title="المستحق علينا" value={kd(sum(i=>!isInc(i)))} parts={[{label:'متأخر',value:open2.filter(i=>!isInc(i)&&i.dueDate<today).length,tone:'red'},{label:'لم يحن',value:open2.filter(i=>!isInc(i)&&i.dueDate>=today).length,tone:'grey'}]}/></PulseStrip>
   <ReportTable title="تقرير الاستحقاقات" scope={'في '+formatDate(today)} canExport={canExport} empty="لا شيء مستحق." lines={lines}
    cols={[{key:'party',label:'الطرف',width:'minmax(140px,1.3fr)'},{key:'side',label:'',width:'max-content'},{key:'about',label:'البيان',width:'minmax(110px,1fr)'},{key:'due',label:'الاستحقاق',width:'max-content'},{key:'bucket',label:'التأخير',width:'max-content'},{key:'status',label:'الحالة',width:'max-content'},{key:'amount',label:'المبلغ',width:'max-content'}]}/></>;
 }
 if(kind==='execution'){
  const statuses=[...new Set(facts.execution.map(x=>x.status).filter(Boolean))];
  const lines:Line[]=facts.execution.filter(x=>!execStatus||x.status===execStatus).map(x=>{const cs=live.filter(c=>c.caseIds.includes(x.id)),ins=insOf(cs),total=ins.reduce((n,i)=>n+fils(i.amount),0),paid=ins.reduce((n,i)=>n+settledF(i),0);
   return {key:x.id,search:[x.code,x.client,x.opponent,x.lawyer,x.status,x.type].join(' '),tone:x.status==='تنفيذ قائم'?'e-green':x.status==='جاهز للتنفيذ'?'e-amber':'',onOpen:ins.length?()=>open('أتعاب القضية '+x.code,ins):undefined,
    text:{code:x.code,client:x.client,opponent:x.opponent,lawyer:x.lawyer,type:x.type,status:x.status,due:x.executionDue?formatDate(x.executionDue):'',fees:total?kd(total):'',paid:paid?kd(paid):''},cells:{}}});
  body=<ReportTable title="كشف قضايا التنفيذ" scope={execStatus||'كل الحالات'} canExport={canExport} empty="لا قضايا تنفيذ مطابقة." lines={lines}
   extraFilters={<OfficeSelect label="الحالة" value={execStatus} onChange={setExecStatus} empty="كل الحالات" options={statuses.map(s=>[s,s])}/>}
   cols={[{key:'code',label:'الكود',width:'max-content'},{key:'client',label:'الموكل',width:'minmax(120px,1.2fr)'},{key:'opponent',label:'الخصم',width:'minmax(110px,1fr)'},{key:'lawyer',label:'المحامي',width:'minmax(90px,.8fr)'},{key:'type',label:'الحكم',width:'max-content'},
    {key:'status',label:'الحالة',width:'max-content'},{key:'due',label:'موعد التنفيذ',width:'max-content'},{key:'fees',label:'الأتعاب',width:'max-content'},{key:'paid',label:'المحصل',width:'max-content'}]}/>;
 }
 if(kind==='statement'){
  // Everyone it can be asked for, records or not (owner, 19 December 2026: the list was empty before anything was entered):
  // the clients and the staff, and every name the records hold.
  const parties=[...new Set([...data.clients.map(c=>c.name),...data.people.map(p=>p.name),...data.contracts.map(c=>c.party),...data.cheques.map(c=>c.payee),...data.expenses.map(e=>e.employeeName||e.paidTo),...facts.moves.map(m=>m.partner)].map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const inR=(d:string)=>d>=from&&d<=to;
  const lines:{date:string;text:string;due:number;paid:number}[]=[];
  if(party){
   for(const c of data.contracts.filter(c=>c.party===party&&c.status!=='cancelled'))for(const i of data.instalments.filter(i=>i.contractId===c.id)){
    if(inR(i.dueDate))lines.push({date:i.dueDate,text:(c.title||SIDES[c.side])+' · دفعة '+i.seq+' مستحقة',due:fils(i.amount),paid:0});
    if(i.status==='paid'&&inR(i.paidOn||''))lines.push({date:i.paidOn!,text:'سداد الدفعة '+i.seq+(i.reference?' · '+i.reference:''),due:0,paid:settledF(i)})}
   for(const m of facts.moves.filter(m=>m.partner===party&&inR(m.date))){const pay=!!m.paymentType;lines.push({date:m.date,text:m.name+(m.ref?' · '+m.ref:''),due:pay?0:fils(m.amount),paid:pay?fils(m.amount):0})}
   for(const e of data.expenses.filter(e=>(e.employeeName||e.paidTo)===party&&inR(e.day)))lines.push({date:e.day,text:e.category+(e.note?' · '+e.note:''),due:fils(e.amount),paid:fils(e.amount)});
   for(const c of data.cheques.filter(c=>c.payee===party&&c.status!=='void'&&inR(c.day)))lines.push({date:c.day,text:'شيك '+c.number+' · '+c.bank,due:0,paid:fils(c.amount)});
   lines.sort((a,b)=>a.date.localeCompare(b.date));
  }
  const due=lines.reduce((n,l)=>n+l.due,0),paid=lines.reduce((n,l)=>n+l.paid,0);
  const receipt=()=>{const cs=data.contracts.filter(c=>c.party===party&&c.side==='income'),caseIds=new Set(cs.flatMap(c=>c.caseIds));
   print(detailedReceiptHtml({party,scope:formatDate(from)+' – '+formatDate(to),fees:insOf(cs).filter(i=>inR(i.dueDate)).map(i=>({date:i.dueDate,text:(cs.find(c=>c.id===i.contractId)?.title||'أتعاب')+' · دفعة '+i.seq,amount:fils(i.amount)})),
    expenses:facts.moves.filter(m=>m.type==='in_invoice'&&caseIds.has(m.caseId)&&inR(m.date)).map(m=>({date:m.date,text:m.partner+' · '+m.name,amount:fils(m.amount)})),paid:insOf(cs).filter(i=>i.status==='paid'&&inR(i.paidOn||'')).reduce((n,i)=>n+settledF(i),0)},nowText()))};
  let run=0;
  body=<><div className="department-filters fin-filters"><OfficeSelect label="الطرف (أي أحد)" value={party} onChange={setParty} empty="اختر الطرف" options={parties.map(p=>[p,p])}/><DateField label="من" value={from} onChange={setFrom}/><DateField label="إلى" value={to} onChange={setTo}/>
   {party&&<div className="actions"><button className="btn primary" onClick={()=>print(statementHtml({party,scope:formatDate(from)+' – '+formatDate(to),lines},nowText()))}><Printer size={15}/> طباعة الكشف</button><button className="btn" onClick={receipt}><Printer size={15}/> إيصال تفصيلي</button></div>}</div>
   <section className="panel fin-block">{!party?<Empty title="اختر طرفاً" text="موكل، شركة، مورد، جهة، أو موظف: كل من له حركة."/>:lines.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[d] max-content [t] minmax(160px,2fr) [a] max-content [b] max-content [c] max-content'}}>
    <li className="story-head" aria-hidden><span>التاريخ</span><span>البيان</span><span>مستحق</span><span>مسدد</span><span>الرصيد</span></li>
    {lines.map((l,k)=>{run+=l.due-l.paid;return <li key={k}><div className="story-row" style={{cursor:'default'}}><span className="story-num">{formatDate(l.date)}</span><span>{l.text}</span><span>{l.due?<Money f={l.due}/>:''}</span><span>{l.paid?<Money f={l.paid}/>:''}</span><span><Money f={run} strong/></span></div></li>})}</ul>
    :<Empty text="لا حركات لهذا الطرف في الفترة."/>}{party&&<p className="fin-totals"><span>المستحق: <b dir="ltr">{kd(due)}</b></span><span>المسدد: <b dir="ltr">{kd(paid)}</b></span><span>الرصيد: <b dir="ltr">{kd(due-paid)}</b></span></p>}</section></>;
 }
 return <>{body}{drill&&<Drill title={drill.title} headers={INST_HEAD} cols={INST_COLS} rows={drill.rows} onClose={()=>setDrill(null)}/>}</>;
}
