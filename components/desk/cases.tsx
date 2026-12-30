'use client';
// The cases page (owner, 26 December 2026, the look they chose): the full list as a table, and once a case is opened the
// list beside it. The head of the page (its title, search, filter and sections) is one box that stays where it is in both.
import {memo,useEffect,useRef,useState,type MouseEvent,type ReactNode,type RefObject} from 'react';
import {ArrowDown,ArrowUp,ChevronLeft,ChevronRight,ListFilter,MoreHorizontal,Plus,Printer,Search,Table2} from 'lucide-react';
import type {CaseRecord} from '@/lib/domain';
import {caseCode,code2Parts,formatDate} from '@/lib/domain';
import {clientName} from '@/lib/clients';
import type {CaseLine} from '@/lib/case-line';
import {CASE_STEPS} from '@/lib/case-line';
import type {CaseSort,CaseSortKey} from '@/lib/case-browse';
import {setDeskCase,useDeskCase} from '@/lib/desk-case';
import {PortalButton} from '../moj-portal';
import CopyChip from '../copy-chip';
import {Empty} from '../shared';
import Pop from './pop';
import {SelectList} from '../filter-select';
import {usePhone} from '@/lib/use-look';

export type Row={c:CaseRecord;line:CaseLine;when:string;outcome:string;status:string;dot?:ReactNode;hearing:string};
export type Segment={key:string;label:string;count?:number;on:boolean;onPick:()=>void};
export type CountGroup={title:string;items:{label:string;count:number;on:boolean;late?:boolean;onPick:()=>void}[]};
type Props={title:string;total:number;loadingNote?:ReactNode;search:string;onSearch:(v:string)=>void;searchRef?:RefObject<HTMLInputElement|null>;
 filters:ReactNode;/** Chosen filters, as chips under the head. */chips:ReactNode;filtering:boolean;segments:Segment[];counts:CountGroup[];
 rolls:{label:string;icon:React.ElementType;onClick:()=>void}[];more:ReactNode;add:{label:string;onClick:()=>void}|null;
 rows:Row[];exec:boolean;sort:CaseSort;onSort:(s:CaseSort)=>void;picked:Set<string>;onPick:(ids:string[],on:boolean)=>void;onPrintPicked:()=>void;onClearPicked:()=>void;
 page:number;pages:number;onPage:(p:number)=>void;onOpen:(c:CaseRecord,e:MouseEvent)=>void;/** Back to the whole table (asks first while the open case has unsaved edits). */onTable:()=>void};

