'use client';
import {useEffect} from 'react';
import {toast} from 'sonner';
import {filesRequest} from '@/lib/local-auth';
import {officeNews,officeSince,setOfficeWatch,type OfficeWatch as Watch} from '@/lib/office-watch';

const EVERY=120000,TOLD='mawatheeq.office-away.v1';
const kept={get:()=>{try{return localStorage.getItem(TOLD)}catch{return null}},set:(v:string|null)=>{try{if(v)localStorage.setItem(TOLD,v);else localStorage.removeItem(TOLD)}catch{/* this visit only */}}};

/**
 * Tells the owner that the office computer behind the files went quiet, and that it is back, whichever workspace is open
 * (owner, 29 December 2026: «Build offline alert»); while it is away the bell of «القضايا» keeps it first. One small
 * question every two minutes, from that one account alone: any other asks once and stops.
 */
export default function OfficeWatch(){
 useEffect(()=>{let timer=0,live=true,mine=true,busy=false;
  const look=async()=>{if(!live||!mine||busy)return;clearTimeout(timer);busy=true;
   try{const w=await filesRequest<Watch>('office_watch');if(!live)return;mine=w.mine;setOfficeWatch(w);
    const was=kept.get(),{say,told}=officeNews(was,w);
    if(say){const name=`«${w.name}»`,away=say==='away',title=away?`${name} غير متصل منذ ${officeSince(w.seen!)}`:`عاد ${name} للاتصال`,
      body=away?'لا تفتح المستندات من خارج المكتب حتى يعود.':`كان غير متصل منذ ${officeSince(was!)}. المستندات تفتح الآن.`;
     if(away)toast.error(title,{id:'office-away',description:body,duration:20000});else toast.success(title,{id:'office-away',description:body,duration:12000});
     if(document.hidden&&'Notification' in window&&Notification.permission==='granted')new Notification(title,{body,tag:'mawatheeq-office'})}
    kept.set(told)}
   catch{/* This device itself is offline: nothing is known of the office, so nothing is said. */}
   finally{busy=false;if(live&&mine)timer=window.setTimeout(()=>void look(),EVERY)}};
  // After the opened page has settled.
  timer=window.setTimeout(()=>void look(),4000);
  const wake=()=>void look();addEventListener('focus',wake);
  return()=>{live=false;clearTimeout(timer);removeEventListener('focus',wake);setOfficeWatch({mine:false})}},[]);
 return null;
}
