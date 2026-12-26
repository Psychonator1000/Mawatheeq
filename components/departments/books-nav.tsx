import {useEffect,useMemo,useRef,useState} from 'react';
import {Search,ChevronLeft,ChevronDown,Plus,FileText,CheckCircle2,type LucideIcon} from 'lucide-react';
import {financeRequest} from '@/lib/local-auth';
import {normalize} from '@/lib/domain';
import {fold,type SearchHit} from '@/lib/finance';
import {money,toFils} from '@/lib/books';

export type NavItem={id:string;label:string;hint:string;badge?:number;alert?:boolean;words?:string};
export type NavGroup={id:string;title:string;/** Its name on the red bar, where it must fit under an icon. */short?:string;icon:LucideIcon;items:NavItem[]};
export type NavAction={id:string;label:string;words?:string;run:()=>void};
export type Attention={id:string;label:string;count:number;amount?:string;page:string;alert?:boolean};
const KIND_LABELS:Record<SearchHit['kind'],string>={contract:'عقد',instalment:'دفعة',expense:'مصروف',paper:'مستند',cheque:'شيك',move:'مستند محاسبي',partner:'شريك'};
type Hit={key:string;kind:'page'|'action'|'doc';label:string;sub:string;run:()=>void};

const closedKey='mawatheeq.books-nav-closed';
const readClosed=():string[]=>{try{const v=JSON.parse(localStorage.getItem(closedKey)||'[]');return Array.isArray(v)?v:[]}catch{return []}};
const matches=(q:string,text:string)=>{const words=fold(normalize(q)).split(' ').filter(Boolean),t=fold(normalize(text));return words.length>0&&words.every(w=>t.includes(w))};

/**
 * The accounting menu: every page in groups an accountant thinks in, with counts where something waits, and one box
 * («/» from anywhere) to jump to a page, start a document or open one by its number, reference or partner.
 */
