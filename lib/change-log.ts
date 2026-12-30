/**
 * What a save changed, for «سجل التغييرات»: only the field, the degree or the sitting that differs, never the whole list it
 * stands in (owner, 27 December 2026: a save that added two empty fields printed the case's whole history on both sides).
 */
import {formatDate} from './domain.ts';
type Bag=Record<string,unknown>;
export type ChangeRow={key:string;label:string;before:string;after:string};
export const fieldLabels:Record<string,string>={legacyStatus:'حالة الملف',caseKind:'نوع القضية',id:'معرّف السجل',code:'كود المكتب',autoNumber:'الرقم الآلي',client:'الموكل الأصلي',clientGroup:'تجميع الموكل الأصلي',clientEntityId:'ملف الموكل',clientContactId:'الشخص المتابع',casePerson:'الشخص المعني',casePersonRole:'صلته بالموكل',opponent:'الخصم',role:'صفة الموكل',type:'نوع الحكم',date:'تاريخ الحكم',outcome:'نتيجة الحكم',lawyer:'المحامي',ruling:'منطوق الحكم',caseNumber:'رقم القضية',court:'المحكمة',subject:'موضوع الدعوى',notes:'ملاحظات',insurance:'تأمين',telecom:'اتصالات',executionFile:'ملف تنفيذ',appealConfirmation:'تأكيد إجراء الخصم',appealRecorded:'الطعن المسجل',executionNote:'ملاحظات التنفيذ',noActionConfirmation:'تأكيد عدم اتخاذ إجراء',absent:'غيابي',copyDate:'استلام الصيغة',notificationDate:'إعلان الصيغة',announcementDate:'بداية الإعلان',executionOpenDate:'فتح التنفيذ',executionProcedureDate:'إجراء التنفيذ',originalDate:'صورة الأصل',executionStage:'مرحلة التنفيذ',executionLegacy:'التنفيذ السابق',procedures:'الإجراءات',source:'مرجع المصدر',review:'المراجعة السابقة',matchReview:'ملاحظات المطابقة',lawyerSource:'مرجع المحامي',legacyNotes:'ملاحظات سابقة',importReview:'مراجعة الاستيراد',archived:'مؤرشف',title:'العنوان',kind:'نوع الموعد',dueDate:'التاريخ',dueTime:'الوقت',assigneeId:'الموظف المسؤول',lawyerId:'المحامي الحاضر',executionMovedDate:'تاريخ النقل إلى التنفيذ',counselId:'المستشار الحاضر',clerkId:'الإداري المتابع',priority:'الأولوية',status:'الحالة',location:'المكان',completionNote:'نتيجة العمل',caseId:'القضية المرتبطة',code2:'ترقيم 2',code2Letter:'حرف ترقيم 2',stage:'الدرجة',level:'الدرجة',stages:'الدرجات السابقة',clientCivilId:'الرقم المدني للموكل',opponentCivilId:'الرقم المدني للخصم',contractNumber:'رقم العقد',contractDate:'تاريخ العقد',contractFee:'أتعاب العقد',otherAutoNumbers:'أرقام آلية أخرى',originalExecutionCopy:'استلام الصيغة (السجل الأصلي)',originalExecutionNotification:'إعلان الصيغة (السجل الأصلي)',importSources:'مصادر الاستيراد',closedAt:'تاريخ الإغلاق',closedBy:'أغلقها',movedOn:'تاريخ النقل إلى الدرجة التالية',appealedBy:'الطاعن',note:'ملاحظة',text:'التفاصيل',decision:'القرار',followup:'الموعد التالي',nextTime:'وقت الموعد التالي',venue:'مكان الجلسة',recordedBy:'سجّلها',expert:'الخبير',expert2:'الخبير الثاني',expert3:'الخبير الثالث',expertFloor:'دور الخبير',expertOffice:'مكتب الخبير',committee:'لجنة خبراء',file:'الملف',sheet:'الورقة',row:'الصف'};
/** Inside a sitting or a procedure the same names mean something else. */
const procedureLabels:Record<string,string>={date:'التاريخ',kind:'النوع',status:'الحالة',lawyer:'المحامي'};
// Not the user's own changes: counters, and the client's name as read from its file.
const ignored=new Set(['revision','updatedAt','updated_at','clientEntityName','clientContactName','clientSector','clientNeedsReview']);
const technical=new Set(['id','batch','sha256','recordId']);
/** An id is shown by the name saved beside it. */
const names:Record<string,string>={clientEntityId:'clientEntityName',clientContactId:'clientContactName'};
const isBag=(v:unknown):v is Bag=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Empty in any way it was ever saved: a missing field, an empty one and an unticked box say the same. */
const blank=(v:unknown):boolean=>v===undefined||v===null||v===false||(typeof v==='string'&&!v.trim())||(Array.isArray(v)?v.every(blank):isBag(v)&&Object.entries(v).every(([k,x])=>k==='id'||blank(x)));
function same(a:unknown,b:unknown):boolean {
 if(blank(a)||blank(b))return blank(a)&&blank(b);
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((x,i)=>same(x,b[i]));
 if(isBag(a)&&isBag(b))return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>same(a[k],b[k]));
 return a===b;
}
const labelOf=(k:string,procedure:boolean)=>(procedure&&procedureLabels[k])||fieldLabels[k]||k;
function show(v:unknown,procedure=false):string {
 if(typeof v==='boolean')return v?'نعم':'لا';
 if(blank(v))return '—';
 if(Array.isArray(v))return v.map(x=>show(x,procedure)).join('\n');
 if(isBag(v))return Object.entries(v).filter(([k,x])=>!technical.has(k)&&!blank(x)).map(([k,x])=>labelOf(k,procedure)+': '+(k==='procedures'?'\n':'')+show(x,procedure||k==='procedures')).join(' · ')||'—';
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?formatDate(v):String(v);
}
/** Items matched by their ids; null when the list is of plain values or its ids cannot tell the items apart. */
function byId(v:unknown):Map<string,Bag>|null {
 if(blank(v)&&!(Array.isArray(v)&&v.length))return new Map();
 if(!Array.isArray(v)||!v.every(x=>isBag(x)&&typeof x.id==='string'&&x.id))return null;
 const m=new Map((v as Bag[]).map(x=>[x.id as string,x]));return m.size===v.length?m:null;
}
const nameItem=(list:string,x:Bag)=>list==='stages'?String(x.level||'درجة سابقة'):list==='procedures'?[x.kind||'إجراء',x.date&&formatDate(String(x.date))].filter(Boolean).join(' '):String(x.title||x.name||fieldLabels[list]||list);
function compare(b:Bag,a:Bag,path:string,where:string,procedure:boolean):ChangeRow[] {
 const rows:ChangeRow[]=[];
 for(const k of new Set([...Object.keys(b),...Object.keys(a)])){
  if(ignored.has(k)||(path&&k==='id')||same(b[k],a[k]))continue;
  const key=path+k,label=where+labelOf(k,procedure),was=byId(b[k]),now=byId(a[k]);
  if(was&&now&&was.size+now.size){
   const inside=procedure||k==='procedures',found:ChangeRow[]=[];
   for(const id of new Set([...was.keys(),...now.keys()])){
    const x=was.get(id),y=now.get(id),at=key+'.'+id,name=where+nameItem(k,(y||x)!);
    if(x&&y)found.push(...compare(x,y,at+'.',name+' · ',inside));
    else found.push({key:at,label:name+(y?' (إضافة)':' (حذف)'),before:x?show(x,inside):'—',after:y?show(y,inside):'—'});
   }
   // The same items in another order is still a change, and is said as one.
   rows.push(...(found.length?found:[{key,label,before:'—',after:'تغيّر الترتيب'}]));
  }else if(isBag(b[k])&&isBag(a[k]))rows.push(...compare(b[k] as Bag,a[k] as Bag,key+'.',label+' · ',procedure));
  else{const by=names[k],text=(bag:Bag)=>by&&!blank(bag[k])&&!blank(bag[by])?String(bag[by]):show(bag[k],procedure);rows.push({key,label,before:text(b),after:text(a)})}
 }
 return rows;
}
export const changeRows=(before:Bag|null,after:Bag):ChangeRow[]=>compare(before||{},after,'','',false);
