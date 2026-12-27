/** Where an administrative work stands (owner, 8 December 2026: «add مؤجل - منجز - غير منجز»). */
export const ADMIN_STATUSES=['غير منجز','مؤجل','منجز'] as const;
export type Procedure={id:string;date:string;text:string;lawyer?:string;source?:string;followup?:string;kind?:string;status?:string;
 /** Session records: where it was held, the court's decision, and the time of the next session (followup holds its date). */
 venue?:string;court?:string;decision?:string;nextTime?:string;recordedBy?:string;expert?:string;expertFloor?:string;expertOffice?:string;committee?:boolean;expert2?:string;expert3?:string;
 /** Came with the case from the degree it left (that stage's id), so moving back can return it. */ fromStage?:string};
export type CaseRecord={id:string;code:string;autoNumber:string;client:string;clientGroup:string;opponent:string;role:string;type:string;ruling:string;outcome:string;appealRecorded:string;appealConfirmation:string;date:string;notes:string;executionNote:string;copyDate:string;notificationDate:string;announcementDate:string;originalDate:string;executionStage:string;executionLegacy:string;noActionConfirmation:string;caseNumber:string;court:string;subject:string;lawyer:string;source:string;review:string;legacyNotes:string;insurance:boolean;procedures:Procedure[];revision?:number;archived?:boolean;executionFile?:boolean;telecom?:boolean;lawyer2?:string;lawyerRole?:string;code2?:string;code2Letter?:string;clientEntityId?:string;clientContactId?:string;clientEntityName?:string;clientSector?:string;clientContactName?:string;casePerson?:string;casePersonRole?:string;executionOpenDate?:string;executionProcedureDate?:string;importReview?:string;[key:string]:unknown};
export const EXECUTION_NOTES=['تم عمل اجراءات التنفيذ','لم يتم عمل اجراءات التنفيذ','غير متداول','تم فتح ملف التنفيذ','لم يتم فتح ملف التنفيذ','مراجعة المستشار'];
export const TYPES=['حكم أول درجة','حكم استئناف','حكم تمييز','إشكال','يحتاج مراجعة'];
export type Rules={first:number;appeal:number;objection:number;execution:number;warning:number};
export const DEFAULT_RULES:Rules={first:30,appeal:60,objection:15,execution:30,warning:5};
// Today in Kuwait. Building a date formatter is slow, and this is asked for every case on every redraw, so one
// formatter is kept and the answer is reused for a second.
const kuwaitDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'});
let dayCache={at:0,value:''};
export const todayISO=()=>{const now=Date.now();if(now-dayCache.at>1000||!dayCache.value)dayCache={at:now,value:kuwaitDay.format(new Date(now))};return dayCache.value};
// Sorters built once: «a.localeCompare(b,'ar')» builds a new sorter on every comparison, which is slow over thousands of cases.
const arCollator=new Intl.Collator('ar'),arNumericCollator=new Intl.Collator('ar',{numeric:true}),enNumericCollator=new Intl.Collator('en',{numeric:true});
export const arCompare=(a:string,b:string)=>arCollator.compare(a,b);
export const arNumericCompare=(a:string,b:string)=>arNumericCollator.compare(a,b);
export const enNumericCompare=(a:string,b:string)=>enNumericCollator.compare(a,b);
export const formatDate=(s:string)=>/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10).split('-').reverse().join('/'):(s||'—');
export const normalize=(s:unknown)=>String(s??'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[\u064B-\u065Fـ]/g,'').replace(/\s+/g,' ').trim();
// A date's day number (days since 1970), worked out once per distinct date: the same few thousand dates are checked
// again and again across 7,000 cases, and building Date objects each time cost a slow computer over a second.
const dayNumCache=new Map<string,number|null>();
function dayNumber(s:string):number|null{
 let n=dayNumCache.get(s);if(n!==undefined)return n;
 n=/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s?Math.round(Date.parse(s+'T12:00:00Z')/86400000-0.5):null;
 if(dayNumCache.size>50000)dayNumCache.clear();dayNumCache.set(s,n);return n;
}
export function validDate(s:string){return typeof s==='string'&&dayNumber(s)!==null}
const isoCache=new Map<number,string>();
const isoOf=(day:number)=>{let v=isoCache.get(day);if(v===undefined){v=new Date(day*86400000+43200000).toISOString().slice(0,10);if(isoCache.size>50000)isoCache.clear();isoCache.set(day,v)}return v};
export function addDays(s:string,n:number){const d=dayNumber(s);return d===null?'':isoOf(d+n)}
export function daysBetween(from:string,to:string){const a=dayNumber(from),b=dayNumber(to);return a===null||b===null?null:b-a}
export function elapsedDaysLabel(days:number|null){return days===null?'غير محدد':days<0?`الحكم بعد ${Math.abs(days)} يوم`:`${days} يوم`}
export function remainingDaysLabel(days:number|null,final=false){return final?'نهائي':days===null?'غير محدد':days<0?`انتهت منذ ${Math.abs(days)} يوم`:days===0?'اليوم':`${days} يوم`}
/** A case's state, remembered per case: the same case, rules and day give the same answer without working it out again. */
const stateCache=new WeakMap<CaseRecord,{r:Rules;today:string;value:ReturnType<typeof computeCaseState>}>();
export function caseState(c:CaseRecord,r:Rules=DEFAULT_RULES,today=todayISO()){
 const hit=stateCache.get(c);
 if(hit&&hit.r===r&&hit.today===today)return hit.value;
 const value=computeCaseState(c,r,today);stateCache.set(c,{r,today,value});return value;
}
/**
 * A judgment that stands in the case's log and was never entered on the case itself (owner, 27 December 2026: «make sure
 * the app never make the same mistake again»): 92 of them, brought in with the judgment rolls, had their appeal time
 * running with nobody told. The newest one of the last months, unless the case already holds it: one logged within weeks
 * of the case's own judgment, at the same degree, is that same judgment. The database's `logged_judgment` says the same.
 */
export type LoggedJudgment={date:string;type:string;text:string;id:string};
export const LOGGED_DAYS=150,SAME_JUDGMENT_DAYS=45;
const DEGREES=['حكم أول درجة','حكم استئناف','حكم تمييز'];
const LOGGED_AS:[RegExp,string][]=[[/^[ \n]*حكم ابتدائ[يى]/,'حكم أول درجة'],[/^[ \n]*حكم استئناف/,'حكم استئناف'],[/^[ \n]*حكم تمييز/,'حكم تمييز'],[/^[ \n]*حكم معارض/,'إشكال']];
const LOGGED_LABEL=/^[ \n]*(حكم (ابتدائ[يى]|استئناف|تمييز|معارضة|معارضه)[ \n]*:?[ \n]*)?/;
/** Work done on a judgment (its copy, its execution form), which the judgment sheets list beside the judgments. */
const JUDGMENT_ERRAND=/^(تصوير|استلام|سحب|استخراج)/;
/** The degree a log line's judgment was given at («حكم استئناف: …»), empty for any other line. */
export const judgmentTypeOf=(p:{kind?:string;decision?:string;text?:string})=>String(p.kind||'').startsWith('حكم')||p.decision==='صدور الحكم'?LOGGED_AS.find(([r])=>r.test(String(p.text||'')))?.[1]||'':'';
const typeOf=(c:{type?:string})=>c.type==='حكم ابتدائي'?'حكم أول درجة':c.type||'';
export function loggedJudgment(c:CaseRecord,today=todayISO()):LoggedJudgment|null{
 const own=validDate(c.date)?c.date:'',mine=typeOf(c),since=addDays(today,-LOGGED_DAYS);let found:LoggedJudgment|null=null,rank=-1;
 for(const p of Array.isArray(c.procedures)?c.procedures:[]){
  const date=p?.date,label=String(p?.text||'');
  if(!date||date<=own||date>today||date<since||!validDate(date)||!(String(p.kind||'').startsWith('حكم')||p.decision==='صدور الحكم'))continue;
  const text=label.replace(LOGGED_LABEL,'').trim();if(JUDGMENT_ERRAND.test(text))continue;
  const type=judgmentTypeOf(p)||mine,at=DEGREES.indexOf(type),had=DEGREES.indexOf(mine);
  if(own&&(at>=0&&at<had||type===mine&&daysBetween(own,date)!<=SAME_JUDGMENT_DAYS))continue;
  if(!found||date>found.date||date===found.date&&at>rank){found={date,type,text,id:p.id};rank=at}
 }
 return found;
}
/** «تم الاستئناف» speaks of the first judgment: on an appeal court's own judgment it says nothing about its appeal. */
const FIRST_APPEAL=/است(ئن|نئ|ين|ن)اف/;
function computeCaseState(c:CaseRecord,r:Rules,today:string){
 const own=validDate(c.date)?c.date:'',logged=loggedJudgment(c,today),date=logged?logged.date:c.date;
 // What was marked before a newer judgment (appealed, finished) was said of the older one.
 const stale=!!logged&&!!own;
 const type=logged?logged.type:typeOf(c);
 const days=type==='حكم أول درجة'?r.first:type==='حكم استئناف'?r.appeal:type==='حكم تمييز'?0:type==='إشكال'?r.objection:null;
 const outcome=c.outcome?.startsWith('غير صالح')?'غير صالحنا':c.outcome?.startsWith('لصالحنا')?'لصالحنا':'غير محدد';
 // The old records' notes speak of the appeal against the first judgment: once the case has moved on, not of the new one's.
 const moved=Array.isArray(c.stages)&&c.stages.length>0,higher=type==='حكم استئناف'||type==='حكم تمييز',recorded=c.appealRecorded||'';
 const appeal=stale?'غير مؤكد':c.appealConfirmation||(recorded.startsWith('تم')&&!(higher&&FIRST_APPEAL.test(recorded))||!moved&&!higher&&(c.legacyNotes?.includes('تم الاستئناف')||c.executionLegacy?.includes('يوجد استئناف'))?'تم':recorded==='لا يوجد'?'لا يوجد':'غير مؤكد');
 const criminal=['متهم','متهمه','جاني','جانيه'].includes(normalize(c.role))&&outcome==='غير صالحنا';
 const due=date&&days?addDays(date,days):'';
 const executionDue=date?addDays(date,r.execution):'';
 const remaining=daysBetween(today,due),elapsed=daysBetween(date,today),executionRemaining=daysBetween(today,executionDue);
 const eligible=!criminal&&outcome==='لصالحنا'&&appeal==='لا يوجد';
 const expired=due?today>due:days===0&&executionDue?today>executionDue:false;
 // Moved to a higher court and waiting for its judgment: the case is still in progress, not missing data.
 const awaiting=!date&&moved;
 const status=criminal?'جنح':awaiting?'متداول':!stale&&(c.executionNote==='غير متداول'||recorded==='منتهي')?'منتهي':appeal==='تم'?'متداول':outcome==='لصالحنا'&&['تم عمل اجراءات التنفيذ','تم فتح ملف التنفيذ'].includes(c.executionNote)?'تنفيذ قائم':logged||!c.date||days===null||outcome==='غير محدد'?'بيانات ناقصة':expired&&appeal==='لا يوجد'?outcome==='لصالحنا'?'جاهز للتنفيذ':c.noActionConfirmation==='نعم'?'منتهي':c.noActionConfirmation==='لا'?'متداول':'بانتظار تأكيد الإجراءات':appeal==='غير مؤكد'?'بانتظار تأكيد الطعن':'متداول';
 const alert=status==='منتهي'?'ملف منتهي':appeal==='تم'||awaiting?'تم اتخاذ الإجراء':days===0?'نهائي':remaining===null?'بيانات ناقصة':remaining<0?'انتهت المهلة':remaining<=r.warning?'خلال خمسة أيام':'ضمن المهلة';
 return {outcome,appeal,criminal,due,days,remaining,elapsed,executionDue,executionRemaining,eligible,status,alert,awaiting,logged:logged?.date||''};
}
/** The marks that belong to one judgment: whether it was appealed, and what was confirmed after it. */
const JUDGMENT_MARKS=['appealRecorded','appealConfirmation','noActionConfirmation'] as const;
/**
 * `c` after its judgment's date or type was changed. A different judgment does not take the marks of the one before it
 * (they would hide its deadline); putting the saved judgment back gives its marks back. Marks entered since are kept.
 */
const otherJudgment=(saved:CaseRecord,c:CaseRecord)=>validDate(saved.date)&&(typeOf(c)!==typeOf(saved)||validDate(c.date)&&Math.abs(daysBetween(saved.date,c.date)!)>SAME_JUDGMENT_DAYS);
export function marksForJudgment(saved:CaseRecord,c:CaseRecord):CaseRecord{
 const other=otherJudgment(saved,c),out={...c};
 for(const k of JUDGMENT_MARKS)if(saved[k]){if(other&&out[k]===saved[k])out[k]='';else if(!other&&!out[k])out[k]=saved[k]}
 return out;
}
/** Whether the marks of the saved judgment were set aside for a new one. */
export const marksSetAside=(saved:CaseRecord,c:CaseRecord)=>otherJudgment(saved,c)&&JUDGMENT_MARKS.some(k=>saved[k]&&!c[k]);
export function emptyCase():CaseRecord{return {id:crypto.randomUUID(),code:'',autoNumber:'',client:'',clientGroup:'',opponent:'',role:'',type:'حكم أول درجة',ruling:'',outcome:'غير محدد',appealRecorded:'',appealConfirmation:'',date:'',notes:'',executionNote:'',copyDate:'',notificationDate:'',announcementDate:'',originalDate:'',executionStage:'',executionLegacy:'',noActionConfirmation:'',caseNumber:'',court:'',subject:'',lawyer:'',source:'إدخال يدوي',review:'',legacyNotes:'',insurance:false,procedures:[]}}

export type CaseCategory = '' | 'execution' | 'insurance' | 'telecom';
export function inCaseCategory(c:CaseRecord,category:string,rules:Rules=DEFAULT_RULES){
 if(category==='execution')return Boolean(c.executionFile)||caseState(c,rules).eligible;
 if(category==='insurance')return Boolean(c.insurance)||c.clientSector==='insurance';
 if(category==='telecom')return Boolean(c.telecom)||c.clientSector==='telecom';
 return true;
}
export function newCategoryCase(category:CaseCategory,clientEntityId=''):CaseRecord{
 return {...emptyCase(),executionFile:category==='execution',insurance:category==='insurance',telecom:category==='telecom',clientEntityId,clientContactId:'',casePerson:'',casePersonRole:''};
}
/**
 * A case's code as shown: insurance cases keep their own register numbers, so they are shown with «ت-» and never look
 * like a base case with the same number. The stored code is unchanged.
 */
export const INSURANCE_CODE_PREFIX='ت-';
export function caseCode(c:{code?:unknown;insurance?:unknown}){const k=String(c.code??'').trim();return k&&c.insurance?INSURANCE_CODE_PREFIX+k:k}

/** «ترقيم 2»: its letter (e.g. «و») kept apart from the number, so copying takes the number only (owner, 9 December 2026).
 *  Older values written together («و658») still split. */
export function code2Parts(c:{code2?:unknown;code2Letter?:unknown}):{letter:string;num:string}{
 const raw=String(c.code2??'').trim(),m=raw.match(/^([^\d]*?)\s*(\d.*)$/);
 const num=m?m[2].trim():raw,letter=String(c.code2Letter??'').trim()||(m?m[1].trim():'');
 return {letter,num};
}
/**
 * A case's Wafi code (owner, 13 December 2026: «the firm uses two codes at the same time … add wafi file reading and moving
 * and sorting»): «ترقيم 2» with its letter joined to the number, «و658», the way file names carry it. Wafi numbers
 * repeat Al Jasim codes (about 2,500 times), so the letter is never left out. Empty when the case has no «ترقيم 2».
 */
export const WAFI_LETTER='و';
export function wafiCode(c:{code2?:unknown;code2Letter?:unknown}){const {letter,num}=code2Parts(c);return num?(letter||WAFI_LETTER)+num:''}
/** The folder of «ملفات القضايا» a case's files go to: its Al Jasim code; its Wafi code only when it has no other. */
export function caseFolderCode(c:{code?:unknown;insurance?:unknown;code2?:unknown;code2Letter?:unknown}){return caseCode(c)||wafiCode(c)}
