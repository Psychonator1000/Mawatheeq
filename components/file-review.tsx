'use client';
// «مراجعة واعتماد» (the office, 27 December 2026: «زر مراجعة واعتماد … علشان يعرف انه عمل الملف ومر عليه»): the advisor's one
// click on a case, saying he worked on the file and went over it. What it leaves is shown to whoever may see «التحقق»:
// beside the case's own buttons, and as a small mark on its line in the cases list.
import {useState,type ReactNode} from 'react';
import {toast} from 'sonner';
import {BadgeCheck,LoaderCircle,Undo2} from 'lucide-react';
import {officeRequest} from '@/lib/local-auth';
import {formatDate} from '@/lib/domain';
import {fileReviewState,type Member,type Review} from '@/lib/office';

const day=(r:Review)=>formatDate(new Date(r.createdAt).toLocaleDateString('en-CA',{timeZone:'Asia/Kuwait'}));
const nameOf=(r:Review,members:Member[])=>members.find(m=>m.username===r.reviewer)?.displayName||r.reviewer;
const words=(r:Review,members:Member[])=>`مراجعة الملف: ${nameOf(r,members)} · ${day(r)}${r.details.switchedBy?` (سجّلها ${r.details.switchedBy} من داخل الحساب)`:''}${r.current?'':' · تغيّرت القضية بعدها'}`;

/** The mark on a case's line in the list: nothing until it has been reviewed. */
export function FileMark({review,members}:{review?:Review;members:Member[]}){
 const state=fileReviewState(review);if(!review||state==='none')return null;
 return <span className={'file-mark '+state} role="img" aria-label={words(review,members)} title={words(review,members)}><BadgeCheck size={14} aria-hidden/></span>;
}

/** What the workspace knows of the open case's «مراجعة واعتماد». */
export type FileReviewInfo={review?:Review;/** The advisor's own account: he has the button. */mine:boolean;members:Member[];userName:string;onReviewed:(r:Review)=>void};

/** Who reviewed the file and when, in words. */
export function FileReviewed({review,members,children}:{review?:Review;members:Member[];children?:ReactNode}){
 const state=fileReviewState(review);if(!review||state==='none')return null;
 return <span className={'file-reviewed '+state} title={words(review,members)}><BadgeCheck size={16} aria-hidden/><span>{state==='changed'?'تغيّرت بعد المراجعة':'تمت المراجعة'}<small>{nameOf(review,members)} · {day(review)}</small></span>{children}</span>;
}

/** The advisor's button. Once pressed the date stands in its place, to be taken back beside it; when someone else changes
 *  the case it comes back, saying so in small print under it. */
export default function FileReview({caseId,revision,dirty,className,info}:{caseId:string;revision:number;/** Edits not saved yet: what is approved is the saved case. */dirty:boolean;className:string;info:FileReviewInfo}){
 const {review,members,userName,onReviewed}=info,[busy,setBusy]=useState(false),state=fileReviewState(review);
 async function send(on:boolean){setBusy(true);
  try{onReviewed(await officeRequest<Review>('review_file',{caseId,caseRevision:revision,on}));toast.success(on?'سُجّلت مراجعتك للملف':'أُلغيت مراجعة الملف')}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 return <span className="file-review">{review&&state==='done'&&review.reviewer===userName
  ?<span className="file-reviewed done" title={words(review,members)}><BadgeCheck size={16} aria-hidden/><span>تمت المراجعة<small>{day(review)}</small></span><button type="button" disabled={busy} aria-label="إلغاء المراجعة" title="إلغاء المراجعة" onClick={()=>void send(false)}><Undo2 size={14}/></button></span>
  :<><button type="button" className={className} disabled={busy||dirty} title={dirty?'احفظ التغييرات أولاً ثم راجع الملف':'يسجل باسمك أنك عملت على الملف وراجعته'} onClick={()=>void send(true)}>{busy?<LoaderCircle className="spin" size={16} aria-hidden/>:<BadgeCheck size={16} aria-hidden/>}مراجعة واعتماد</button>
   {review&&state!=='none'&&<small className={state} title={words(review,members)}>{state==='changed'?'تغيّرت بعد مراجعة ':'راجعها '+nameOf(review,members)+' '}{day(review)}</small>}</>}</span>;
}
