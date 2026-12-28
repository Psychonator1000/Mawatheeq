import {glide} from '@/lib/glide';
import {useState} from 'react';
import {useKeptState} from '@/lib/kept-state';
import {Plus,Printer,Ruler} from 'lucide-react';
import {toast} from 'sonner';
import {financeRequest} from '@/lib/local-auth';
import {formatDate} from '@/lib/domain';
import type {BooksSetup} from '@/lib/books';
import {CHEQUE_FIELDS,CHEQUE_STATES,fils,isMoney,kd,matchesAll,workDate,type Cheque,type ChequeBook,type ChequeFieldKey,type ChequeLayout,type FinanceData} from '@/lib/finance';
import {chequeHtml,words} from '@/lib/finance-print';
import {printHtml} from '@/lib/print';
import {Field,DateField,Empty} from '../shared';
import {OfficeSelect} from '../office-shared';
import PageNavigation from '../page-navigation';
import {PulseStrip,PulseTile} from '../pulse';
import RecordWindow from '../record-window';
import {Money,PER_PAGE,popupBlocked} from './finance';
import {useFacts} from './finance-reports';

/** The numbers of a book already used, by our cheques or by payments in the books. */
function used(book:ChequeBook,data:FinanceData,paid:string[]){
 const nums=new Set([...data.cheques.filter(c=>c.bank===book.bank).map(c=>c.number),...paid]);
 const inBook=[...nums].map(Number).filter(n=>Number.isFinite(n)&&n>=book.firstNo&&n<=book.lastNo).sort((a,b)=>a-b);
 let next:number|null=null;for(let n=book.firstNo;n<=book.lastNo;n++)if(!nums.has(String(n))){next=n;break}
 // Skipped numbers: unused ones below the highest used, which a cheque book should not have.
 const top=inBook.length?inBook[inBook.length-1]:book.firstNo-1,gaps:number[]=[];for(let n=book.firstNo;n<top&&gaps.length<50;n++)if(!nums.has(String(n)))gaps.push(n);
 return {count:inBook.length,size:book.lastNo-book.firstNo+1,next,gaps};
}
export const printCheque=(layout:ChequeLayout,c:{day:string;payee:string;amount:string;memo:string},test=false)=>{if(!printHtml(chequeHtml(layout,{date:c.day,payee:c.payee,amount:c.amount,memo:c.memo},test)))popupBlocked()};

/**
 * «دفاتر الشيكات والشيكات»: each cheque book's numbers in order (the next one, how many are left, any skipped), the
 * cheques written, and the cheque printed on the bank's own paper instead of written by hand.
 */
