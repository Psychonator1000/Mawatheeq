'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,BookOpen,Copy,Search} from 'lucide-react';
import {toast} from 'sonner';
import {copyText} from '@/lib/polyfills';
import {normalize} from '@/lib/domain';
import {normalizeDigits} from '@/lib/document-fields';
import {ABSENT_EN,LAW_NAME_EN,LAW_STATUS_EN,suspendedEn} from '@/lib/law-english';
import {articleName,citation,GROUPS,lawStatus,LAW_STATUS,memoOf,stem,textDate,type Article,type Hit,type Law,type LawBook} from '@/lib/law-library';

/** The words of the question, marked where the article says them. */
function Marked({text,words}:{text:string;words:string[]}){
 const stems=new Set(words.map(stem).filter(w=>w.length>2&&w!=='كويت'));if(!stems.size)return <>{text}</>;
 return <>{text.split(/(\s+)/).map((w,i)=>stems.has(stem(w))?<mark key={i}>{w}</mark>:w)}</>;
}
function ArticleBody({book,hit,words=[],en}:{book:LawBook;hit:Hit;words?:string[];en?:boolean}){
 const a=hit.article,known=lawStatus(hit.law.id,a.k),status=known&&en&&a.k?suspendedEn(a.k):known,memos=memoOf(book,hit);
 return <>{a.p.length?a.p.map((p,i)=><p key={i}><Marked text={p} words={words}/></p>):<p className="law-quiet">{a.to?'أُلغيت هذه المواد.':'أُلغيت هذه المادة.'}{a.f?.length?' التفصيل في الهوامش.':''}</p>}
  {a.k&&status&&hit.law.id==='const'&&<p className="law-status" dir="auto">{status}</p>}
  {memos.length>0&&<details className="law-more"><summary>المذكرة التفسيرية</summary>{memos.map((m,i)=><div key={i}><b>{m.t}</b>{m.p.map((p,j)=><p key={j}>{p}</p>)}</div>)}</details>}
  {!!a.f?.length&&<details className="law-more"><summary>هوامش الطبعة</summary>{a.f.map((p,i)=><p key={i}>{p}</p>)}</details>}</>;
}
const copy=(h:Hit)=>void copyText(`«${h.article.p.join('\n')}»\n(${citation(h)})`).then(()=>toast.success('نُسخت المادة'));

/** The articles that answer a question: the text itself, its number and its law, nothing reworded. */
export function LawCards({book,hits:first,more=[],words,typed,terms,missing,used,en,open}:{book:LawBook;hits:Hit[];more?:Hit[];words:string[];typed?:string[];terms?:string[];missing:string;used:string[];en?:boolean;open:(law:string,k?:string)=>void}){
 const [all,setAll]=useState(false),hits=all?[...first,...more]:first,chips=terms||typed||words;
 return <section className="law-hits" aria-label="نصوص القانون">
  <p className="law-found">{chips.length>0&&<>{terms?en?'Searched for:':'بُحث عن:':en?'In your question:':'وردت في سؤالك:'} {chips.map(w=><span key={w}>{w}</span>)}</>}<small dir="auto">{en?'Text as issued; each law shows how new its text is. Check for later amendments.':'النص كما صدر، وتاريخه عند كل قانون. تأكد من آخر تعديل.'}</small></p>
  {missing&&<p className="law-status" dir="auto">{en?`${ABSENT_EN[missing]||'That law'} is not in the library. These are related articles from the laws that are.`:`${missing} ليس في المكتبة. هذه مواد قريبة من القوانين الموجودة فيها.`}</p>}
  {hits.map((h,i)=><article key={h.id} className={'law-card'+(used.includes(h.id)?' used':'')} dir="rtl">
   <header><h3>{articleName(h.article)}</h3><span>{h.law.short}</span>{en&&<span dir="ltr">{LAW_NAME_EN[h.law.id]}{h.article.k?`, art. ${h.article.k.replace(' مكرر',' bis').replace(' أ',' (a)').replace(' ب',' (b)')}`:''}</span>}<small className="law-date" dir="auto">{en?h.law.asOf?'Text to 1 July 2025':'February 2011 edition':textDate(book,h.law)}</small>{used.includes(h.id)&&<em>{en?'Used in the answer':'اعتمدت عليها الإجابة'}</em>}
    <button type="button" aria-label="نسخ المادة" title="نسخ المادة" onClick={()=>copy(h)}><Copy size={14}/></button>
    <button type="button" aria-label="فتح المادة في القانون" title="فتح المادة في القانون" onClick={()=>open(h.law.id,h.article.k)}><BookOpen size={14}/></button></header>
   {h.law.id!=='const'&&LAW_STATUS[h.law.id]&&(/للرجوع فقط/.test(LAW_STATUS[h.law.id])||hits.findIndex(x=>x.law.id===h.law.id)===i)&&<p className="law-status" dir="auto">{en&&LAW_STATUS_EN[h.law.id]||LAW_STATUS[h.law.id]}</p>}
   <ArticleBody book={book} hit={h} words={words} en={en}/></article>)}
  {more.length>0&&!all&&<button type="button" className="asst-open law-back" onClick={()=>setAll(true)}>{en?`Show ${more.length} more articles`:`عرض مواد أخرى (${more.length})`}</button>}
 </section>;
}