export function BooksNav({groups,page,onPage,actions,onOpenHit,find=false}:{groups:NavGroup[];page:string;onPage:(id:string)=>void;actions:NavAction[];onOpenHit:(h:SearchHit)=>void;
 /** The pages stand on the red bar: only the search box is drawn, what it finds dropping under it. */find?:boolean}){
 const [q,setQ]=useState(''),[active,setActive]=useState(0),[docs,setDocs]=useState<{q:string;rows:SearchHit[]}>({q:'',rows:[]}),[closed,setClosed]=useState<string[]>(readClosed),input=useRef<HTMLInputElement>(null),scroller=useRef<HTMLDivElement>(null),rail=useRef<HTMLSpanElement>(null);
 // «/» puts the cursor in the box from anywhere on the page, except while typing or with a window open.
 useEffect(()=>{const key=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!t?.closest('input,textarea,select,[contenteditable=true]')&&!document.querySelector('[role=dialog]')){e.preventDefault();input.current?.focus();input.current?.select()}};
  addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[]);
 const term=q.trim();
 // The menu's own scroll bar: a thumb that follows the list and stretches with the scrolling speed, like the page rail.
 useEffect(()=>{const el=scroller.current,bar=rail.current;if(!el||!bar)return;let last=el.scrollTop,idle=0;
  const paint=()=>{const {scrollTop:t,scrollHeight:h,clientHeight:c}=el,can=h>c+2;bar.toggleAttribute('data-on',can);if(!can)return;
   const size=Math.max(c/h,.12);bar.style.setProperty('--thumb-size',(size*100).toFixed(2)+'%');bar.style.setProperty('--thumb-top',(t/(h-c)*(1-size)*100).toFixed(2)+'%')};
  const onScroll=()=>{const d=Math.abs(el.scrollTop-last);last=el.scrollTop;bar.style.setProperty('--rail-speed',Math.min(1,d/28).toFixed(2));bar.setAttribute('data-moving','');
   clearTimeout(idle);idle=window.setTimeout(()=>{bar.style.setProperty('--rail-speed','0');bar.removeAttribute('data-moving')},180);paint()};
  const size=new ResizeObserver(paint);size.observe(el);if(el.firstElementChild)size.observe(el.firstElementChild);
  el.addEventListener('scroll',onScroll,{passive:true});paint();
  return()=>{el.removeEventListener('scroll',onScroll);size.disconnect();clearTimeout(idle)}},[term]);
 useEffect(()=>{if(term.length<2)return;let live=true;const t=setTimeout(()=>{financeRequest<SearchHit[]>('search',{q:term}).then(r=>{if(live)setDocs({q:term,rows:r.slice(0,10)})}).catch(()=>{if(live)setDocs({q:term,rows:[]})})},220);return()=>{live=false;clearTimeout(t)}},[term]);
 const hits=useMemo<Hit[]>(()=>{if(!term)return [];
  const pages=groups.flatMap(g=>g.items.filter(i=>matches(term,i.label+' '+g.title+' '+i.hint+' '+(i.words||''))).map(i=>({key:'p:'+i.id,kind:'page' as const,label:i.label,sub:g.title,run:()=>onPage(i.id)}))).slice(0,7);
  const acts=actions.filter(a=>matches(term,a.label+' '+(a.words||''))).map(a=>({key:'a:'+a.id,kind:'action' as const,label:a.label,sub:'إنشاء',run:a.run})).slice(0,4);
  const found=docs.q===term?docs.rows.map(d=>({key:'d:'+d.kind+d.id,kind:'doc' as const,label:d.label,sub:[KIND_LABELS[d.kind],d.sub].filter(Boolean).join(' · '),run:()=>onOpenHit(d)})):[];
  return [...pages,...acts,...found]},[term,groups,actions,docs,onPage,onOpenHit]);
 const pick=(h:Hit)=>{h.run();setQ('');(document.activeElement as HTMLElement|null)?.blur()};
 function onKey(e:React.KeyboardEvent<HTMLInputElement>){
  if(e.key==='ArrowDown'){e.preventDefault();setActive(a=>Math.min(a+1,hits.length-1))}
  else if(e.key==='ArrowUp'){e.preventDefault();setActive(a=>Math.max(a-1,0))}
  else if(e.key==='Enter'&&hits[active]){e.preventDefault();pick(hits[active])}
  else if(e.key==='Escape'){setQ('');input.current?.blur()}
 }
 const toggle=(id:string)=>setClosed(c=>{const next=c.includes(id)?c.filter(x=>x!==id):[...c,id];try{localStorage.setItem(closedKey,JSON.stringify(next))}catch{/* this visit only */}return next});
 const icon={page:ChevronLeft,action:Plus,doc:FileText};
 const results=<ul className="books-go-results" id="books-go-results" role="listbox" aria-label="النتائج">{hits.length?hits.map((h,i)=>{const Icon=icon[h.kind];return <li key={h.key} role="option" aria-selected={i===active}>
   <button type="button" className={i===active?'active':''} onMouseEnter={()=>setActive(i)} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(h)}><Icon size={14} aria-hidden/><span><b>{h.label}</b><small>{h.sub}</small></span></button></li>})
   :<li className="muted books-go-none">{term.length<2?'اكتب حرفين على الأقل':'لا توجد نتيجة'}</li>}</ul>;
 const keys=<p className="books-keys"><kbd>/</kbd> أو <kbd>F3</kbd> بحث · <kbd>F2</kbd> جديد · <kbd>F5</kbd> حفظ · <kbd>F9</kbd> ترحيل · <kbd>Esc</kbd> إغلاق</p>;
 if(find)return <div className="books-find" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setQ('')}}>
  <label className="books-go dk-find"><Search size={15} aria-hidden/><input ref={input} value={q} onChange={e=>{setQ(e.target.value);setActive(0)}} onKeyDown={onKey} aria-label="اذهب إلى صفحة أو ابحث عن مستند"
   placeholder="صفحة أو اسم أو رقم أو مبلغ…" role="combobox" aria-expanded={!!term} aria-controls="books-go-results" autoComplete="off"/><kbd>/</kbd></label>
  <div className="books-drop">{term&&results}{keys}</div></div>;
 return <nav className="books-nav" aria-label="أقسام المحاسبة">
  <label className="books-go"><Search size={15} aria-hidden/><input ref={input} value={q} onChange={e=>{setQ(e.target.value);setActive(0)}} onKeyDown={onKey} aria-label="اذهب إلى صفحة أو ابحث عن مستند"
   placeholder="ابحث عن أي شيء: اسم، رقم، مبلغ…" role="combobox" aria-expanded={!!term} aria-controls="books-go-results" autoComplete="off"/><kbd>/</kbd></label>
  {/* Phones: the same pages as one list. */}
  <label className="books-nav-select"><span className="sr-only">الصفحة</span><select value={page} onChange={e=>onPage(e.target.value)} aria-label="صفحة المحاسبة">
   {groups.map(g=><optgroup key={g.id} label={g.title}>{g.items.map(i=><option key={i.id} value={i.id}>{i.label}{i.badge?` (${i.badge})`:''}</option>)}</optgroup>)}</select></label>
  <div className="books-nav-scroll-wrap"><div className="books-nav-scroll" ref={scroller}>
  {term?results
  :<div className="books-nav-groups">{groups.map(g=>{const open=!closed.includes(g.id)||g.items.some(i=>i.id===page),Icon=g.icon,count=g.items.reduce((n,i)=>n+(i.badge||0),0);
   // A section is a heading with an arrow that turns as it folds; its pages sit indented under a guide line.
   return <section key={g.id} className="books-nav-group" data-open={open||undefined}><button type="button" className="books-nav-title" aria-expanded={open} aria-controls={'books-nav-'+g.id} title={open?'طي القسم':'فتح القسم'} onClick={()=>toggle(g.id)}>
     <Icon size={15} aria-hidden/><span>{g.title}</span>{!open&&<small className="books-nav-count">{g.items.length}</small>}{!open&&count>0&&<i aria-hidden className="books-badge">{count}</i>}<ChevronDown size={15} aria-hidden className="books-nav-chev"/></button>
    <div className="books-nav-drawer" id={'books-nav-'+g.id} inert={!open}><ul>{g.items.map(i=><li key={i.id}><button type="button" className="books-nav-item" aria-current={i.id===page?'page':undefined} title={i.badge?`${i.hint} (${i.badge})`:i.hint} onClick={()=>onPage(i.id)}>
     <span>{i.label}</span>{!!i.badge&&<i aria-hidden className={'books-badge'+(i.alert?' alert':'')}>{i.badge>99?'99+':i.badge}</i>}</button></li>)}</ul></div></section>})}</div>}
  </div><span className="books-nav-rail" ref={rail} aria-hidden><i/></span></div>
  {keys}
 </nav>;
}