export function Cheques({data,setup,reload,paidNumbers}:{data:FinanceData;setup:BooksSetup;reload:()=>void;paidNumbers:Record<string,string[]>}){
 const today=data.today,[tab,setTab]=useKeptState<'cheques'|'books'|'layouts'>('finance-cheques-tab','cheques'),[q,setQ]=useState(''),[bank,setBank]=useState(''),[state,setState]=useState(''),[page,setPage]=useState(1);
 const [write,setWrite]=useState<Partial<Cheque>|null>(null),[book,setBook]=useState<ChequeBook|null>(null),[layout,setLayout]=useState<ChequeLayout|null>(null);
 const list=data.cheques.filter(c=>(!bank||c.bank===bank)&&(!state||c.status===state)&&matchesAll(q,c.number,c.payee,c.bank,c.memo,c.amount));
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),current=Math.min(page,pages),banks=[...new Set([...data.chequeBooks.map(b=>b.bank),...data.layouts.map(l=>l.bank)])];
 const layoutOf=(b:string)=>data.layouts.find(l=>l.bank===b);
 const setStatus=async(c:Cheque,status:Cheque['status'])=>{try{await financeRequest('cheque_status',{id:c.id,status});toast.success(CHEQUE_STATES[status]);reload()}catch(e){toast.error((e as Error).message)}};
 return <>
  <div className="fin-bar"><div className="department-tabs view-switch" role="group" aria-label="الشيكات">{([['cheques','الشيكات الصادرة'],['books','دفاتر الشيكات'],['layouts','قوالب الطباعة لكل بنك']] as const).map(([k,l])=><button key={k} type="button" className={tab===k?'active':''} aria-pressed={tab===k} onClick={()=>glide(()=>setTab(k))}>{l}</button>)}</div>
   {data.canEdit&&<div className="actions">{tab==='cheques'&&<button className="btn primary" onClick={()=>setWrite({bookId:data.chequeBooks.find(b=>b.active)?.id||'',day:workDate(today),payee:'',amount:'',memo:''})}><Plus size={15}/> شيك جديد</button>}
    {tab==='books'&&<button className="btn primary" onClick={()=>setBook({id:'',bank:banks[0]||'بنك الكويت الوطني',journalId:'',firstNo:0,lastNo:0,active:true,note:'',revision:0})}><Plus size={15}/> دفتر شيكات</button>}
    {tab==='layouts'&&<button className="btn" onClick={()=>setLayout({id:'',bank:'',widthMm:180,heightMm:85,fontPt:11,fields:data.layouts[0]?.fields||{},revision:0})}><Plus size={15}/> قالب بنك آخر</button>}</div>}</div>
  {tab==='cheques'&&<>
   <PulseStrip label="الشيكات"><PulseTile title="الشيكات الصادرة" value={data.cheques.length} sub={'بقيمة '+kd(data.cheques.filter(c=>c.status!=='void').reduce((n,c)=>n+fils(c.amount),0))}
    parts={(Object.keys(CHEQUE_STATES) as Cheque['status'][]).map((k,i)=>({label:CHEQUE_STATES[k],value:data.cheques.filter(c=>c.status===k).length,tone:(['amber','green','grey'] as const)[i],on:state===k,onClick:()=>setState(state===k?'':k)}))}/></PulseStrip>
   <div className="department-filters fin-filters"><Field label="بحث (أي كلمة)" value={q} onChange={v=>{setQ(v);setPage(1)}}/><OfficeSelect label="البنك" value={bank} onChange={v=>{setBank(v);setPage(1)}} empty="كل البنوك" options={banks.map(b=>[b,b])}/></div>
   <section className="panel fin-block">{list.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[n] max-content [b] minmax(110px,max-content) [d] max-content [p] minmax(140px,1.3fr) [a] max-content [s] max-content [do] max-content'}}>
    <li className="story-head" aria-hidden><span>الرقم</span><span>البنك</span><span>التاريخ</span><span>المستفيد</span><span>المبلغ</span><span>الحالة</span><span/></li>
    {list.slice((current-1)*PER_PAGE,current*PER_PAGE).map(c=>{const l=layoutOf(c.bank);return <li key={c.id}><div className={'story-row '+(c.status==='void'?'':c.status==='cleared'?'e-green':'e-amber')} style={{cursor:'default'}}><span className="story-num">{c.number}</span><span>{c.bank}</span><span className="story-num">{formatDate(c.day)}</span>
     <span><b>{c.payee}</b>{c.memo&&<small className="muted"> · {c.memo}</small>}</span><span><Money f={fils(c.amount)} strong/></span><span><span className="tag">{CHEQUE_STATES[c.status]}</span></span>
     <span className="actions">{l&&c.status!=='void'&&<button type="button" className="btn" onClick={()=>printCheque(l,c)}><Printer size={13}/> طباعة</button>}{data.canEdit&&c.status==='issued'&&<><button type="button" className="btn" onClick={()=>void setStatus(c,'cleared')}>صُرف</button><button type="button" className="btn" onClick={()=>{if(confirm('إلغاء الشيك '+c.number+'؟ يبقى رقمه مستخدماً.'))void setStatus(c,'void')}}>إلغاء</button></>}</span></div></li>})}</ul>
    :<Empty title="لا شيكات" text="اكتب شيكاً من «شيك جديد»: يأخذ الرقم التالي من الدفتر ويُطبع على شيك البنك."/>}<PageNavigation page={current} pages={pages} total={list.length} onChange={setPage}/></section></>}
  {tab==='books'&&<section className="panel fin-block">{data.chequeBooks.length?<ul className="story-list fin-lines" style={{['--cols' as string]:'[b] minmax(140px,1fr) [r] max-content [u] max-content [n] max-content [g] minmax(140px,1.2fr) [s] max-content'}}>
   <li className="story-head" aria-hidden><span>البنك</span><span>الأرقام</span><span>المستخدم</span><span>التالي</span><span>أرقام متخطاة</span><span>الحالة</span></li>
   {data.chequeBooks.map(b=>{const u=used(b,data,paidNumbers[b.bank]||[]);return <li key={b.id}><button type="button" className={'story-row '+(u.next===null?'':u.gaps.length?'e-amber':'e-green')} onClick={()=>setBook(b)}><span><b>{b.bank}</b>{b.note&&<small className="muted"> · {b.note}</small>}</span>
    <span className="story-num">{b.firstNo} – {b.lastNo}</span><span>{u.count} من {u.size}</span><span className="story-num">{u.next??'نفد'}</span><span>{u.gaps.length?u.gaps.slice(0,6).join('، ')+(u.gaps.length>6?'…':''):'لا شيء'}</span><span className="tag">{b.active?'مستخدم':'موقوف'}</span></button></li>})}</ul>
   :<Empty title="لا دفاتر شيكات" text="سجل دفتر الشيكات بأول رقم وآخر رقم فيه؛ يُعطى كل شيك الرقم التالي وتظهر الأرقام المتخطاة."/>}</section>}
  {tab==='layouts'&&<section className="panel fin-block"><p className="muted">لكل بنك قالب: مقاس الشيك ومكان كل حقل بالمليمتر من الحافة اليمنى والعليا. اطبع «تجربة» على ورق عادي، ضعها فوق شيك حقيقي، ثم عدّل الأرقام حتى تتطابق.</p>
   <ul className="fin-years">{data.layouts.map(l=><li key={l.id}><button type="button" className="fin-year" onClick={()=>setLayout(l)}><span><b>{l.bank}</b><small>{l.widthMm} × {l.heightMm} مم · خط {l.fontPt}</small></span><span className="fin-left"><Ruler size={15}/> ضبط القالب</span></button></li>)}</ul></section>}
  {write&&<ChequeWindow data={data} initial={write} paidNumbers={paidNumbers} onClose={()=>setWrite(null)} onSaved={()=>{reload();setWrite(null)}}/>}
  {book&&<BookWindow data={data} setup={setup} initial={book} onClose={()=>setBook(null)} onSaved={()=>{reload();setBook(null)}}/>}
  {layout&&<LayoutWindow data={data} initial={layout} onClose={()=>setLayout(null)} onSaved={()=>{reload();setLayout(null)}}/>}
 </>;
}