const plain=(s:string)=>normalizeDigits(normalize(s)).replace(/[ًٌٍَُِّْ]/g,'');
/** The whole collection: the laws, then one law with its chapters and articles, with a box that narrows them. */
export function LawLibrary({book,at,go,close}:{book:LawBook;at:{law?:string;k?:string};go:(at:{law?:string;k?:string})=>void;close:()=>void}){
 const [find,setFind]=useState(''),target=useRef<HTMLElement>(null);
 const law=book.laws.find(l=>l.id===at.law);
 useEffect(()=>{if(at.k)requestAnimationFrame(()=>target.current?.scrollIntoView({block:'center'}))},[at.law,at.k]);
 const q=plain(find.trim()),num=/^\d{1,4}$/.test(q);
 const shown=useMemo(()=>!law?[]:law.arts.filter(a=>!q||(num?a.k?.split(' ')[0]===q||!!a.to&&+q>=+a.k!&&+q<=+a.to:plain([articleName(a),...a.p].join(' ')).includes(q))),[law,q,num]);
 const row=(l:Law)=>{const memos=book.laws.filter(m=>m.of===l.id),n=l.arts.filter(a=>a.k).length;
  return <div key={l.id} className="law-item"><button type="button" onClick={()=>{setFind('');go({law:l.id})}}><b>{l.short}</b><small>{l.title}</small><i>{n===2?'مادتان':`${n} ${n>=3&&n<=10?'مواد':'مادة'}`} · {textDate(book,l)}{LAW_STATUS[l.id]&&l.id!=='const'?' · صدر بعده تعديل':''}</i></button>
   {memos.map(m=><button key={m.id} type="button" className="law-memo" onClick={()=>{setFind('');go({law:m.id})}}>{m.short}</button>)}</div>};
 const laws=book.laws.filter(l=>!l.of),named=laws.filter(l=>!q||plain(l.short+' '+l.title).includes(q));
 if(!law)return <><p className="asst-eyebrow">مكتبة القوانين</p><h2 className="asst-title">القوانين الكويتية <em>{laws.length} قانوناً ولائحة</em></h2>
  <p className="asst-note law-note">النصوص كما صدرت، وعند كل قانون التاريخ الذي يصل إليه نصه. ما عُرف من تعديل بعده مذكور عند القانون، فتأكد من آخر تعديل قبل الاعتماد على النص.</p>
  <label className="law-find"><Search size={14}/><input value={find} onChange={e=>setFind(e.target.value)} placeholder="اسم القانون أو رقمه" aria-label="بحث في أسماء القوانين"/>{q&&<small>{named.length}</small>}</label>
  {GROUPS.map(([name,ids])=>{const here=named.filter(l=>ids.includes(l.id));return here.length>0&&<section key={name} className="law-group"><h3>{name}</h3><div className="law-list">{here.map(row)}</div></section>})}
  {!named.length&&<p className="law-quiet">لا قانون بهذا الاسم في المكتبة.</p>}
  <button type="button" className="asst-open law-back" onClick={close}><ArrowRight size={14}/> رجوع</button></>;
 return <><p className="asst-eyebrow"><button type="button" className="law-crumb" onClick={()=>{setFind('');go({})}}><ArrowRight size={13}/> مكتبة القوانين</button></p><h2 className="asst-title">{law.title}</h2>
  <p className="asst-note law-note">{textDate(book,law)}.{law.issued?' '+law.issued:''}</p>
  {LAW_STATUS[law.of||law.id]&&<p className="law-status">{LAW_STATUS[law.of||law.id]}</p>}
  <label className="law-find"><Search size={14}/><input value={find} onChange={e=>setFind(e.target.value)} placeholder="رقم مادة أو كلمة في هذا القانون" aria-label="بحث في هذا القانون"/>{q&&<small>{shown.length}</small>}</label>
  <div className="law-text">{shown.map((a:Article,i)=>{const head=(a.h||[]).join(' ← '),fresh=!!head&&head!==(shown[i-1]?.h||[]).join(' ← '),on=!!at.k&&a.k===at.k;
   return <section key={i} ref={on?target:undefined} className={on?'on':undefined}>{fresh&&<h4>{head}</h4>}<h3>{articleName(a)}{a.k&&<button type="button" aria-label="نسخ المادة" title="نسخ المادة" onClick={()=>copy({law,article:a,id:law.id+':'+a.k,direct:true})}><Copy size={13}/></button>}</h3>
    <ArticleBody book={book} hit={{law,article:a,id:'',direct:true}} words={q&&!num?find.trim().split(/\s+/):[]}/></section>})}
   {!shown.length&&<p className="law-quiet">لا مادة بهذا البحث في هذا القانون.</p>}
   {!q&&!!law.f?.length&&<details className="law-more"><summary>هوامش الطبعة</summary>{law.f.map((p,i)=><p key={i}>{p}</p>)}</details>}</div></>;
}
