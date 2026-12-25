'use client';
import {textDir} from '@/lib/text-dir';
import {Fragment,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {answerLists,aboutOne,askedLanguage,asksHow,asksStory,asksLaws,followUp,storiesIn,caseNumbers,factsToSend,manyLaws,shortOf,newestAsked,saysNothing,type AnswerList} from '@/lib/assistant-ask';
import {useEscape} from '@/lib/use-escape';
import {Lightbulb,Send,Trash2,X,ArrowUpLeft,Copy,Download,KeyRound,Scale} from 'lucide-react';
import {toast} from 'sonner';
import {assistantRequest} from '@/lib/local-auth';
import {copyText} from '@/lib/polyfills';
import {useAssistantSlot} from './chat-slot';
import {VIEW_ITEMS} from '@/lib/view-map';
import {caseFiltersHash,EXTRA_FIELDS} from '@/lib/case-browse';
import {normalize,todayISO,DEFAULT_RULES} from '@/lib/domain';
import {pageHelp} from './page-help';
import {cachedAccess} from '@/lib/boot-cache';
import {canSee,effectiveView,itemGranted} from '@/lib/view-map';
import {departmentPages,type CollectionRecord} from '@/lib/departments';
import {missingFieldKeys,COLLECTION_LABELS} from '@/lib/collection-documents';
import {lookupGuide,needsLookup,smallTalk,planFacts,planList,planTitle,readPlan,type Found,type Spec} from '@/lib/assistant-plan';
import {TypedText,WaitingLines} from '@/components/typed-text';
import {NightSwitch} from './night';
import {openWorkspace,requestOpen} from '@/lib/open-record';
import {ABSENT_EN,isEnglish,LAW_NAME_EN} from '@/lib/law-english';
import {caseLaws as lawsForCase,type CaseForLaws} from '@/lib/case-laws';
import {articleName,checkAnswer,findLaw,inArabic,lawFacts,loadLaws,shortName,type Hit,type LawAnswer,type LawBook,findByTerms,keepLaw,keptLaw,LAW_TERMS,readLawTerms} from '@/lib/law-library';
import {saveBlob} from './shared';
import {LawCards,LawLibrary} from './law-library';
import {usePageLock} from '@/lib/page-lock';

type Message={role:'user'|'assistant';text:string;open?:Open|null;at?:string};
type Open={page:string;filters?:Record<string,string>};
type Station={id:string;name:string;version?:string;lastSeen?:string;online:boolean;waiting?:string};
/** Why the assistant's computer is on but not answering yet (it connects by itself once the program there is opened). */
const WAITING:Record<string,string>={off:'الجهاز جاهز. افتح برنامجك عليه ويتصل وحده.',key:'البرنامج على الجهاز يطلب مفتاحه. الصقه في النافذة التي فُتحت هناك.',empty:'البرنامج مفتوح على الجهاز بلا نموذج محمّل.'};
type State={online:boolean;canManage:boolean;messages:Message[];stations:Station[]};

/** Ready-made requests (owner, 30 November 2026: «preset questions / requests for ease of use though leave free typing as is»). */
const PRESETS=['ما جلساتي اليوم وغداً؟','لخّص القضية رقم …','ما القضايا التي انتهت مهلة الطعن فيها؟','ما القضايا التي تنتهي مهلة الطعن فيها خلال خمسة أيام؟','افتح الأحكام التي انتهت مهلة الطعن فيها','ما الذي ينقص ملفات التحصيل؟','ما حقوق المتهم عند القبض عليه؟','المادة ١٦٦ من الدستور'];

// What the assistant may open: the pages of the cases workspace, and the register's filters (lib/case-browse.ts).
const PAGES=VIEW_ITEMS.filter(v=>v.kind==='page').map(v=>({page:v.id.replace(/^page:/,''),label:v.label,group:v.group||''}));
/** The pages this person has: the assistant offers no other. */
function myPages(){
 const a=cachedAccess();if(!a)return PAGES;
 const view=effectiveView(a);
 return PAGES.filter(p=>{const item=VIEW_ITEMS.find(v=>v.id==='page:'+p.page)!;return itemGranted(a,item)&&canSee(view,item.id)});
}
/** Where things are done in the app, for «how do I …» questions: only what is surely so. */
const GUIDE=[
 'مساحة «القضايا» فيها الصفحات في القائمة الجانبية، وكل قضية تُفتح في نافذة بتبويبات: بيانات الحكم، الجلسات، درجات التقاضي، الطعن والتنفيذ، السير الزمني، المستندات.',
 'تسجيل جلسة في التقرير اليومي: افتح صفحة «مهام اليوم والتقرير» (مساحة «القضايا»، قسم «الجلسات والمواعيد»). جلسات يومك تظهر في قائمة اليوم: اضغط «ترحيل» بجانب الجلسة، واختر «قرار الجلسة»، وحدد تاريخ الجلسة التالية وساعتها إن طُلب، واكتب التفاصيل إن أردت، ثم «حفظ في القضية»؛ فتُسجَّل في القضية وتُضاف إلى تقريرك بنفسها.',
 'جلسة حضرتها وليست في قائمتك: في قسم «ما عملته اليوم» اضغط «+ جلسة حضرتها»، واكتب كود القضية، والمحكمة / الدائرة، وما تم في الجلسة / القرار، والإجراء المطلوب بعد الجلسة.',
 'أزرار التقرير الأخرى: «+ مهمة أنجزتها»، «+ عمل إداري في المحكمة»، «+ مراجعة خارجية»، «+ ملاحظة أو معوق». «حفظ مسودة» يحفظ لتكمله لاحقاً ولا يُعد مُرسلاً، و«إرسال التقرير» يسلّمه. المهمة في القائمة تُغلق بزر «إتمام» بعد كتابة نتيجتها وتُضاف إلى التقرير.',
 'تُكتب أكواد الملفات في خانات التقرير نفسه، لا في خانة «بحث سريع» أعلى الصفحة (تلك للبحث فقط).',
 'إن لم تظهر «مهام اليوم والتقرير» أو لم يظهر زر «ترحيل»، فالتقرير أو التعديل غير مفعّل لحسابك: يفعّله مسؤول المكتب من «فريق المكتب» ← «تعديل الصلاحيات».',
 'في «سجل الأحكام» شريط تصفية: السنة والشهر والكود والخصم، و«تصفية أدق» فيها الطعن (مطعون فيه / لا طعن) ومهلة الطعن والمحكمة والمحامي وصفة الموكل والتنفيذ.',
 '«المواعيد والمتابعة» تعرض المهل المنتهية والقريبة وجلسات يوم مختار.',
 'مساحة «التحصيل»: ملفات التحصيل، و«من أوامر أداء (PDF)» لقراءة أوامر الأداء، و«طباعة الحافظة والدعوى» لطباعة الأوراق وحفظها في مجلد التسليم. الأمر الذي تعذرت قراءته يُقرأ بزر «اقرأه بالمساعد» في مراجعة القراءة.',
 'مساحة «الملفات»: المسح اليومي ومجلدات القضايا وأوامر الأداء، و«الوارد» ينقل ملفات PDF إلى مجلد يوم مسحها.',
 'زر «الطلبات» أعلى الصفحة لإرسال طلب إلى زميل، وزر المحادثات للمراسلة داخل المكتب.',
];
const FILTERS={cases:{search:'بحث نصي',code:'الكود',opponent:'الخصم',sessions:'الجلسة القادمة (upcoming=من اليوم | week=خلال سبعة أيام | month=خلال ثلاثين يوماً | none=لا جلسة قادمة)',year:'سنة الحكم YYYY',month:'شهر الحكم MM',category:'execution|insurance|telecom',
 ...Object.fromEntries(EXTRA_FIELDS.map(f=>[f.key,f.label+(f.names?' ('+Object.entries(f.names).map(([k,v])=>k+'='+v).join(' | ')+')':f.key==='deadline'?' (انتهت المهلة | خلال خمسة أيام)':'')])),from:'تاريخ الحكم من YYYY-MM-DD',to:'إلى YYYY-MM-DD',subject:'الموضوع'}};

/** The page an answer asks to open, by the person's own screen and rights. */
export function openTarget(o:Open){
 const page=String(o.page||'').replace(/^page:/,'');
 if(!myPages().some(p=>p.page===page))return false;
 // From any workspace: the cases workspace opens on that page (it reads the address when it opens), and one already
 // open is told even when the address was already the same (the «فتح» button did nothing, owner, 30 November 2026).
 location.hash=page==='cases'?caseFiltersHash({...(o.filters||{})}):'#'+page;
 openWorkspace('legal');
 window.dispatchEvent(new HashChangeEvent('hashchange'));
 return true;
}

const plusDays=(iso:string,n:number)=>{const d=new Date(iso+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
type Facts={total:number;cases:unknown[]};
const list=(l:Record<string,string|number>)=>assistantRequest<Facts>('facts',{list:l}).catch(()=>null);
/**
 * What a question is sent with, by what it asks about (owner, 30 November 2026: «what an awful start»: a question about
 * deadlines went with no cases at all): the sessions of the days it names, the deadlines passed or near, the collection
 * files and what they lack, the cases matching a number or a name, and where things are done in the app. All of it
 * through the person's own access.
 */
async function gatherFacts(asked:string,today:string,name:string){
 const question=inArabic(asked);
 const out:Record<string,unknown>={};
 const tasks:Promise<void>[]=[];
 const terms=[...new Set([...(name?[name]:[]),...caseNumbers(asked),...(question.match(/(?:ضد|الخصم|الموكل|المدين)\s+([ء-ي]+(?:\s+[ء-ي]+)?)/g)||[]).map(t=>t.replace(/^(?:ضد|الخصم|الموكل|المدين)\s+/,''))])].slice(0,3);
 for(const t of terms)tasks.push(assistantRequest<Facts>('facts',{q:t}).then(r=>{out[`قضايا تطابق «${t}»`]=r}).catch(()=>{}));
 if(/جلس|موعد|مواعيد|متابع|رول|اليوم|غد|أسبوع|اسبوع/.test(question)){
  const week=/أسبوع|اسبوع/.test(question),days=week?[0,1,2,3,4,5,6]:/بعد غد/.test(question)?[2]:/غد/.test(question)&&!/اليوم/.test(question)?[1]:[0,1];
  // The days in their order, whichever answers first; one with nothing on it is not listed.
  tasks.push(Promise.all(days.map(n=>{const day=plusDays(today,n);return list({view:'deadlines',deadlineFilter:'followup',reportDate:day,limit:40}).then(r=>[day,r] as const)}))
   .then(all=>{const some=all.filter(([,r])=>r?.total);if(week)out['الجلسات خلال سبعة أيام']={total:all.reduce((n,[,r])=>n+(r?.total||0),0)};for(const [day,r] of some.length?some:all.slice(0,1))if(r)out[`جلسات ومتابعات يوم ${day}`]=r}));
 }
 if(/طعن|مهل|استئناف|تمييز|انتهت|تنتهي/.test(question)){
  tasks.push(list({view:'deadlines',deadlineFilter:'overdue',reportDate:today,limit:15}).then(r=>{if(r)out['قضايا انتهت مهلة الطعن فيها']=r}));
  tasks.push(list({view:'deadlines',deadlineFilter:'soon',reportDate:today,limit:15}).then(r=>{if(r)out['قضايا تنتهي مهلة الطعن فيها خلال خمسة أيام']=r}));
 }
 const newest=newestAsked(asked);
 if(newest)tasks.push(list({view:'newest',limit:newest}).then(r=>{if(r)out['أحدث القضايا المضافة']=r}));
 if(/تحصيل|ينقص|ناقص|أوامر الأداء|امر اداء|أمر أداء/.test(question))tasks.push(departmentPages<CollectionRecord>('collections','records_page').then(rows=>{
  const files=rows.filter(r=>r.kind==='file'&&!r.archived),lacking=files.map(f=>({f,need:[...missingFieldKeys(f.payload).entries()].filter(([,k])=>k.includes('claim')).map(([k])=>COLLECTION_LABELS[k]||k)})).filter(x=>x.need.length);
  const byField:Record<string,number>={};for(const x of lacking)for(const n of x.need)byField[n]=(byField[n]||0)+1;
  out['ملفات التحصيل']={total:files.length,lacking:lacking.length,lackingByField:byField,
   examples:lacking.slice(0,25).map(x=>({auto:x.f.payload.orderAuto||x.f.payload.fileAutoNumber||'',debtor:x.f.payload.defendant||'',lacks:x.need}))};
 }).catch(()=>{}));
 // Where things are done goes with a question that asks how or where, or that nothing else was found for (owner, 30
 // November 2026); with a list of cases it only made the answer slower (a minute, 23 December 2026).
 if(asksHow(asked)||!tasks.length)out['دليل التطبيق']=[...GUIDE,...['cases','deadlines','work','clients','verification','conflicts'].flatMap(v=>pageHelp(v,DEFAULT_RULES).map(([t,x])=>`${t}: ${x}`))];
 await Promise.all(tasks);
 return out;
}

/** The pages a short question points at: by its own words, then by a page's name. */
function pagesFor(question:string):Open[]{
 const q=normalize(inArabic(question)),n=q.split(' ').filter(Boolean).length;if(!n||n>4)return [];
 const out=new Set<string>();
 if(/جلس|موعد|مواعيد|مهل|طعن/.test(q))out.add('deadlines');
 if(/قضيه|قضايا|دعاوي/.test(q))out.add('cases');
 for(const p of PAGES){const label=normalize(p.label).split(' ');if(q.split(' ').some(w=>w.length>3&&label.some(l=>l.replace(/^ال/,'')===w.replace(/^ال/,''))))out.add(p.page)}
 return myPages().filter(p=>out.has(p.page)).slice(0,3).map(p=>({page:p.page}));
}
/** The labels of the work and the figures, for a question in English. */
const LABEL_EN:[RegExp,string][]=[[/^قضايا تطابق «(.*)»$/,'Cases matching “$1”'],[/^جلسات ومتابعات يوم (.*)$/,'Hearings on $1'],[/^قضايا انتهت مهلة الطعن فيها$/,'Cases past the appeal deadline'],[/^قضايا تنتهي مهلة الطعن فيها خلال خمسة أيام$/,'Appeal deadline within five days'],
 [/^الجلسات خلال سبعة أيام$/,'Hearings within seven days'],[/^أحدث القضايا المضافة$/,'Latest cases added'],[/^ملفات تحصيل مفتوحة$/,'Open collection files'],[/^ينقصها شيء للدعوى$/,'Missing something for the claim'],[/^ملفات التحصيل$/,'Collection files']];
const labelIn=(en:boolean,s:string)=>{if(en)for(const [re,to] of LABEL_EN)if(re.test(s))return s.replace(re,to);return s};

type Step={label:string;done:boolean};
/** The figures an answer rests on, as tiles (owner, 21 December 2026: «I reaaallly like how clean it looks»). */
function tilesOf(facts:Record<string,unknown>):{label:string;value:number}[]{
 const out:{label:string;value:number}[]=[];
 for(const [k,v] of Object.entries(facts)){
  if(!v||typeof v!=='object'||Array.isArray(v))continue;const o=v as {total?:number;lacking?:number};
  if(k==='ملفات التحصيل'){if(typeof o.total==='number')out.push({label:'ملفات تحصيل مفتوحة',value:o.total});if(typeof o.lacking==='number')out.push({label:'ينقصها شيء للدعوى',value:o.lacking});continue}
  if(typeof o.total==='number')out.push({label:k,value:o.total});
 }
 return out.slice(0,4);
}
/** The question as a heading: its first part plain, the rest in the office's colour. */
function headline(q:string){
 const words=q.trim().split(/\s+/);if(words.length<4)return <>{q}</>;
 const cut=Math.ceil(words.length/2);return <>{words.slice(0,cut).join(' ')} <em>{words.slice(cut).join(' ')}</em></>;
}

/**
 * «المساعد» (owner, 30 November 2026): questions about the office's cases and files and about the app, summaries, and
 * pages opened with their filters. It reads only what the person asking may see, sent with each question, and changes
 * nothing. One conversation a person, the same on every computer.
 */
export default function Assistant(){
 const slot=useAssistantSlot();
 const [open,setOpen]=useState(false),[state,setState]=useState<State|null>(null),[text,setText]=useState(''),[busy,setBusy]=useState(false),[made,setMade]=useState<{name:string;code:string}|null>(null);
 usePageLock(open);
 const [steps,setSteps]=useState<Step[]>([]),[tiles,setTiles]=useState<{label:string;value:number|string}[]>([]);
 // The laws (owner, 22 December 2026): found on this computer from the question's own words, whether the station answers or not.
 const last=useRef<{question:string;lookup:Spec}|null>(null);
 /** The last question with what it was answered from, for the ones that speak of it. */
 const carry=useRef<{question:string;facts:Record<string,unknown>;shown:AnswerList[]}|null>(null),[caseLaws,setLaws]=useState<LawAnswer|null>(null);
 // What was sent and is being read, shown while the answer is awaited; and whether the answer has just come.
 const [reading,setReading]=useState<string[]>([]),[fresh,setFresh]=useState(false),typedOut=useCallback(()=>setFresh(false),[setFresh]);
 const [whole,setWhole]=useState('');
 const [lists,setLists]=useState<AnswerList[]>([]);
 const [book,setBook]=useState<LawBook|null>(null),[bookError,setBookError]=useState(''),[local,setLocal]=useState(''),[matched,setMatched]=useState(''),[browse,setBrowse]=useState<{law?:string;k?:string}|null>(null);
 const list=useRef<HTMLDivElement>(null);
 useEscape(open,()=>setOpen(false));
 const load=useCallback(async()=>{try{setState(await assistantRequest<State>('state'))}catch{/* not installed yet */}},[]);
 useEffect(()=>{if(!open)return;const t=setInterval(()=>{if(!document.hidden&&!busy)void load()},8000);return()=>clearInterval(t)},[open,busy,load]);
 useEffect(()=>{list.current?.scrollTo({top:0})},[state?.messages.length,busy,browse?.law]);
 useEffect(()=>{if(open&&!book)loadLaws().then(b=>{setBook(b);setBookError('')}).catch(e=>setBookError((e as Error).message))},[open,book]);
 /** What the assistant's computer returned for a request, once it has. */
 async function answered(id:string){
  for(let i=0;i<150;i++){
   await new Promise(r=>setTimeout(r,i<10?1200:2000));
   const r=await assistantRequest<{status:string;answer?:{text:string;open?:Open|null};error?:string}>('poll',{id});
   if(r.status==='done')return r.answer||null;
   if(r.status==='failed')throw new Error(r.error||'تعذرت الإجابة.');
  }
  return null;
 }
 async function ask(q:string){
  const typed=q.trim();if(!typed||busy)return;
  const before=(state?.messages||[]).filter(m=>m.role==='user').map(m=>m.text).reverse(),said0=(state?.messages||[]).filter(m=>m.role==='assistant').pop()?.text||'';
  // «Try again» is the question before it, asked once more.
  const question=followUp(typed)==='again'?carry.current?.question||before.find(x=>followUp(x)!=='again')||typed:typed,back=followUp(question);
  setBusy(true);setText('');setTiles([]);setLists([]);setMatched('');setBrowse(null);setLaws(null);keepLaw('',null);setLocal(question);setReading([]);setFresh(true);
  // The work shown as it goes (owner, 21 December 2026): each step, then what was gathered, then the writing.
  const online=!!state?.online,eng=isEnglish(question),t=(ar:string,en:string)=>eng?en:ar;
  const step=(label:string)=>setSteps(l=>[...l.map(x=>({...x,done:true})),{label,done:false}]);
  setSteps([{label:t('قراءة السؤال','Reading the question'),done:false}]);
  try{
   // The laws first: shown at once, before anything is sent anywhere.
   step(t('البحث في مكتبة القوانين','Searching the laws'));
   const laws=await loadLaws().catch(()=>null);if(laws)setBook(laws);
   const law=laws&&back!=='restate'?findLaw(laws,question):null;let found=law?.hits||[];const name=law?.sure||law?.missing?'':shortName(question);
   if(found.length)step(eng?`${found.length} article${found.length===1?'':'s'} on your question`:found.length===1?'مادة واحدة تخص سؤالك':found.length===2?'مادتان تخصان سؤالك':`${found.length} مواد تخص سؤالك`);
   // A question asked in one's own words: the assistant first says it in the law's terms, and the articles are found by
   // those (owner, 24 December 2026: only «court» was understood of «if someone didn't come to their court day»).
   const inLawTerms=async(q:string)=>{step(t('صياغة السؤال بمصطلحات القانون','Putting it in the law’s terms'));
    const {id}=await assistantRequest<{id:string}>('plan',{question:q,context:{lookup:LAW_TERMS}});return readLawTerms(await answered(id).catch(()=>null))};
   const byTerms=(terms:{terms:string[];laws:string[]}|null)=>{const r=laws&&terms&&findByTerms(laws,terms,law);if(!r||!r.hits.length)return;found=r.hits;setLaws(r);keepLaw(question,r);step(eng?`${found.length} articles on your question`:`مواد تخص سؤالك: ${found.length}`)};
   // The facts: the cases this person may see that match the numbers or words asked about (at most three searches).
   step(t('جمع ما يخص سؤالك مما يحق لك رؤيته','Gathering what you may see'));
   const today=todayISO(),hello=smallTalk(question);
   // What speaks of the case just shown is answered from that case's own record.
   let kept=!back||law?.sure?null:carry.current?.facts||null;
   if(!kept&&back&&!law?.sure){const q0=before.find(x=>caseNumbers(x).length);if(q0)kept=await gatherFacts(q0,today,'')}
   if(kept&&back==='about'&&!storiesIn(kept).length)kept=null;
   const facts:Record<string,unknown>=hello?{}:kept?{...kept}:await gatherFacts(question,today,name);
   delete facts['الإجابة السابقة'];
   // A word that is no name in the register says nothing about cases.
   if(name&&!(facts[`قضايا تطابق «${name}»`] as Facts|undefined)?.total)delete facts[`قضايا تطابق «${name}»`];
   let shown=kept&&carry.current?.facts?carry.current.shown:answerLists(facts);
   // Anything else about the records: the assistant says what to look for, and the search and the counting are done here.
   const known=shown.some(l=>l.title.startsWith('قضايا تطابق')&&(l.total===1||l.total<=5&&caseNumbers(question).length>0))||asksHow(question)&&!shown.length||!!name&&shown.length>0;
   if(online&&!back&&!hello&&found.length&&!law?.missing&&!found[0].direct&&!storiesIn(facts).length&&question.split(/\s+/).length>=4)byTerms(await inLawTerms(question).catch(()=>null));
   if(online&&!kept&&!hello&&!found.length&&!law?.missing&&!known&&needsLookup(question,shown.length>0)){
    step(t('تحديد ما يُبحث عنه','Working out what to look up'));
    const names=await assistantRequest<Record<string,string[]>>('names').catch(()=>({}));
    const {id:planId}=await assistantRequest<{id:string}>('plan',{question,context:{today,lookup:lookupGuide(cachedAccess()?.sections||[]),names,...(last.current?{previous:last.current}:{})}});
    const plan=await answered(planId).catch(()=>null);if(!shown.length)byTerms(readLawTerms(plan));
    const spec=found.length?null:readPlan(plan),r=spec&&await assistantRequest<Found>('lookup',spec).catch(()=>null);
    if(spec&&r){
     for(const k of Object.keys(facts))delete facts[k];
     facts['نتيجة البحث']={searched:planTitle(spec,false),...planFacts(r,spec)};last.current={question,lookup:spec};
     shown=[planList(spec,r,eng)];
     // One to three cases: each with its whole record, so that anything about them can be said.
     if(spec.about==='cases'&&!spec.groupBy&&r.total<=3)await Promise.all((r.rows||[]).map(async c=>{const n=String(c.autoNumber||c.code||'');if(!/^\d{1,12}$/.test(n))return;
      const f=await assistantRequest<Facts>('facts',{q:n}).catch(()=>null);if(f?.total&&f.total<=3)facts[`قضايا تطابق «${n}»`]=f}));
    }
   }
   // The laws behind a case: found by what each case is about, since the question itself names no subject.
   const stories=storiesIn(facts),lawsOfCase=stories.length>0&&asksLaws(question)&&!law?.sure&&!!laws;
   if(lawsOfCase){
    const each=stories.slice(0,3).map(s=>lawsForCase(laws!,s as CaseForLaws,stories.length>1?5:7));
    found=each.flat().filter((h,i,l)=>l.findIndex(x=>x.id===h.id)===i);
    setLaws({hits:found,words:[],missing:'',noArticle:'',more:[],law:'',sure:false});
    if(found.length)step(eng?`${found.length} articles on the subject of the case`:`مواد تخص موضوع القضية: ${found.length}`);
   }
   if(!hello)carry.current={question,facts:stories.length||!kept?{...facts}:kept,shown};else if(carry.current)carry.current={...carry.current,question};
   if(back==='restate'&&said0)facts['الإجابة السابقة']=said0;
   for(const k of Object.keys(facts))if(k!=='الإجابة السابقة'&&k!=='دليل التطبيق'&&k!=='نتيجة البحث')step(labelIn(eng,k));
   if(facts['نتيجة البحث'])step(shown[0].title);
   setLists(shown);
   setTiles(facts['نتيجة البحث']?[{label:t('العدد','Count'),value:shown[0].total},...(shown[0].sum?[{label:t('المجموع (د.ك)','Total (KD)'),value:shown[0].sum}]:[])]:tilesOf(facts).filter(x=>!(x.value===1&&x.label.startsWith('قضايا تطابق'))).map(x=>({...x,label:labelIn(eng,x.label)})));setMatched(name&&(facts[`قضايا تطابق «${name}»`] as Facts|undefined)?.total?name:'');
   // Several laws have the number asked for: they are shown, and the reader names one.
   if(!online||manyLaws(law)&&!shown.length)return;
   setState(s=>s&&{...s,messages:[...s.messages,{role:'user',text:question}]});
   if(laws&&found.length)facts['نصوص القوانين']=lawFacts(laws,found);
   setReading([...stories.slice(0,3).map(s=>t(`قراءة سجل القضية ${s.code||''}: ${s.client||''}`,`Reading the record of case ${s.code||''}: ${s.client||''}`)),
    ...(!stories.length?shown.slice(0,3).map(l=>t(`قراءة ${labelIn(eng,l.title)}`,`Reading ${labelIn(eng,l.title)}`)):[]),...found.slice(0,6).map(h=>t('قراءة ','Reading ')+articleName(h.article)+' · '+h.law.short),t('كتابة الإجابة…','Writing the answer…')]);
   step(t('إرسال السؤال إلى جهاز المساعد','Sending the question'));
   const said=askedLanguage(question),reply=said||(eng?'en':'ar'),one=aboutOne(shown)||stories.length>0;
   const context={today,...(reply==='en'?{lang:'en'}:eng?{lang:'ar'}:{}),...(one&&asksStory(question)&&!lawsOfCase&&back!=='restate'?{story:'yes'}:{}),...(back!=='restate'&&(found.length&&!lawsOfCase||shown.length&&!one)?{brief:'yes'}:{}),...(hello||one||found.length||back==='restate'||facts['نتيجة البحث']?{fresh:'yes'}:{}),note:'total هو عدد كل القضايا المطابقة، وcases ما أُرسل منها فقط. إن كان total أكبر فاذكر العدد واقترح فتح الصفحة. added هو تاريخ إضافة القضية إلى مواثيق؛ إن طُلبت أحدث القضايا فهي المرسلة. withExperts=true تعني أن القضية كانت لدى الخبراء. اذكر القضايا بأكوادها وتواريخها مما في facts.'+' انقل كل رقم ومبلغ كما هو في facts بالحرف: 421.500 تبقى 421.500 (الفاصلة بعدها فلوس)، ولا تضف علامة % ليست فيها.'
     +(hello?' هذه تحية: رد بجملة واحدة لطيفة واسأل كيف تساعد، ولا تذكر أي قضية.':'')
     +(back==='restate'?' المطلوب إعادة «الإجابة السابقة» كما طلب السائل (اللغة أو الطول)، بالمعنى نفسه وبجمل متصلة، دون إضافة.':'')
     +(stories.length>1&&back!=='restate'?` الرقم يخص ${stories.length} قضايا مختلفة: تكلم عن كل واحدة في فقرة تبدأ باسم موكلها، ولا تخلط بينها.`:'')
     +(lawsOfCase?' السائل يسأل عن المواد التي تسند نتيجة القضية. «نصوص القوانين» مواد تخص موضوعها. لكل قضية: اذكر نتيجتها من سجلها (من events إن لم يكن ruling)، ثم المواد التي تسندها فعلاً برقمها واسم قانونها وسبب ذلك في جملة، وتجاهل ما لا يخصها. إن لم يصدر حكم فيها أو لم تجد مادة مناسبة فقل ذلك. اختم بأن أسباب الحكم نفسها ليست في السجل فتراجع في صورة الحكم.':'')
     +(found.length&&!lawsOfCase?' السؤال قانوني: أجب من «نصوص القوانين» في facts وحدها. النصوص كاملة معروضة أمام السائل أسفل إجابتك: لا تنسخها ولا تسرد المواد واحدة واحدة. أعط الجواب نفسه في ثلاث جمل على الأكثر مع رقم المادة واسم القانون، ولا تذكر مادة ليست فيها. تجاهل المواد التي لا تخص السؤال، واذكر التنبيه إن وُجد. إن لم يكن فيها جواب السؤال فقل ذلك صراحة.':'')
     +(shown.length&&!one&&back!=='restate'?' القضايا المطابقة معروضة في قائمة أمام السائل فعلاً: لا تعدّدها ولا تقل إنك لا تجدها. اكتب جملتين على الأكثر تلخصانها: عددها وأهم ما يلفت النظر فيها.':'')
     +(facts['نتيجة البحث']?' «نتيجة البحث» هي جواب السؤال من السجلات نفسها: total العدد كله، وsum المجموع، وgroups العدد لكل اسم، وfirstRows أول السجلات فقط. لا تحسب شيئاً بنفسك. إن كان total صفراً فقل إن البحث المذكور في searched لم يجد شيئاً.':'')
     +(question.split(/\s+/).length<=2?' السؤال كلمة أو كلمتان: افهم المقصود من facts وأجب بما يفيد فيه مباشرة، ولا تطلب توضيحاً.':'')
     +(reply==='en'?' اكتب الإجابة بالإنجليزية استثناءً. اكتب رقم المادة هكذا: Article 31.':''),
    page:location.hash||'',pages:myPages(),filters:FILTERS,facts:factsToSend(facts)};
   const {id}=await assistantRequest<{id:string}>('ask',{question,context});
   step(t('كتابة الإجابة','Writing the answer'));
   await answered(id).catch(e=>toast.error((e as Error).message));await load();
  }catch(e){toast.error((e as Error).message);await load()}finally{setBusy(false);setSteps(l=>l.map(x=>({...x,done:true})))}
 }
 async function clear(){if(!window.confirm('بدء محادثة جديدة؟ تُمحى المحادثة الحالية.'))return;last.current=null;carry.current=null;setLaws(null);keepLaw('',null);setLocal('');setBrowse(null);await assistantRequest('clear').catch(()=>{});setSteps([]);setTiles([]);setLists([]);await load()}
 // One download that carries this computer's link: nothing to copy or type (owner, 23 December 2026: «plug and play»).
 async function setupFile(){
  const old=state?.stations||[];
  if(old.length&&!window.confirm(`نزّل الملف على الجهاز الذي عليه البرنامج وشغّله هناك مرة واحدة. يحل محل الربط الحالي (${old.map(s=>`«${s.name}»`).join('، ')}). متابعة؟`))return;
  try{
   const [template,cfg]=await Promise.all([fetch(new URL('helper/mawatheeq-assistant-setup.cmd',document.baseURI)).then(r=>{if(!r.ok)throw new Error('تعذر تنزيل ملف الإعداد.');return r.text()}),
    fetch(new URL('app-config.json',document.baseURI)).then(r=>r.json() as Promise<{supabaseUrl:string;supabasePublishableKey:string}>)]);
   if(!template.includes('__CODE__'))throw new Error('ملف الإعداد غير صالح. حدّث الصفحة وأعد المحاولة.');
   const {key}=await assistantRequest<{key:string}>('create_station',{name:'جهاز المساعد'});
   saveBlob(new Blob([template.replace('__CODE__',btoa(JSON.stringify({url:cfg.supabaseUrl,apikey:cfg.supabasePublishableKey,key})))],{type:'application/octet-stream'}),'mawatheeq-assistant-setup.cmd');
   for(const s of old)await assistantRequest('revoke_station',{id:s.id});
   toast.success('نُزّل ملف الإعداد. شغّله مرة واحدة.');await load();
  }catch(e){toast.error((e as Error).message);await load()}
 }
 async function makeStation(){
  const name=window.prompt('اسم الجهاز الذي يعمل عليه المساعد:','جهازي');if(!name)return;
  try{const r=await assistantRequest<{key:string}>('create_station',{name});
   const cfg=await (await fetch(new URL('app-config.json',document.baseURI))).json() as {supabaseUrl:string;supabasePublishableKey:string};
   setMade({name,code:btoa(JSON.stringify({url:cfg.supabaseUrl,apikey:cfg.supabasePublishableKey,key:r.key}))});await load()}
  catch(e){toast.error((e as Error).message)}
 }
 async function revoke(s:Station){if(!window.confirm(`إيقاف «${s.name}»؟`))return;await assistantRequest('revoke_station',{id:s.id});await load()}
 const button=<button type="button" className={'icon-btn assistant-btn'+(open?' on':'')} aria-label="المساعد" title="المساعد" onClick={()=>{if(!open)void load();setOpen(!open)}}><Lightbulb size={18}/></button>;
 const messages=state?.messages||[];
 // The last question and its answer fill the page; the ones before it wait below, smaller.
 const lastUser=[...messages.keys()].filter(i=>messages[i].role==='user').pop();
 const kept=lastUser===undefined?'':messages[lastUser].text;
 // A question asked while the station is off is not in the conversation: it stands here with its articles alone.
 const question=local||kept,alone=!!local&&local!==kept;
 const law=useMemo(()=>caseLaws||(book&&question?keptLaw(book,question)||findLaw(book,question):null),[book,question,caseLaws]);
 const many=manyLaws(law)&&!lists.length;
 const answer=alone||many||lastUser===undefined?undefined:messages.slice(lastUser+1).find(m=>m.role==='assistant');
 const earlier=alone?messages:lastUser===undefined?[]:messages.slice(0,lastUser);
 const check=useMemo(()=>answer&&law?.hits.length?checkAnswer(answer.text,law.hits):null,[answer,law]);
 // The articles the answer relied on come first; the rest keep their order.
 const hits:Hit[]=law?check?.used.length?[...law.hits.filter(h=>check.used.includes(h.id)),...law.hits.filter(h=>!check.used.includes(h.id))]:law.hits:[];
 // An answer about the law stands above its articles: a long one is opened when wanted.
 const brief=answer&&hits.length&&whole!==answer.text?shortOf(answer.text):'';
 // A question in English is answered in English; the law's own text stays as issued.
 const eng=isEnglish(question),t=(ar:string,en:string)=>eng?en:ar;
 const opens:Open[]=busy||!question?[]:matched?[{page:'cases',filters:{search:matched}}]:law?.sure?[]:pagesFor(question);
 const pageOf=(o:Open)=>PAGES.find(p=>p.page===String(o.page).replace(/^page:/,''))?.label||'الصفحة';
 const presets=PRESETS.map(p=><button key={p} type="button" disabled={busy} onClick={()=>p.includes('…')?setText(p.replace('…','')):void ask(p)}>{p}</button>);
 // The page opens under this full-screen one, so it steps aside (owner, 24 December 2026: «doesn't work»).
 const openBtn=(o:Open)=><button type="button" className="asst-open" onClick={()=>{if(openTarget(o))setOpen(false);else toast.error('لا يمكن فتح هذه الصفحة.')}}><ArrowUpLeft size={14}/> {o.filters?.search?t(`عرض القضايا المطابقة لـ«${o.filters.search}»`,`Show the cases matching “${o.filters.search}”`):<>{t('فتح','Open')} {pageOf(o)}</>}</button>;
 return <>{slot&&createPortal(button,slot)}
  {open&&<div className={"asst"+(question?" asked":"")+(busy?" busy":"")} dir="rtl" role="dialog" aria-label="المساعد">
   <aside className="asst-side">
    <header><b>المساعد</b><i className={'asst-dot'+(state?.online?' on':'')} title={state?state.online?'متاح':'غير متاح الآن':'…'}/><span>{state?state.online?'متاح':'غير متاح الآن':'…'}</span>
     <button type="button" className={'asst-icon'+(browse?' on':'')} aria-label="مكتبة القوانين" title="مكتبة القوانين" onClick={()=>setBrowse(browse?null:{})}><Scale size={15}/></button>
     <button type="button" className="asst-icon" aria-label="محادثة جديدة" title="محادثة جديدة" onClick={()=>void clear()}><Trash2 size={15}/></button>
     <button type="button" className="asst-icon" aria-label="إغلاق" onClick={()=>setOpen(false)}><X size={16}/></button></header>
    {question&&<p className="asst-ask" dir="auto">{question}</p>}
    {steps.length>0&&<div className="asst-steps" role="status" dir={eng?'ltr':'rtl'}>
     <p className="asst-steps-head"><i className={busy?'now':''}/>{busy?(steps.at(-1)?.label||'')+'…':eng?`${steps.length} steps`:`${steps.length} خطوات`}</p>
     <ol>{steps.map((st,i)=><li key={i} className={st.done?'done':'now'}>{st.label}{st.done?'':'…'}</li>)}</ol></div>}
    {question&&<details className="asst-presets"><summary>طلبات جاهزة</summary>{presets}</details>}
    <form className="asst-input" dir={textDir(text)} onSubmit={e=>{e.preventDefault();void ask(text)}}>
     <textarea value={text} dir={textDir(text)} rows={2} aria-label="سؤالك" placeholder="اكتب كلمة أو رقم مادة أو سؤالاً، بالعربية أو الإنجليزية…" onChange={e=>setText(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void ask(text)}}}/>
     <button disabled={busy||!text.trim()} aria-label="إرسال"><Send size={15}/></button></form>
    {state?.canManage&&<details className="asst-stations"><summary>جهاز المساعد</summary>
     {state.stations.map(s=><p key={s.id}><i className={'asst-dot'+(s.online?' on':'')}/> {s.name}{s.version?` · ${s.version}`:''} <button type="button" onClick={()=>void revoke(s)}>إيقاف</button></p>)}
     {state.stations.filter(s=>!s.online&&s.waiting&&WAITING[s.waiting]).map(s=><p key={'w'+s.id} role="status">{WAITING[s.waiting!]}</p>)}
     {state.stations.some(s=>!s.online&&!s.version)&&<p role="status">لم يتصل الجهاز بعد. شغّل ملف الإعداد عليه، واترك نافذته مفتوحة حتى تكتب Done.</p>}
     <NightSwitch/>
     <button type="button" onClick={()=>void setupFile()}><Download size={14}/> تنزيل الإعداد (مرة واحدة)</button>
     <p>شغّله على جهاز Windows الذي عليه برنامجك. بعدها يكفي أن تفتح برنامجك، فيتصل المساعد وحده.</p>
     <details><summary>إعداد يدوي</summary>
     {made?<div><p>رمز الربط لـ«{made.name}» (يظهر مرة واحدة). شغّل برنامج المساعد على ذلك الجهاز والصقه عند السؤال:</p>
       <button type="button" onClick={()=>void copyText(made.code).then(()=>toast.success('نُسخ رمز الربط'))}><Copy size={14}/> نسخ رمز الربط</button></div>
      :<button type="button" onClick={()=>void makeStation()}><KeyRound size={14}/> ربط جهاز</button>}
     <p><a href={new URL('helper/mawatheeq-assistant.mjs',document.baseURI).href} download>تنزيل برنامج المساعد</a> · <a href={new URL('helper/start-mawatheeq-assistant.bat',document.baseURI).href} download>ملف التشغيل</a></p>
     </details>
    </details>}
   </aside>
   <main className="asst-canvas" ref={list} dir={eng&&!browse?'ltr':'rtl'}>
    {browse?book?<LawLibrary book={book} at={browse} go={setBrowse} close={()=>setBrowse(null)}/>:<p className="asst-note">{bookError||'جارٍ تحميل مكتبة القوانين…'}</p>
     :!question?<div className="asst-empty"><p className="asst-eyebrow">المساعد</p><h2>اسأل عن قضاياك وملفاتك، <em>أو عن نص في القانون.</em></h2>
      <p className="asst-note">ملخص قضية، جلسات يوم، مهل الطعن، ما ينقص ملفات التحصيل، أو فتح صفحة بتصفية معينة. والسؤال القانوني يُجاب بنص المادة ورقمها من مكتبة القوانين، حتى والمساعد غير متاح، وتكفي كلمة واحدة أو رقم المادة، بالعربية أو الإنجليزية. لا يغيّر شيئاً، ولا يرى إلا ما يحق لك رؤيته.</p>
      <div className="asst-starters">{presets}</div>
      <button type="button" className="asst-open" onClick={()=>setBrowse({})}><Scale size={14}/> تصفح مكتبة القوانين</button></div>
     :<>
      <p className="asst-eyebrow">{busy?t('يعمل على سؤالك','Working on it'):hits.length&&!answer?t('نص القانون','The law'):t('الإجابة','Answer')}</p>
      <h2 className="asst-title" dir="auto">{headline(question)}</h2>
      {tiles.length>0&&<div className="asst-tiles">{tiles.map(t=><div key={t.label} className="asst-tile"><small dir="auto">{t.label}</small><b>{t.value}</b></div>)}</div>}
      {lists.map(l=><section key={l.title} className="asst-list"><h3>{labelIn(eng,l.title)} <b>{!l.groups&&l.total>l.rows.length?t(`${l.rows.length} من ${l.total}`,`${l.rows.length} of ${l.total}`):l.total}</b></h3>
       {!l.total&&<p className="asst-note">{t('لا نتائج لهذا البحث.','Nothing matches this search.')}</p>}
       {l.groups&&<ul className="asst-groups">{l.groups.map(g=><li key={g.name}><span dir="auto">{g.name==='—'?t('غير محدد','Not set'):g.name}</span><i><i style={{width:Math.max(1,g.count/Math.max(...l.groups!.map(x=>x.count))*100)+'%'}}/></i><b>{g.count.toLocaleString('en-US')}</b>{g.sum&&<small dir="ltr">{g.sum}</small>}</li>)}</ul>}
       {l.groups&&(l.groupCount||0)>l.groups.length&&<p className="asst-note">{t(`أول ${l.groups.length} من ${l.groupCount}`,`First ${l.groups.length} of ${l.groupCount}`)}</p>}
       <ul>{l.rows.map((r,i)=><li key={r.id||i}><button type="button" disabled={!r.id} onClick={()=>{setOpen(false);openWorkspace('legal');requestOpen({type:'case',id:r.id})}}><b dir="ltr">{r.code||'—'}</b><span dir="auto">{r.client||'—'}</span><span dir="auto">{r.opponent||'—'}</span><small dir="auto">{r.place}</small><small dir="ltr">{r.when}</small></button></li>)}</ul></section>)}
      {(busy&&(!!state?.online||!law))||answer&&!(lists.some(l=>l.total>0)&&!aboutOne(lists)&&saysNothing(answer.text))?<article className={'asst-answer'+(busy?' waiting':'')}>{busy||!answer?<><i/><i/><i/>{busy&&<WaitingLines key={reading.join()} lines={reading.length?reading:[(steps[steps.length-1]?.label||'')+'…']}/>}</>:<><TypedText key={answer.at||answer.text} text={brief||answer.text} animate={fresh&&!whole} onDone={typedOut}/>{brief&&<button type="button" className="asst-open" onClick={()=>setWhole(answer.text)}>{t('عرض الإجابة كاملة','Show the whole answer')}</button>}
        {!!check?.foreign.length&&<p className="asst-warn" dir="auto">{t(`ذكرت الإجابة المادة ${check.foreign.join('، ')} وليست في النصوص المرفقة أدناه. راجعها قبل الاعتماد عليها.`,`The answer names article ${check.foreign.join(', ')}, which is not among the texts below. Check it before relying on it.`)}</p>}
        {check?.misquoted&&<p className="asst-warn" dir="auto">{t('في الإجابة عبارة بين علامتي تنصيص ليست مطابقة لنص المواد أدناه. اعتمد على النص نفسه.','The answer quotes words that are not in the articles below. Rely on the text itself.')}</p>}
        {answer.open&&!(aboutOne(lists)&&lists[0].total===1)&&openBtn(answer.open)}</>}</article>
       :many&&!busy?<article className="asst-answer"><p dir="auto">{t('هذا الرقم موجود في أكثر من قانون. المواد أدناه، وللحصول على واحدة اكتب اسم القانون مع الرقم، مثل «المادة 31 من الدستور».','More than one law has this number. They are below. For just one, add the law’s name, like “article 31 of the constitution”.')}</p></article>
       :!busy&&!hits.length&&!lists.length&&<article className="asst-answer"><p dir="auto">{law?.missing?t(`${law.missing} ليس في مكتبة القوانين، فلا أستطيع نقل نصه.`,`${ABSENT_EN[law.missing]||'That law'} is not in the library, so its text cannot be shown.`)
         :law?.noArticle?t('لا توجد مادة بهذا الرقم في القانون المذكور.','That law has no article with this number.'):bookError||(tiles.length?t('هذه الأعداد من السجلات التي يحق لك رؤيتها.','These figures come from the records you may see.')
         :opens.length?t('افتح الصفحة التي تخص سؤالك.','Open the page this is about.'):t('لم أجد في مكتبة القوانين مادة تخص سؤالك.','No article in the library matches this.'))}{!state?.online&&(tiles.length?t(' المساعد غير متاح الآن لكتابة الإجابة.',' The assistant is not available now to write an answer.'):t(' المساعد غير متاح الآن للإجابة عن القضايا والملفات.',' The assistant is not available now for questions about cases and files.'))}</p>
        {opens.map((o,i)=><Fragment key={i}>{openBtn(o)} </Fragment>)}<button type="button" className="asst-open" onClick={()=>setBrowse({})}><Scale size={14}/> {t('تصفح مكتبة القوانين','Browse the law library')}</button></article>}
      {hits.length>0&&!busy&&(opens.length>0||!!law?.law)&&<div className="asst-opens">{opens.map((o,i)=><Fragment key={i}>{openBtn(o)}</Fragment>)}
       {!!law?.law&&<button type="button" className="asst-open" onClick={()=>setBrowse({law:law.law})}><Scale size={14}/> {eng?`Open the whole ${LAW_NAME_EN[law.law]}`:`افتح ${book?.laws.find(l=>l.id===law.law)?.short||'القانون'} كاملاً`}</button>}</div>}
      {book&&law&&hits.length>0&&<LawCards key={question} book={book} hits={hits} more={law.more} typed={law.typed} terms={law.terms} en={eng} words={law.words} missing={law.missing} used={check?.used||[]} open={(id,k)=>setBrowse({law:id,k})}/>}
      {earlier.length>0&&<details className="asst-earlier"><summary>{t('ما سبق في المحادثة','Earlier')} ({Math.ceil(earlier.length/2)})</summary>
       {earlier.map((m,i)=><div key={i} className={'asst-old '+m.role}><p>{m.text}</p>{m.open&&openBtn(m.open)}</div>)}</details>}
     </>}
   </main>
  </div>}
 </>;
}
