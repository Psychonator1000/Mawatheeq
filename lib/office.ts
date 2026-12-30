import type { CaseRecord, caseState } from './domain';
import type { LocalUser } from './local-auth';
import { rolesOf, type Permissions } from './permissions.ts';

export type ReviewScope = 'judgment' | 'announcement';
export type ReviewStatus = 'unreviewed' | 'verified' | 'outdated' | 'needs_review';
export const REVIEW_LABELS: Record<ReviewStatus,string> = { unreviewed:'لم يُراجع', verified:'اعتمدت بالمراجعة', outdated:'تغيّر بعد الاعتماد', needs_review:'يحتاج مراجعة' };
export const SCOPE_LABELS = { judgment:'بيانات الحكم', announcement:'إعلان التنفيذ' };
/** Every review's name in a case's log. */
export const REVIEW_NAMES: Record<Review['scope'],string> = { ...SCOPE_LABELS, file:'مراجعة الملف' };
export const SOURCE_TYPES = {court_record:'سجل المحكمة / البوابة الرسمية',paper_original:'أصل ورقي تمت مراجعته',client_original:'مستند أصلي مقدم من الموكل'};
export const EVIDENCE_KINDS = { judgment:'مستند الحكم', announcement:'مستند الإعلان', both:'الحكم والإعلان', other:'مستند آخر' };
export type Evidence = { id:string; caseId:string; documentId:string; kind:keyof typeof EVIDENCE_KINDS; reference:string; pages:string; revision:number; filename:string; documentRevision:number; createdAt:string };
/** «file»: the advisor's «مراجعة واعتماد» on the whole file; the other two are the office admins' approvals. */
export type Review = { id:number; caseId:string; scope:ReviewScope|'file'; decision:'verified'|'needs_review'; caseRevision:number; current:boolean; reviewer:string; createdAt:string; details:{notes:string;sourceType?:string;sourceReference?:string;noticeDate?:string;method?:string;recipient?:string;result?:string;/** The admin who pressed it from inside the account. */switchedBy?:string}; evidence:(Pick<Evidence,'id'|'documentId'|'filename'|'kind'|'reference'|'pages'> & {documentRevision:number;linkRevision:number})[] };
export type Change = {id:number;revision:number;before:Record<string,unknown>|null;after:Record<string,unknown>;actor:string|null;createdAt:string};
export type CaseFile = {evidence:Evidence[];reviews:Review[];latestReviews:Review[];history:Change[]};
export type Member = LocalUser & { enabled:boolean; permissions?:Permissions; displayName?:string };
/**
 * Whether a hearing assigned to this account is shown as «المكلف بالحضور». A hearing always needs an account behind
 * it, so one whose case lawyer has no account goes to whoever recorded or imported it; that is often the owner, who
 * does not go to court. Shown: lawyers and counsel, and staff accounts that follow a lawyer's name on the cases.
 */
export function attendsCourt(m?: Member) {
  if (!m) return false;
  if (rolesOf(m.permissions || {}).some(r => r === 'lawyer' || r === 'counsel')) return true;
  return m.role !== 'owner' && !!m.permissions?.lawyerNames?.length;
}
type OnSitting = Pick<WorkItem,'assigneeId'|'lawyerId'|'counselId'|'clerkId'>;
/** Whether a task or a sitting is this person's: given to them, or their name was put on it on «توزيع الرول». */
export const isOn = (w: OnSitting, id: string) => !!id && (w.assigneeId === id || w.lawyerId === id || w.counselId === id || w.clerkId === id);
/** On it only to follow its decision, not to attend. */
export const onlyFollows = (w: OnSitting, id: string) => !!id && w.clerkId === id && w.assigneeId !== id && w.lawyerId !== id && w.counselId !== id;
/** «المكلف بالحضور» of a sitting: whoever the distribution named, else the person it was given to when that person goes to court. */
export function attendant(w: OnSitting | undefined, members: Member[]) {
  if (!w?.assigneeId) return '';
  const m = members.find(x => x.id === w.assigneeId), named = w.assigneeId === w.lawyerId || w.assigneeId === w.counselId;
  return named ? m?.displayName || m?.username || 'مكلف' : attendsCourt(m) ? m!.displayName || m!.username : '';
}
export type OfficeContext = { members:Member[]; canManage:boolean; user:LocalUser; permissions:Permissions; switchedBy?:string|null };
// The office's administrative work is «مؤجل / منجز / غير منجز», with the reason when it was not done (owner's boss,
// 7 December 2026: «الاعمال الادارية تصنف مؤجل / منجز - غير منجز مع اضافة سبب عدم الانجاز»).
export const WORK_STATUSES = {open:'لم تبدأ',in_progress:'قيد العمل',postponed:'مؤجل',done:'منجز',not_done:'غير منجز',cancelled:'ملغاة'};
/** Work that is over: done, not done (with its reason) or cancelled. */
export const workClosed = (status: string) => status === 'done' || status === 'not_done' || status === 'cancelled';
/** The note a status asks for: the result when done, the reason when not done or postponed. */
export const workNoteLabel = (status: string) => status === 'not_done' ? 'سبب عدم الإنجاز' : status === 'postponed' ? 'سبب التأجيل' : 'نتيجة المهمة / قرار الجلسة';
export const workNoteNeeded = (status: string) => status === 'done' || status === 'not_done';
export const WORK_BUCKETS = {overdue:'متأخرة',today:'اليوم',upcoming:'قادمة',closed:'مغلقة',undated:'بلا تاريخ'};
export type WorkItem = {id:string;revision:number;caseId:string;title:string;kind:'task'|'hearing';dueDate:string;dueTime:string;assigneeId:string;priority:'normal'|'urgent';status:keyof typeof WORK_STATUSES;location:string;notes:string;completionNote:string;createdBy?:string;updatedBy?:string;createdAt?:string;updatedAt?:string;completedAt?:string|null;
 /** «توزيع الرول»: the lawyer and the adviser who attend the sitting and the administrator who follows its decision. Kept by the server as they were approved there; assigneeId is whoever attends. */
 lawyerId?:string;counselId?:string;clerkId?:string;
 /** Which case it is, for someone named on a sitting of a case that is not theirs to open. */
 caseRef?:string;/** Then too: its result is in the case's log already. */posted?:boolean;
 /** Days before the due date its person is reminded (1 when not set; 0: no reminder). */
 remindDays?:number;
 /** The steps of the task; the share ticked is its progress. */
 checklist?:CheckItem[];
 /** Its attachments, as the server lists them. */
 files?:WorkFile[]};
