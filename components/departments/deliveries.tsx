import {Building2} from 'lucide-react';
import type {CollectionRecord} from '@/lib/departments';
import {arCompare} from '@/lib/domain';
import {Meter} from '../pulse';

/**
 * The deliveries of payment orders as sections (owner, 24 November 2026: «see how this shows here? I want it to also show
 * in tahseel as sections»): one line each, as in «أوامر الأداء», with its files and how many were printed; a line shows
 * its files alone. A file's delivery is recorded when its folder of «أوامر الأداء» is opened in «الملفات». The print page
 * shows them too, counting the papers chosen there (owner, 25 November 2026: «why don't the files organization carry over
 * to the actual good use case of printing?»).
 */
export function Deliveries({active,chosen,onChoose,printed:done=r=>!!(r.printed?.bundle&&r.printed?.claim)}:{active:CollectionRecord[];chosen:string;onChoose:(v:string)=>void;printed?:(r:CollectionRecord)=>boolean}){
 const groups=new Map<string,CollectionRecord[]>();
 for(const r of active)if(r.delivery)groups.set(r.delivery,[...(groups.get(r.delivery)||[]),r]);
 if(!groups.size)return null;
 const none=active.filter(r=>!r.delivery).length,top=Math.max(...[...groups.values()].map(g=>g.length));
 const line=(key:string,label:string,list:number,printed:number|null)=><li key={key}><button type="button" className={'story-row delivery-row e-'+(printed!==null&&printed>=list?'green':'amber')+(chosen===key?' on':'')} aria-pressed={chosen===key} onClick={()=>onChoose(chosen===key?'':key)}>
  <span className="story-name"><Building2 size={14} aria-hidden/> <bdi>{label}</bdi></span><Meter pct={Math.round(list/top*100)} tone={printed!==null&&printed>=list?'green':'brand'} label={list===1?'ملف واحد':list===2?'ملفان':list%100>=3&&list%100<=10?`${list} ملفات`:`${list} ملفاً`}/>
  <span className="muted">{printed===null?'':printed>=list?'طُبعت كلها':`طُبع ${printed} من ${list}`}</span></button></li>;
 return <ul className="story-list delivery-list" aria-label="التسليمات">
  {[...groups.entries()].sort((a,b)=>arCompare(a[0],b[0])).map(([name,list])=>line(name,name,list.length,list.filter(done).length))}
  {none>0&&line('none','بلا تسليم مسجل',none,null)}
 </ul>;
}
