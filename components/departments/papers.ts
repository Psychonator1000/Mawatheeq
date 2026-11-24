// The office's two papers for collection files, made on the server from each file's current data (revision-checked and
// kept as an immutable snapshot) and named after the opposite party: used by «طباعة الحافظة والدعوى» and by each company
// folder of «أوامر الأداء» in «الملفات».
import {departmentRequest} from '@/lib/local-auth';
import {type CollectionData,type CollectionRecord} from '@/lib/departments';
import {generateWord} from '@/lib/document-tools';
import {paperName,type WordItem} from './word-preview';

export type PaperKind='claim'|'bundle';
export const PAPER_LABELS:Record<PaperKind,string>={bundle:'حافظة مستندات',claim:'صحيفة الدعوى'};

/** Each file's papers, one after the other; what could not be made is listed with why. */
export async function makePapers(records:CollectionRecord[],kinds:PaperKind[],onProgress:(done:number,total:number)=>void=()=>{}){
 const total=records.length*kinds.length,made:WordItem[]=[],failed:{name:string;reason:string}[]=[];let done=0;
 onProgress(0,total);
 for(const r of records)for(const kind of kinds){
  const p=r.payload,who=(p.defendant||'').trim()||p.code||'مستند';
  try{
   const output=await departmentRequest<{id:string;data:CollectionData;templateVersion:string}>('generate',{workspace:'collections',id:r.id,revision:r.revision,kind,outputId:crypto.randomUUID()});
   if(output.templateVersion!=='office-word-v1')throw new Error('إصدار القالب غير مدعوم.');
   // Named after the opposite party, its number, then the paper («- حافظة»), so the files tell themselves apart and are found by either.
   made.push({id:r.id+':'+kind,kind,name:paperName(who,kind,p.fileAutoNumber||p.orderAuto||p.code||''),blob:await generateWord(kind,output.data)});
  }catch(e){failed.push({name:`${who} (${PAPER_LABELS[kind]})`,reason:(e as Error).message})}
  onProgress(++done,total);
 }
 return {made,failed};
}

/** The files' papers marked printed (or no longer printed); quietly, as it only keeps the lists in order. */
export async function markPrinted(items:{id:string;kind:PaperKind}[],printed=true){
 const list=items.map(i=>({id:i.id.split(':')[0],kind:i.kind}));
 if(!list.length)return 0;
 const r=await departmentRequest<{marked:number}>('mark_printed',{workspace:'collections',items:list,printed});
 return r.marked;
}
/**
 * The delivery the files came in (owner, 24 November 2026: the folders of «أوامر الأداء» as sections of التحصيل): set
 * where none is recorded yet; quietly, as it only keeps the sections in order.
 */
export async function setDelivery(ids:string[],delivery:string){
 let n=0;
 for(let i=0;i<ids.length;i+=500)n+=(await departmentRequest<{set:number}>('set_delivery',{workspace:'collections',items:ids.slice(i,i+500),delivery})).set;
 return n;
}
/** Whether a file's chosen papers were all printed, and the line saying when. */
export const printedAll=(r:CollectionRecord,kinds:PaperKind[])=>kinds.every(k=>!!r.printed?.[k]);
export function printedLine(r:CollectionRecord){
 const parts=(['bundle','claim'] as PaperKind[]).flatMap(k=>{const x=r.printed?.[k];return x?[`${k==='bundle'?'الحافظة':'الصحيفة'} ${new Intl.DateTimeFormat('ar-KW',{day:'numeric',month:'numeric',timeZone:'Asia/Kuwait'}).format(new Date(x.at))}${x.by?' · '+x.by:''}`]:[]});
 return parts.length?'طُبعت: '+parts.join('، '):'';
}
