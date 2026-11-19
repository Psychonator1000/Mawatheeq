'use client';
// Who made the case and who changed it last (owner, 19 November 2026: «tell who created the files and who made each
// change somewhere»), on the case's own panel; each change, with what it was before and after, is one click away in
// «التحقق والمصادر».
import {useEffect,useState} from 'react';
import {History} from 'lucide-react';
import {officeRequest} from '@/lib/local-auth';
import {officeTime} from './office-shared';

type Who={by:string;at:string};
export type CaseAuthorsData={created:Who|null;since:string|null;updated:Who|null;changes:number};
const name=(w:Who)=>w.by||'استيراد أو تحديث تلقائي';

export default function CaseAuthors({caseId,revision,onLog}:{caseId:string;revision:number;onLog?:()=>void}){
 const [d,setD]=useState<CaseAuthorsData|null>(null);
 // Read again after each save of the case (its revision moves).
 useEffect(()=>{let live=true;officeRequest<CaseAuthorsData>('case_authors',{caseId}).then(r=>{if(live)setD(r)}).catch(()=>{if(live)setD(null)});return()=>{live=false}},[caseId,revision]);
 if(!d||!d.changes)return null;
 return <div className="case-authors" role="group" aria-label="من أنشأ القضية ومن عدّلها">
  <p>{d.created?<>أنشأها <b>{name(d.created)}</b> · {officeTime(d.created.at)}</>:<span className="muted">أُنشئت قبل بدء سجل التغييرات{d.since?` (أقدم تعديل مسجل ${officeTime(d.since)})`:''}</span>}</p>
  {d.updated&&d.changes>1&&<p>آخر تعديل: <b>{name(d.updated)}</b> · {officeTime(d.updated.at)}</p>}
  {onLog&&<button type="button" className="text-link" onClick={onLog}><History size={13} aria-hidden/> سجل التغييرات ({d.changes})</button>}
 </div>;
}