/** A cheque: from which book (its next number is taken), to whom, how much in figures and words, then printed. */
export function ChequeWindow({data,initial,paidNumbers,onClose,onSaved}:{data:FinanceData;initial:Partial<Cheque>;paidNumbers:Record<string,string[]>;onClose:()=>void;onSaved:()=>void}){
 const [d,setD]=useState({bookId:initial.bookId||'',bank:initial.bank||'',number:'',day:initial.day||data.today,payee:initial.payee||'',amount:initial.amount||'',memo:initial.memo||'',instalmentId:initial.instalmentId||''}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const book=data.chequeBooks.find(b=>b.id===d.bookId),bank=book?.bank||d.bank,next=book?used(book,data,paidNumbers[book.bank]||[]).next:null,layout=data.layouts.find(l=>l.bank===bank);
 const needs=[!bank&&'اختر دفتر الشيكات أو اكتب البنك',!book&&!d.number&&'اكتب رقم الشيك',!d.payee.trim()&&'اكتب اسم المستفيد',!(isMoney(d.amount)&&fils(d.amount)>0)&&'أدخل المبلغ',!d.day&&'اختر التاريخ'].filter(Boolean) as string[];
 const repeats=data.cheques.filter(c=>c.status!=='void'&&c.payee.trim()===d.payee.trim()&&fils(c.amount)===fils(d.amount)&&Math.abs(new Date(c.day).getTime()-new Date(d.day).getTime())<=10*864e5);
 async function save(andPrint:boolean){if(needs.length)return;setBusy(true);setError('');try{const c=await financeRequest<Cheque>('issue_cheque',{cheque:{...d,bank}});toast.success('سُجل الشيك رقم '+c.number);if(andPrint&&layout)printCheque(layout,c);onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <RecordWindow size="compact" eyebrow="شيك جديد" title={d.payee||'المستفيد'} subtitle={bank+(book?' · الرقم التالي '+(next??'نفد'):'')} busy={busy} onClose={onClose} needs={needs} onSave={()=>void save(true)}
  footer={<><button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save(true)}><Printer size={15}/> تسجيل وطباعة</button><button type="button" className="btn" disabled={busy||needs.length>0} onClick={()=>void save(false)}>تسجيل فقط</button>
   {layout&&<button type="button" className="btn" onClick={()=>printCheque(layout,{day:d.day,payee:d.payee||'اسم المستفيد',amount:d.amount||'0',memo:d.memo},true)}>تجربة على ورق عادي</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  {repeats.length>0&&<p className="notice" role="alert">تنبيه تكرار: شيك للمستفيد نفسه بالمبلغ نفسه ({repeats.map(c=>'رقم '+c.number+' في '+formatDate(c.day)).join('، ')}).</p>}
  <fieldset disabled={busy} className="form-grid"><OfficeSelect label="دفتر الشيكات" value={d.bookId} onChange={v=>setD({...d,bookId:v})} empty="بلا دفتر (أكتب الرقم)" options={data.chequeBooks.filter(b=>b.active).map(b=>[b.id,b.bank+' · '+b.firstNo+'–'+b.lastNo])}/>
   {!book&&<><OfficeSelect label="البنك" value={d.bank} onChange={v=>setD({...d,bank:v})} options={data.layouts.map(l=>[l.bank,l.bank])}/><Field label="رقم الشيك" value={d.number} onChange={v=>setD({...d,number:v})}/></>}
   <DateField label="تاريخ الشيك" value={d.day} onChange={v=>setD({...d,day:v})}/><Field label="ادفعوا لأمر" value={d.payee} onChange={v=>setD({...d,payee:v})} suggestions={[...new Set([...data.cheques.map(c=>c.payee),...data.contracts.filter(c=>c.side==='expense').map(c=>c.party)])]}/>
   <Field label="المبلغ (د.ك)" value={d.amount} onChange={v=>setD({...d,amount:v})} placeholder="0.000"/><Field label="البيان" value={d.memo} onChange={v=>setD({...d,memo:v})}/></fieldset>
  {fils(d.amount)>0&&<p className="fin-words">{words(fils(d.amount))}</p>}
  {!layout&&bank&&<p className="muted">لا قالب طباعة لبنك «{bank}» بعد؛ أضفه من «قوالب الطباعة لكل بنك».</p>}
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

function BookWindow({data,setup,initial,onClose,onSaved}:{data:FinanceData;setup:BooksSetup;initial:ChequeBook;onClose:()=>void;onSaved:()=>void}){
 const [d,setD]=useState({...initial,firstNo:initial.firstNo?String(initial.firstNo):'',lastNo:initial.lastNo?String(initial.lastNo):''}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const needs=[!d.bank.trim()&&'اختر البنك',!/^\d+$/.test(d.firstNo)&&'اكتب أول رقم',!/^\d+$/.test(d.lastNo)&&'اكتب آخر رقم',/^\d+$/.test(d.firstNo)&&/^\d+$/.test(d.lastNo)&&+d.lastNo<+d.firstNo&&'آخر رقم قبل أول رقم'].filter(Boolean) as string[];
 async function save(){if(needs.length)return;setBusy(true);setError('');try{await financeRequest('save_cheque_book',{book:d});toast.success('حُفظ دفتر الشيكات');onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <RecordWindow size="compact" eyebrow={initial.id?'دفتر شيكات':'دفتر شيكات جديد'} title={d.bank||'البنك'} busy={busy} onClose={onClose} needs={data.canEdit?needs:[]} onSave={data.canEdit?()=>void save():undefined}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>حفظ الدفتر</button>}<button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  <fieldset disabled={busy||!data.canEdit} className="form-grid"><Field label="البنك" value={d.bank} onChange={v=>setD({...d,bank:v})} suggestions={data.layouts.map(l=>l.bank)}/>
   <OfficeSelect label="دفتر البنك في الحسابات" value={d.journalId} onChange={v=>setD({...d,journalId:v})} empty="غير محدد" options={setup.journals.filter(j=>j.type==='bank').map(j=>[j.id,j.code+' · '+j.name])}/>
   <Field label="أول رقم" value={d.firstNo} onChange={v=>setD({...d,firstNo:v.replace(/\D/g,'')})}/><Field label="آخر رقم" value={d.lastNo} onChange={v=>setD({...d,lastNo:v.replace(/\D/g,'')})}/>
   <OfficeSelect label="الحالة" value={d.active?'1':'0'} onChange={v=>setD({...d,active:v!=='0'})} options={[['1','مستخدم'],['0','موقوف']]}/><Field label="ملاحظة" value={d.note} onChange={v=>setD({...d,note:v})}/></fieldset>
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

/** A bank's cheque: its size and where each field goes, measured with a ruler from the right and top edges, with a live preview. */
function LayoutWindow({data,initial,onClose,onSaved}:{data:FinanceData;initial:ChequeLayout;onClose:()=>void;onSaved:()=>void}){
 const [d,setD]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const setField=(k:ChequeFieldKey,part:'x'|'y'|'w',v:string)=>{const n=Math.max(0,Math.min(300,Number(v)||0));setD({...d,fields:{...d.fields,[k]:{...(d.fields[k]||{x:10,y:10,w:60}),[part]:n}}})};
 const needs=[!d.bank.trim()&&'اكتب اسم البنك',!(d.widthMm>=60&&d.widthMm<=300)&&'العرض بين 60 و300 مم',!(d.heightMm>=30&&d.heightMm<=200)&&'الارتفاع بين 30 و200 مم'].filter(Boolean) as string[];
 async function save(){if(needs.length)return;setBusy(true);setError('');try{await financeRequest('save_layout',{layout:d});toast.success('حُفظ قالب '+d.bank);onSaved()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 const scale=Math.min(2.4,520/d.widthMm);
 return <RecordWindow eyebrow="قالب طباعة الشيك" title={d.bank||'بنك'} subtitle="المواضع بالمليمتر: من الحافة اليمنى (س) ومن الحافة العليا (ص)" busy={busy} onClose={onClose} needs={data.canEdit?needs:[]} onSave={data.canEdit?()=>void save():undefined}
  footer={<>{data.canEdit&&<button type="button" className="btn primary" disabled={busy||needs.length>0} onClick={()=>void save()}>حفظ القالب</button>}<button type="button" className="btn" onClick={()=>printCheque(d,{day:data.today,payee:'اسم المستفيد',amount:'1250.500',memo:'البيان'},true)}><Printer size={15}/> تجربة على ورق عادي</button><button type="button" className="btn" onClick={onClose}>إغلاق</button></>}>
  <fieldset disabled={busy||!data.canEdit} className="form-grid"><Field label="البنك" value={d.bank} onChange={v=>setD({...d,bank:v})}/><Field label="عرض الشيك (مم)" value={String(d.widthMm)} onChange={v=>setD({...d,widthMm:Number(v)||0})}/>
   <Field label="ارتفاع الشيك (مم)" value={String(d.heightMm)} onChange={v=>setD({...d,heightMm:Number(v)||0})}/><Field label="حجم الخط" value={String(d.fontPt)} onChange={v=>setD({...d,fontPt:Number(v)||11})}/></fieldset>
  <table className="office-table fin-table"><thead><tr><th>الحقل</th><th>من اليمين (مم)</th><th>من الأعلى (مم)</th><th>العرض (مم)</th></tr></thead><tbody>{(Object.keys(CHEQUE_FIELDS) as ChequeFieldKey[]).map(k=>{const f=d.fields[k]||{x:0,y:0,w:0};return <tr key={k}><td>{CHEQUE_FIELDS[k]}</td>
   {(['x','y','w'] as const).map(part=><td key={part}><input inputMode="decimal" dir="ltr" aria-label={CHEQUE_FIELDS[k]+' '+part} value={f[part]} disabled={!data.canEdit} onChange={e=>setField(k,part,e.target.value)}/></td>)}</tr>})}</tbody></table>
  <div className="fin-cheque-preview" style={{width:d.widthMm*scale,height:d.heightMm*scale}} aria-label="معاينة الشيك">{(Object.keys(CHEQUE_FIELDS) as ChequeFieldKey[]).map(k=>{const f=d.fields[k];return f?<span key={k} style={{right:f.x*scale,top:f.y*scale,width:f.w*scale}}>{CHEQUE_FIELDS[k]}</span>:null})}</div>
  {error&&<p className="notice" role="alert">{error}</p>}
 </RecordWindow>;
}

/** The cheques page, with the cheque numbers the books' payments already used. */
export function ChequesPage({data,setup,reload,version}:{data:FinanceData;setup:BooksSetup;reload:()=>void;version:number}){
 const {facts}=useFacts(version),paid:Record<string,string[]>={};
 for(const m of facts?.moves||[])if(m.paymentType==='outbound'&&m.chequeNumber){const b=m.chequeBank||'';(paid[b]||=[]).push(m.chequeNumber)}
 // A payment that did not name its bank counts against every book.
 const any=paid['']||[],byBank:Record<string,string[]>={};for(const b of data.chequeBooks)byBank[b.bank]=[...(paid[b.bank]||[]),...any];
 return <Cheques data={data} setup={setup} reload={reload} paidNumbers={byBank}/>;
}
