'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,BookOpen,Copy,Search} from 'lucide-react';
import {toast} from 'sonner';
import {copyText} from '@/lib/polyfills';
import {normalize} from '@/lib/domain';
import {normalizeDigits} from '@/lib/document-fields';
import {ABSENT_EN,LAW_NAME_EN,LAW_STATUS_EN,suspendedEn} from '@/lib/law-english';
import {articleName,citation,lawStatus,LAW_STATUS,memoOf,stem,type Article,type Hit,type Law,type LawBook} from '@/lib/law-library';

/** The words of the question, marked where the article says them. */
function Marked({text,words}:{text:string;words:string[]}){
 const stems=new Set(words.map(stem).filter(w=>w.length>2&&w!=='كويت'));if(!stems.size)return <>{text}</>;
 return <>{text.split(/(\s+)/).map((w,i)=>stems.has(stem(w))?<mark key={i}>{w}</mark>:w)}</>;
}
function ArticleBody({book,hit,words=[],en}:{book:LawBook;hit:Hit;words?:string[];en?:boolean}){
 const a=hit.article,known=lawStatus(hit.law.id,a.k),status=known&&en&&a.k?suspendedEn(a.k):known,memos=memoOf(book,hit);
 return <>{a.p.length?a.p.map((p,i)=><p key={i}><Marked text={p} words={words}/></p>):<p className="law-quiet">أُلغيت هذه المادة. النص السابق في الهوامش.</p>}
  {a.k&&status&&hit.law.id==='const'&&<p className="law-status" dir="auto">{status}</p>}
  {memos.length>0&&<details className="law-more"><summary>المذكرة التفسيرية</summary>{memos.map((m,i)=><div key={i}><b>{m.t}</b>{m.p.map((p,j)=><p key={j}>{p}</p>)}</div>)}</details>}
  {!!a.f?.length&&<details className="law-more"><summary>هوامش الطبعة</summary>{a.f.map((p,i)=><p key={i}>{p}</p>)}</details>}</>;
}
const copy=(h:Hit)=>void copyText(`«${h.article.p.join('\n')}»\n(${citation(h)})`).then(()=>toast.success('نُسخت المادة'));

/** The articles that answer a question: the text itself, its number and its law, nothing reworded. */
export function LawCards({book,hits:first,more=[],words,typed,missing,used,en,open}:{book:LawBook;hits:Hit[];more?:Hit[];words:string[];typed?:string[];missing:string;used:string[];en?:boolean;open:(law:string,k?:string)=>void}){
 const [all,setAll]=useState(false),hits=all?[...first,...more]:first,chips=typed||words;
 return <section className="law-hits" aria-label="نصوص القانون">
  <p className="law-found">{chips.length>0&&<>{en?'In your question:':'وردت في سؤالك:'} {chips.map(w=><span key={w}>{w}</span>)}</>}<small dir="auto">{en?'Text as issued, Ministry of Justice collection, February 2011. Check for later amendments.':`النص كما ورد في مجموعة وزارة العدل، طبعة ${book.edition}. تأكد من آخر تعديل.`}</small></p>
  {missing&&<p className="law-status" dir="auto">{en?`${ABSENT_EN[missing]||'That law'} is not in the library. These are related articles from the laws that are.`:`${missing} ليس في المكتبة. هذه مواد قريبة من القوانين الموجودة فيها.`}</p>}
  {hits.map(h=><article key={h.id} className={'law-card'+(used.includes(h.id)?' used':'')} dir="rtl">
   <header><h3>{articleName(h.article)}</h3><span>{h.law.short}</span>{en&&<span dir="ltr">{LAW_NAME_EN[h.law.id]}{h.article.k?`, art. ${h.article.k.replace(' مكرر',' bis').replace(' أ',' (a)').replace(' ب',' (b)')}`:''}</span>}{used.includes(h.id)&&<em>{en?'Used in the answer':'اعتمدت عليها الإجابة'}</em>}
    <button type="button" aria-label="نسخ المادة" title="نسخ المادة" onClick={()=>copy(h)}><Copy size={14}/></button>
    <button type="button" aria-label="فتح المادة في القانون" title="فتح المادة في القانون" onClick={()=>open(h.law.id,h.article.k)}><BookOpen size={14}/></button></header>
   {h.law.id!=='const'&&LAW_STATUS[h.law.id]&&<p className="law-status" dir="auto">{en&&LAW_STATUS_EN[h.law.id]||LAW_STATUS[h.law.id]}</p>}
   <ArticleBody book={book} hit={h} words={words} en={en}/></article>)}
  {more.length>0&&!all&&<button type="button" className="asst-open law-back" onClick={()=>setAll(true)}>{en?`Show the other ${more.length} articles that mention it`:`عرض باقي المواد التي ورد فيها (${more.length})`}</button>}
 </section>;
}