export type CheckItem={id:string;text:string;done:boolean};
export type WorkFile={path:string;name:string;size:number;mime:string;createdAt:string;by?:string;uploaderId?:string};
/** How far a task's checklist is ticked: done of total and the share in percent (null with no checklist). */
export function checkProgress(w:Pick<WorkItem,'checklist'>){const list=w.checklist||[];if(!list.length)return null;const done=list.filter(i=>i.done).length;return {done,total:list.length,pct:Math.round(done/list.length*100)}}
export const REMIND_OPTIONS:[string,string][]=[['0','بلا تذكير مسبق'],['1','قبل يوم'],['2','قبل يومين'],['3','قبل 3 أيام'],['7','قبل أسبوع'],['14','قبل أسبوعين']];
export type OfficeData = {context:OfficeContext;reviews:Review[];work:WorkItem[];loadedAt:string};
export function reviewStatus(record:Pick<CaseRecord,'id'|'revision'>,reviews:Review[],scope:ReviewScope):ReviewStatus {
 const latest=reviews.filter(r=>r.caseId===record.id&&r.scope===scope).reduce<Review|undefined>((a,b)=>!a||b.id>a.id?b:a,undefined);
 if(!latest)return 'unreviewed';
 if(latest.decision==='needs_review')return 'needs_review';
 return latest.current&&latest.caseRevision===record.revision?'verified':'outdated';
}
export type FileReviewState = 'none' | 'done' | 'changed';
/** «مراجعة واعتماد» as it stands: none (or taken back), done, or done and then changed by someone else (the server says). */
export const fileReviewState=(r:Review|undefined):FileReviewState=>!r||r.decision!=='verified'?'none':r.current?'done':'changed';
export const FILE_REVIEW_LABELS:Record<FileReviewState,string>={none:'لم تُراجع',done:'تمت مراجعتها',changed:'تغيّرت بعد المراجعة'};
/** The latest «مراجعة واعتماد» of each case. */
export function fileReviews(reviews:Review[]) {
 const m=new Map<string,Review>();
 for(const r of reviews)if(r.scope==='file'&&(m.get(r.caseId)?.id||0)<r.id)m.set(r.caseId,r);
 return m;
}
export function workBucket(item:Pick<WorkItem,'status'|'dueDate'>,today:string):keyof typeof WORK_BUCKETS {
 if(workClosed(item.status))return 'closed';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate))return 'undated';
 return item.dueDate<today?'overdue':item.dueDate===today?'today':'upcoming';
}
/** Date-only cells for a Sunday-first month calendar, padded to whole weeks. */
export function monthGrid(month:string):string[] {
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)),days=new Date(Date.UTC(y,m,0)).getUTCDate(),offset=first.getUTCDay();
 return Array.from({length:Math.ceil((offset+days)/7)*7},(_,i)=>new Date(Date.UTC(y,m-1,1+i-offset)).toISOString().slice(0,10));
}
export function shiftMonth(month:string,delta:number):string {
 const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
}
export const ANALYSIS_LABELS:Record<string,string>={type:'نوع الحكم',outcome:'نتيجة الحكم',status:'حالة الملف',appeal:'حالة الطعن المعتمدة',appealRecorded:'الطعن المسجل'};
export function analysisValue(c:CaseRecord,state:ReturnType<typeof caseState>,field:string):string {
 if(field==='type')return c.type||'يحتاج مراجعة';
 if(field==='appealRecorded')return c.appealRecorded||'غير مسجل';
 if(field==='outcome'||field==='status'||field==='appeal')return state[field];
 return '';
}