/** The search box answers each key at once; the list follows a moment after the typing pauses. */
function Find({value,onChange,boxRef}:{value:string;onChange:(v:string)=>void;boxRef?:RefObject<HTMLInputElement|null>}){
 const [text,setText]=useState(value),[seen,setSeen]=useState(value),timer=useRef(0);
 if(value!==seen){setSeen(value);if(value!==text)setText(value)}
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const send=(v:string,now=false)=>{setText(v);clearTimeout(timer.current);const go=()=>{setSeen(v);onChange(v)};if(now)go();else timer.current=window.setTimeout(go,160)};
 return <><Search size={16} aria-hidden/><input ref={boxRef} value={text} onChange={e=>send(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')send(text,true);if(e.key==='Escape'&&text){e.stopPropagation();send('',true)}}} placeholder="اسم، كود، رقم آلي، رقم مدني" aria-label="بحث في الأحكام" autoComplete="off"/></>;
}
const pageList=(at:number,n:number)=>{const s=new Set([1,n,at-1,at,at+1]);if(at<4)[2,3,4,5].forEach(x=>s.add(x));if(at>n-3)[n-1,n-2,n-3,n-4].forEach(x=>s.add(x));return [...s].filter(x=>x>=1&&x<=n).sort((a,b)=>a-b)};

const ORDERS=[['date:-1','الأحدث حكماً'],['code:1','الكود: تصاعدي'],['code:-1','الكود: تنازلي'],['number:1','الرقم الآلي: تصاعدي'],['number:-1','الرقم الآلي: تنازلي']] as const;
const number=(c:CaseRecord)=>caseCode(c)||c.autoNumber||'';

/** The whole table. While a case is open it stays, out of sight and left alone, so that closing the case shows it at once
 *  and where it was scrolled to (`kept`); what changed meanwhile is written into it as it comes back. */
const CaseTable=memo(function CaseTable(p:Pick<Props,'rows'|'exec'|'sort'|'picked'|'onSort'|'onPick'|'onOpen'>&{kept:boolean}){
 const rowOpen=(c:CaseRecord)=>(e:MouseEvent)=>{if((e.target as HTMLElement).closest('button,a,input,select,textarea,label'))return;if(window.getSelection()?.toString())return;p.onOpen(c,e)};
 const all=p.rows.length>0&&p.rows.every(r=>p.picked.has(r.c.id));
 // `second`: the cell's second line, sorted on its own.
 const th=(label:string,key?:CaseSortKey,second?:[string,CaseSortKey])=>{if(!key)return <th>{label}</th>;const Icon=p.sort.dir===1?ArrowUp:ArrowDown;
  const all=[[label,key] as [string,CaseSortKey],...(second?[second]:[])],on=all.some(([,k])=>k===p.sort.key);
  return <th aria-sort={on?(p.sort.dir===1?'ascending':'descending'):'none'}>{all.map(([l,k])=>{const now=p.sort.key===k;return <button key={k} type="button" className={now?'on':''} onClick={()=>p.onSort(now?{key:k,dir:p.sort.dir===1?-1:1}:{key:k,dir:k==='date'?-1:1})}>{l}{now&&<Icon aria-hidden size={13}/>}</button>})}</th>};
 return p.rows.length?<table><thead><tr><th className="dk-pick"><input type="checkbox" aria-label="تحديد كل قضايا هذه الصفحة" checked={all} onChange={e=>p.onPick(p.rows.map(r=>r.c.id),e.target.checked)}/></th>{th('الكود','code',['الرقم الآلي','number'])}{th('الموكل','client')}{th('المرحلة')}{th(p.exec?'موعد التنفيذ':'الحكم',p.exec?undefined:'date')}{th(p.exec?'وقت التنفيذ':'ميعاد الطعن','remaining')}{th('الحالة')}{th('المحامي','lawyer')}{th('باختصار')}</tr></thead>
    <tbody>{p.rows.map(({c,line,when,outcome,status,dot})=>{const two=code2Parts(c);return <tr key={c.id} className={p.picked.has(c.id)?'picked':''} onClick={rowOpen(c)}><td className="dk-pick"><input type="checkbox" aria-label={'تحديد القضية '+number(c)} checked={p.picked.has(c.id)} onChange={e=>p.onPick([c.id],e.target.checked)}/></td>
     <td className="dk-num"><button type="button" aria-label={'فتح القضية '+number(c)} onClick={e=>p.onOpen(c,e)}>{caseCode(c)||'بلا كود'}{two.num&&<span title="ترقيم 2"> · {two.letter}{two.num}</span>}</button><small>{c.autoNumber||'استكمال الرقم'}{c.autoNumber&&<span className="dk-tools"><PortalButton autoNumber={c.autoNumber}/><CopyChip label="الرقم الآلي" value={c.autoNumber} iconOnly/></span>}</small></td>
     <td className="dk-party"><span data-glide={"p"+c.id}><b>{dot}{clientName(c)||'—'}{c.clientContactName&&<small> · {c.clientContactName}</small>}</b><small>ضد {c.opponent||'غير مسجل'}{c.role?' · '+c.role:''}</small></span></td>
     <td>{CASE_STEPS[line.step]}</td><td><span className={'dk-ruled'+(outcome==='لصالحنا'?' good':outcome==='غير صالحنا'?' bad':'')}>{when?formatDate(when):'—'}<small>{outcome==='غير صالحنا'?'ضدنا':outcome}</small></span></td>
     <td title={line.meter.title}><span className={line.meter.tone==='red'?'dk-tag late':''}>{line.meter.label}</span></td><td><span className={status==='بيانات ناقصة'?'dk-tag wait':''}>{status}</span></td><td className="dk-law">{[c.lawyer,c.lawyer2].filter(Boolean).join(' · ')||'—'}</td><td className="dk-brief" title={line.story}>{line.story}</td></tr>})}</tbody></table>:<Empty/>;
},(a,b)=>b.kept||(Object.keys(b) as (keyof typeof b)[]).every(k=>k==='kept'||a[k]===b[k]));

function DeskCases(p:Props){
 const open=useDeskCase(),beside=!!open.id,phone=usePhone(),/* rows of two lines instead of the table */narrow=beside||phone,slot=useRef<HTMLDivElement>(null),list=useRef<HTMLUListElement>(null),[seen,setSeen]=useState(!beside);
 if(!beside&&!seen)setSeen(true);
 // Where the open case is drawn while this page shows.
 useEffect(()=>{const el=slot.current;setDeskCase({page:el});return()=>setDeskCase({page:null})},[]);
 useEffect(()=>{list.current?.querySelector('.on')?.scrollIntoView({block:'nearest'})},[open.id]);
 const pager=<nav className="dk-pages" aria-label="صفحات السجلات"><button type="button" className="dk-ic" disabled={p.page===1} aria-label="الصفحة السابقة" onClick={()=>p.onPage(p.page-1)}><ChevronRight size={16}/></button>
  {narrow?<span>{p.page.toLocaleString('en')} من {p.pages.toLocaleString('en')}</span>:pageList(p.page,p.pages).map((n,i,l)=><span key={n}>{i>0&&n-l[i-1]>1&&<i>…</i>}<button type="button" aria-label={`الصفحة ${n}`} aria-current={n===p.page?'page':undefined} onClick={()=>p.onPage(n)}>{n}</button></span>)}
  <button type="button" className="dk-ic" disabled={p.page===p.pages} aria-label="الصفحة التالية" onClick={()=>p.onPage(p.page+1)}><ChevronLeft size={16}/></button></nav>;
 return <section className={'dk-cases'+(beside?' beside':'')+(beside&&open.wide?' wide':'')} aria-label={p.title}>
  <div className="dk-lh"><header><h1>{p.title}</h1><b aria-live="polite">{p.total.toLocaleString('en')}</b><span className="dk-hi">
    {beside&&<button type="button" className="dk-ic" aria-label="عرض الجدول كاملاً" title="عرض الجدول كاملاً" onClick={p.onTable}><Table2 size={17}/></button>}
    {narrow&&<Pop className="dk-ic" label="الرولات والكشوف" button={<Printer size={17}/>}>{p.rolls.map(r=><button key={r.label} type="button" onClick={r.onClick}><r.icon size={16}/>{r.label}</button>)}{p.more&&<><hr/>{p.more}</>}</Pop>}
    {p.add&&<button type="button" className="dk-ic solid" aria-label={p.add.label} title={p.add.label} onClick={p.add.onClick}><Plus size={18}/></button>}</span></header>
   <div className="dk-find"><Find value={p.search} onChange={p.onSearch} boxRef={p.searchRef}/><Pop stay className="dk-fi" label="تصفية" on={p.filtering} button={<ListFilter size={16}/>}>{/* the list of two lines has no column heads to sort by */}{narrow&&<label className="field"><span>الترتيب</span><SelectList aria-label="ترتيب القضايا" value={p.sort.key+':'+p.sort.dir} onChange={e=>{const [key,dir]=e.target.value.split(':');p.onSort({key:key as CaseSortKey,dir:dir==='1'?1:-1})}}>{ORDERS.map(([v,l])=><option key={v} value={v}>{l}</option>)}{!ORDERS.some(([v])=>v===p.sort.key+':'+p.sort.dir)&&<option value={p.sort.key+':'+p.sort.dir}>حسب عمود الجدول</option>}</SelectList></label>}{p.filters}</Pop></div>
   <div className="dk-seg" role="group" aria-label="أقسام السجل">{p.segments.map(s=><button key={s.key} type="button" aria-pressed={s.on} onClick={s.onPick}>{s.label}{s.count!==undefined&&<span>{s.count.toLocaleString('en')}</span>}</button>)}</div></div>
  <div className="dk-tl">{!narrow&&<nav aria-label="الرولات والكشوف">{p.rolls.map(r=><button key={r.label} type="button" onClick={r.onClick}><r.icon size={15} aria-hidden/>{r.label}</button>)}{p.more&&<Pop className="dk-ic" label="استيراد وتصدير" button={<MoreHorizontal size={17}/>}>{p.more}</Pop>}</nav>}
   <div className="dk-counts">{p.counts.map(g=><span key={g.title} role="group" aria-label={g.title}><i aria-hidden>{g.title}</i>{g.items.map(x=><button key={x.label} type="button" className={x.late?'late':''} aria-pressed={x.on} disabled={!x.count&&!x.on} onClick={x.onPick}><b>{x.count.toLocaleString('en')}</b> <span>{x.label}</span></button>)}</span>)}</div></div>
  <div className="dk-chips">{p.loadingNote}{p.chips}</div>
  {!phone&&seen&&<div className={'dk-table'+(beside?' kept':'')}><CaseTable kept={beside} rows={p.rows} exec={p.exec} sort={p.sort} picked={p.picked} onSort={p.onSort} onPick={p.onPick} onOpen={p.onOpen}/></div>}
  {/* in a box of its own: a neighbour that comes or goes would have the browser style the whole table again */}
  <div className="dk-swap">{narrow?<div className="dk-list">{p.rows.length?<ul ref={list}>{p.rows.map(({c,line,dot})=><li key={c.id} className={c.id===open.id?'on':''}><button type="button" aria-label={'فتح القضية '+number(c)} aria-current={c.id===open.id||undefined} onClick={e=>p.onOpen(c,e)}><span data-glide={'p'+c.id}><b>{dot}{clientName(c)||'—'}</b><small>ضد {c.opponent||'غير مسجل'}</small></span><span className="dk-when"><b>{caseCode(c)||c.autoNumber||'بلا كود'}</b><small className={line.meter.tone==='red'?'late':''}>{line.meter.label}</small></span></button></li>)}</ul>:<Empty/>}{pager}</div>
  :<footer className="dk-foot">{p.picked.size>0?<span role="status">محدد {p.picked.size}<button type="button" onClick={p.onPrintPicked}>رول الأحكام للمحدد</button><button type="button" onClick={p.onClearPicked}>إلغاء التحديد</button></span>:<span>{p.total.toLocaleString('en')} سجل</span>}{pager}</footer>}</div>
  <div className="dk-slot" ref={slot}/>
 </section>;
}
export default memo(DeskCases);
