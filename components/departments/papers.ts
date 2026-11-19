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
