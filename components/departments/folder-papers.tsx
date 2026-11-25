'use client';
import {useRef,useState,type ReactNode} from 'react';
import {LoaderCircle} from 'lucide-react';
import {toast} from 'sonner';
import type {Store} from '@/lib/file-room';
import {steadySleep} from '@/lib/steady';
import {PAPER,fileNames,type WordItem} from './word-preview';

/**
 * Papers saved in a delivery's own folder, «حافظة» and «صحيفة دعوى» inside it (owner, 24 November 2026: «I need this
 * button to also save automatically as subfolders inside the main folder … if it got printed again then ask to either
 * overwrite or skip the already made files»), the same from the Files workspace and from the print page of التحصيل
 * (owner, 25 November 2026: «have you made it so that if a file already has a printed file whether to overwrite or not?»).
 * Papers found there from before are asked about once for all of them; closing the question saves nothing.
 */
export function useFolderPapers():{save:(store:Store,folder:string,made:WordItem[])=>Promise<void>;ui:ReactNode}{
 const [clash,setClash]=useState<{count:number;answer:(replace:boolean|null)=>void}|null>(null),[saving,setSaving]=useState<{done:number;total:number}|null>(null);
 // One folder's papers after another, never two at once.
 const queue=useRef<Promise<void>>(Promise.resolve());
 // Papers saved already, unchanged since (downloaded, then printed too): not saved or asked about again.
 const done=useRef(new Map<string,number>());
 async function save(store:Store,folder:string,made:WordItem[]){
  made=made.filter(it=>done.current.get(folder+'/'+it.id)!==it.blob.size);
  if(!store.write||!store.writes||!made.length)return;
  const names=fileNames(made,{}),dirOf=(it:WordItem)=>[folder,PAPER[it.kind]];
  const there=new Set<string>();
  for(const kind of [...new Set(made.map(it=>it.kind))])for(const e of await store.list('orders',[folder,PAPER[kind]]).catch(()=>[]))if(e.kind==='file')there.add(PAPER[kind]+'/'+e.name);
  const again=made.filter(it=>there.has(PAPER[it.kind]+'/'+names[it.id]+'.docx')).length;
  const replace=again?await new Promise<boolean|null>(answer=>setClash({count:again,answer})):false;
  setClash(null);if(replace===null)return;
  // Asked first; the writing then goes on by itself while the papers are previewed and printed.
  queue.current=queue.current.then(()=>write(store,made,names,dirOf,replace,folder)).catch(()=>{});
 }
 async function write(store:Store,made:WordItem[],names:Record<string,string>,dirOf:(it:WordItem)=>string[],replace:boolean,folder:string){
  if(!store.write)return;
  let written=0,skipped=0;const failed:string[]=[];setSaving({done:0,total:made.length});
  // From afar every paper passes through the database everyone works on (owner, 25 November 2026: «it was stuck to
  // everyone»): forty at a time, then a pause, kept on time in a hidden tab.
  let n=0;
  for(const it of made){
   if(store.kind==='remote'&&n>0&&n%40===0)await steadySleep(20000);
   n++;
   try{const r=await store.write('orders',dirOf(it),names[it.id]+'.docx',it.blob,replace);done.current.set(folder+'/'+it.id,it.blob.size);if(r.written)written++;else skipped++}
   catch(e){failed.push(`${names[it.id]}: ${(e as Error).message}`)}
   setSaving(s=>s&&{...s,done:s.done+1});
  }
  setSaving(null);
  if(written)toast.success(`حُفظت ${written===1?'ورقة واحدة':written===2?'ورقتان':written<=10?written+' أوراق':written+' ورقة'} في مجلد «${folder}»${skipped?`، وتُركت ${skipped} كما هي`:''}.`);
  else if(skipped)toast.message(`تُركت الأوراق المحفوظة من قبل كما هي (${skipped}).`);
  if(failed.length)toast.error('تعذر حفظ بعض الأوراق في المجلد: '+failed.slice(0,3).join(' · '));
 }
 const ui=<>
  {saving&&<p className="day-empty" role="status"><LoaderCircle className="spin" size={14}/> جارٍ الحفظ في المجلد {saving.done} من {saving.total}…</p>}
  {clash&&<div className="notice folder-papers-clash" role="alertdialog" aria-label="أوراق محفوظة من قبل"><span>{clash.count===1?'ورقة واحدة من هذه محفوظة':`${clash.count} من هذه الأوراق محفوظة`} في المجلد من قبل.</span>
   <button type="button" className="btn primary" onClick={()=>clash.answer(true)}>استبدالها</button><button type="button" className="btn" onClick={()=>clash.answer(false)}>تخطيها</button><button type="button" className="btn" onClick={()=>clash.answer(null)}>عدم الحفظ</button></div>}
 </>;
 return {save,ui};
}
