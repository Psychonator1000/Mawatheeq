import type {CaseRecord} from './domain';
import type {CollectionParty,DocumentData} from './document-fields';
import {departmentRequest} from './local-auth';
export type Department = 'secretary'|'collections'|'accounting'|'hr'|'archive'|'files'|'reception';
export type WorkspaceId = 'legal'|Department;
export const WORKSPACES = {
 legal:{name:'القضايا',description:'ملفات القضايا، الموكلون، التنفيذ والتحليل'},
 secretary:{name:'السكرتارية',description:'أجندة المكتب، الجلسات وتوزيع المهام'},
 collections:{name:'التحصيل',description:'ملفات المطالبات وإعداد صحيفة الدعوى والحافظة'},
 accounting:{name:'المحاسبة',description:'الأتعاب والمقبوضات والمصروفات'},
 hr:{name:'الموارد البشرية',description:'ملفات الموظفين والإجازات'},
 archive:{name:'الأرشيف',description:'الملفات الورقية: أماكن حفظها وعهدتها وطلباتها'},
 reception:{name:'الاستقبال',description:'الحركة اليومية وحجز المواعيد مع المستشارين والمحامين'},
 files:{name:'الملفات',description:'ملفات الشبكة: الوارد من الماسح، المسح اليومي، ملفات القضايا وأوامر الأداء'},
};
export type CaseSummary = Pick<CaseRecord,'id'|'code'|'autoNumber'|'client'|'clientGroup'|'clientEntityName'|'opponent'|'revision'|'archived'> & { insurance?: boolean; code2?: string; code2Letter?: string };
export type DepartmentRecord<P=Record<string,string>> = {
 id:string;workspace:Exclude<Department,'secretary'>;kind:'file'|'entry'|'employee'|'leave'|'statement'|'payment'|'location'|'movement'|'request';
 caseId:string;subjectId:string;payload:P;revision:number;archived:boolean;createdAt:string;updatedAt:string;createdBy:string;updatedBy:string;
 /** A collection file's papers printed: when, and by whom (owner, 23 November 2026). */
 printed?:Partial<Record<'claim'|'bundle',{at:string;by:string}>>;
 /** The delivery of payment orders the file came in: the folder of «أوامر الأداء» its order's PDF is in. */ delivery?:string;
 review:{recordRevision:number;caseRevision:number;reviewer:string;createdAt:string;sourceReference:string}|null;
};
/** Follow-up fields of a collection file (status, assignee, instalments, tags, closing). Changing only these keeps the source review. */
export const FOLLOW_FIELDS = ['fileStatus','executionStatus','arrivalDate','debtReason','installment','installmentsTotal','delayDays','overdueAmount','batchNumber','accountingContract','orderFee','promissoryAmount','promissoryDate','promissoryDueDate','tag1','tag2','tag3','tag4','requiredAction','closedDate','closedReason','assignedTo'] as const;
export type CollectionData = DocumentData & {sourceReference:string;notes:string} & Partial<Record<typeof FOLLOW_FIELDS[number]|'customerId'|'fileAutoNumber'|'defendantJob'|'clientEntityId',string>> & {plaintiffs?:CollectionParty[];defendants?:CollectionParty[]};
export type CollectionRecord = DepartmentRecord<CollectionData>;
export type LedgerData = {type:'fee'|'receipt'|'expense';date:string;currency:Currency;amount:string;amountMinor:string;reference:string;party:string;notes:string;status:'posted'|'void';voidReason:string};
export type LedgerRecord = DepartmentRecord<LedgerData>;
export const CURRENCIES = {KWD:3,SAR:2,AED:2,EGP:2,USD:2};
export type Currency = keyof typeof CURRENCIES;
export const ENTRY_TYPES = {fee:'أتعاب مستحقة',receipt:'مقبوضات',expense:'مصروفات'};
export const LEAVE_STATUSES = {pending:'بانتظار القرار',approved:'معتمدة',rejected:'مرفوضة',cancelled:'ملغاة'};
export const workspaceStorageKey='mawatheeq.workspace.v1';
export async function departmentPages<T>(workspace:Department,action:string,data:Record<string,unknown>={},size=500):Promise<T[]> {
 return pagesInParallel<T>(offset=>departmentRequest<T[]>(action,{...data,workspace,offset,limit:2000}),size);
}
/**
 * Every page of a list, asking for 2000 at a time and, after the first, three pages at once: the archive's 7,000 files
 * come in two rounds instead of fifteen requests made one after another. A server that answers fewer per page (500,
 * or `size` for lists without larger pages) is followed page by page in the same way.
 */
async function pagesInParallel<T>(ask:(offset:number)=>Promise<T[]>,size:number):Promise<T[]> {
 const first=await ask(0),step=first.length>=2000?2000:first.length===size?size:0;
 if(!step)return first;
 const rows=[...first];
 for(let offset=step;;offset+=3*step){
  const batch=await Promise.all([0,1,2].map(i=>ask(offset+i*step)));
  for(const page of batch)rows.push(...page);
  if(batch.some(page=>page.length<step))return rows;
 }
}
/**
 * The cases a department screen may link to, 2000 at a time. A server without the larger batches answers 500 at a
 * time; a full batch of either size means there may be more.
 */
export async function departmentCases(workspace:Department):Promise<CaseSummary[]> {
 return pagesInParallel<CaseSummary>(offset=>departmentRequest<CaseSummary[]>('cases_page',{workspace,offset,limit:2000}),500);
}
export function newDepartmentRecord<P>(workspace:DepartmentRecord['workspace'],kind:DepartmentRecord['kind'],payload:P):DepartmentRecord<P> {
 return {id:crypto.randomUUID(),workspace,kind,caseId:'',subjectId:'',payload,revision:0,archived:false,review:null,createdAt:'',updatedAt:'',createdBy:'',updatedBy:''};
}
// Integer minor units throughout, including totals beyond Number.MAX_SAFE_INTEGER.
export function moneyText(minor:string|bigint,currency:Currency) {
 const n=BigInt(minor),negative=n<BigInt(0),s=(negative?-n:n).toString().padStart(CURRENCIES[currency]+1,'0'),places=CURRENCIES[currency];
 return (negative?'-':'')+s.slice(0,-places).replace(/\B(?=(\d{3})+(?!\d))/g,',')+'.'+s.slice(-places)+' '+currency;
}
export function ledgerTotals(rows:LedgerRecord[],currency:Currency) {
 const totals={fee:BigInt(0),receipt:BigInt(0),expense:BigInt(0)};
 for(const r of rows)if(r.payload.currency===currency&&r.payload.status==='posted')totals[r.payload.type]+=BigInt(r.payload.amountMinor);
 return {...totals,outstanding:totals.fee-totals.receipt,net:totals.receipt-totals.expense};
}