const plain=(s:string)=>normalizeDigits(normalize(s)).replace(/[ًٌٍَُِّْ]/g,'');
/** The whole collection: the laws, then one law with its chapters and articles, with a box that narrows them. */
export function LawLibrary({book,at,go,close}:{book:LawBook;at:{law?:string;k?:string};go:(at:{law?:string;k?:string})=>void;close:()=>void}){
 const [find,setFind]=useState(''),target=useRef<HTMLElement>(null);
 const law=book.laws.find(l=>l.id===at.law);
 useEffect(()=>{if(at.k)requestAnimationFrame(()=>target.current?.scrollIntoView({block:'center'}))},[at.law,at.k]);
 const q=plain(find.trim()),num=/^\d{1,3}$/.test(q);
 const shown=useMemo(()=>!law?[]:law.arts.filter(a=>!q||(num?a.k?.split(' ')[0]===q:plain([articleName(a),...a.p].join(' ')).includes(q))),[law,q,num]);
 const row=(l:Law)=>{const memos=book.laws.filter(m=>m.of===l.id),n=l.arts.filter(a=>a.k).length;
  return <div key={l.id} className="law-item"><button type="button" onClick={()=>{setFind('');go({law:l.id})}}><b>{l.short}</b><small>{l.title}</small><i>{n} {n>=3&&n<=10?'مواد':'مادة'}</i></button>
   {memos.map(m=><button key={m.id} type="button" className="law-memo" onClick={()=>{setFind('');go({law:m.id})}}>{m.short}</button>)}</div>};
 if(!law)return <><p className="asst-eyebrow">مكتبة القوانين</p><h2 className="asst-title">مجموعة التشريعات الكويتية <em>الجزء الأول، طبعة {book.edition}</em></h2>
  <p className="asst-note law-note">النصوص كما وردت في مجموعة وزارة العدل. صدرت بعدها تعديلات على بعض القوانين؛ المعروف منها مذكور عند القانون، فتأكد من آخر تعديل قبل الاعتماد على النص.</p>
  <div className="law-list">{book.laws.filter(l=>!l.of).map(row)}</div>
  <button type="button" className="asst-open law-back" onClick={close}><ArrowRight size={14}/> رجوع</button></>;
 return <><p className="asst-eyebrow"><button type="button" className="law-crumb" onClick={()=>go({})}><ArrowRight size={13}/> مكتبة القوانين</button></p><h2 className="asst-title">{law.title}</h2>
  {law.issued&&<p className="asst-note law-note">{law.issued}</p>}
  {LAW_STATUS[law.of||law.id]&&<p className="law-status">{LAW_STATUS[law.of||law.id]}</p>}
  <label className="law-find"><Search size={14}/><input value={find} onChange={e=>setFind(e.target.value)} placeholder="رقم مادة أو كلمة في هذا القانون" aria-label="بحث في هذا القانون"/>{q&&<small>{shown.length}</small>}</label>
  <div className="law-text">{shown.map((a:Article,i)=>{const head=(a.h||[]).join(' ← '),fresh=!!head&&head!==(shown[i-1]?.h||[]).join(' ← '),on=!!at.k&&a.k===at.k;
   return <section key={i} ref={on?target:undefined} className={on?'on':undefined}>{fresh&&<h4>{head}</h4>}<h3>{articleName(a)}{a.k&&<button type="button" aria-label="نسخ المادة" title="نسخ المادة" onClick={()=>copy({law,article:a,id:law.id+':'+a.k,direct:true})}><Copy size={13}/></button>}</h3>
    <ArticleBody book={book} hit={{law,article:a,id:'',direct:true}} words={q&&!num?find.trim().split(/\s+/):[]}/></section>})}
   {!shown.length&&<p className="law-quiet">لا مادة بهذا البحث في هذا القانون.</p>}
   {!q&&!!law.f?.length&&<details className="law-more"><summary>هوامش الطبعة</summary>{law.f.map((p,i)=><p key={i}>{p}</p>)}</details>}</div></>;
}