/** Where you are and what the page is for, so the page explains itself at a glance. */
export function PageHeader({group,item}:{group?:NavGroup;item?:NavItem}){
 if(!item)return null;
 return <header className="books-page-head"><p className="books-crumb">{group?.title}<ChevronLeft size={13} aria-hidden/></p><h2>{item.label}</h2><p className="muted">{item.hint}</p></header>;
}

/** What waits for the accountant today, each line opening the page where it is done. */
export function AttentionList({items,onPage}:{items:Attention[];onPage:(id:string)=>void}){
 const open=items.filter(i=>i.count>0);
 // Nothing waiting takes one quiet line, leaving the room to the journals.
 if(!open.length)return <p className="books-all-clear"><CheckCircle2 size={16} aria-hidden/> ما يحتاج انتباهك: لا شيء ينتظرك الآن.</p>;
 return <section className="panel books-attention"><div className="department-toolbar"><h2>ما يحتاج انتباهك</h2></div>
  <ul>{open.map(i=><li key={i.id}><button type="button" className={'books-attention-item'+(i.alert?' alert':'')} onClick={()=>onPage(i.page)}>
   <b className="mono">{i.count}</b><span>{i.label}</span>{i.amount&&<small className="mono" dir="ltr">{money(toFils(i.amount))}</small>}<ChevronLeft size={15} aria-hidden/></button></li>)}</ul>
 </section>;
}
