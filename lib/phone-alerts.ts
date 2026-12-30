// «تنبيهات الهاتف» (owner, 30 December 2026: «Fix, then build both»): what a person is told on their phone while the app is
// closed. The server chooses what and when (20270310000000_phone_alerts.sql); here a phone is turned on and off, and an
// alert pressed opens its page. An iPhone allows it only to an app added to its home screen.
import {assetUrl} from './asset-url';
import {isSwitchedSession,sessionRequest} from './local-auth';
import {workspaceStorageKey} from './departments';
import {OPEN_WORKSPACE_EVENT} from './open-record';
import {deviceName} from './passkeys';

export type AlertChoices={tomorrow:boolean;tomorrowAt:string;unrecorded:boolean;unrecordedAt:string;assigned:boolean;deadline:boolean};
export type AlertPhone={id:string;name:string;here:boolean;since:string};
export type PhoneAlerts={off?:boolean;key:string|null;here:boolean;choices:AlertChoices;devices:AlertPhone[]};
/** ready; install: an iPhone's browser, where the app must first be on the home screen; blocked: refused in the browser's settings; old: no such thing here; desk: not a phone. */
export type AlertsAble='ready'|'install'|'blocked'|'old'|'desk';

export const applePhone=(ua=navigator.userAgent,touch=navigator.maxTouchPoints)=>/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&touch>1;
export const isPhone=(ua=navigator.userAgent,touch=navigator.maxTouchPoints)=>/Android/.test(ua)||applePhone(ua,touch);
export function alertsAble():AlertsAble{
 if(!isPhone())return 'desk';
 const standing=matchMedia('(display-mode:standalone)').matches||(navigator as {standalone?:boolean}).standalone===true;
 if(applePhone()&&!standing)return 'install';
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return 'old';
 return Notification.permission==='denied'?'blocked':'ready';
}

const ask=(action:string,data:Record<string,unknown>={})=>sessionRequest<PhoneAlerts>('mawatheeq_push_request',action,data);
/** Whose alerts this phone was turned on for: brought back when the same person signs in again. */
const MINE='mawatheeq.phone-alerts';
const mine=()=>{try{return localStorage.getItem(MINE)||''}catch{return ''}};
const setMine=(id:string)=>{try{if(id)localStorage.setItem(MINE,id);else localStorage.removeItem(MINE)}catch{/* no storage: turned on again by hand */}};

const kept=async()=>'serviceWorker' in navigator?await navigator.serviceWorker.getRegistration(assetUrl('')):undefined;
const subscription=async()=>await (await kept())?.pushManager?.getSubscription()||null;
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const plain=(s?:string)=>(s||'').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

export const readAlerts=async()=>ask('get',{endpoint:(await subscription())?.endpoint||''});
export const chooseAlerts=async(choice:Partial<AlertChoices>)=>ask('choose',{...choice,endpoint:(await subscription())?.endpoint||''});
export const tryAlert=async()=>ask('try',{endpoint:(await subscription())?.endpoint||''});
export const removePhone=async(id:string)=>ask('remove',{id,endpoint:(await subscription())?.endpoint||''}).then(()=>readAlerts());

async function subscribe(key:string){
 await navigator.serviceWorker.register(assetUrl('sw.js'),{scope:assetUrl('')});
 const place=await navigator.serviceWorker.ready;let sub=await place.pushManager.getSubscription();
 const old=sub?.options?.applicationServerKey;if(sub&&old&&plain(btoa(String.fromCharCode(...new Uint8Array(old))))!==key){await sub.unsubscribe();sub=null}
 sub??=await place.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(key)});
 const keys=sub.toJSON().keys;return ask('add',{endpoint:sub.endpoint,p256dh:plain(keys?.p256dh),auth:plain(keys?.auth),name:deviceName()});
}
/** Pressed by the person: the phone's own question comes first, straight from the press, or an iPhone does not ask it. */
export async function turnOn(userId:string,key:string|null):Promise<PhoneAlerts>{
 const said=await Notification.requestPermission();if(said!=='granted')throw new Error('لم يسمح الهاتف بالتنبيهات. اسمح بها لمواثيق ثم أعد المحاولة.');
 const pair=key||(await readAlerts()).key;if(!pair)throw new Error('التنبيهات غير جاهزة بعد. أعد المحاولة بعد دقيقة.');
 let out:PhoneAlerts;try{out=await subscribe(pair)}catch(e){throw (e as {code?:string}).code?e:new Error('تعذر تشغيل التنبيهات على هذا الهاتف. أعد المحاولة.')}
 setMine(userId);listen();return out;
}
export async function turnOff():Promise<PhoneAlerts>{
 const sub=await subscription(),out=await ask('remove',{endpoint:sub?.endpoint||''});setMine('');await sub?.unsubscribe().catch(()=>false);return out;
}

/** An alert pressed while the app is open: its page, in the cases workspace. */
function openPage(view:string){
 if(!/^[a-z]+$/.test(view))return;
 // An account with one workspace is in it without having chosen it, so none is kept.
 const place=()=>sessionStorage.getItem(workspaceStorageKey),turn=()=>{if((place()||'legal')==='legal')location.hash=view};
 if(place()==='legal'){turn();return}
 dispatchEvent(new CustomEvent(OPEN_WORKSPACE_EVENT,{detail:{workspace:'legal'}}));window.setTimeout(turn,700);
}
let listening=false;
function listen(){if(listening||!('serviceWorker' in navigator))return;listening=true;
 navigator.serviceWorker.addEventListener('message',e=>{const view=(e.data as {alert?:string}|null)?.alert;if(view)openPage(view)});navigator.serviceWorker.startMessages()}

/** At each sign-in: a phone turned on by this person tells them again, also after signing out and in. */
export async function keepAlerts(userId:string){
 if(mine()!==userId||isSwitchedSession()||alertsAble()!=='ready'||Notification.permission!=='granted')return;
 listen();const now=await readAlerts();if(!now.off&&!now.here&&now.key)await subscribe(now.key);
}
/** Signing out: this phone tells nothing until its person is back. Never keeps anyone from leaving. */
export async function restAlerts(){
 if(!mine()||isSwitchedSession())return;
 const job=subscription().then(sub=>sub&&ask('remove',{endpoint:sub.endpoint})).catch(()=>undefined);
 await Promise.race([job,new Promise(done=>window.setTimeout(done,4000))]);
}

// The app opened by pressing an alert: the cases workspace is chosen already, also after the sign-in it may ask for first;
// the page itself is in the address.
let opened=false;
export function openedByAlert(){
 if(!new URLSearchParams(location.search).get('alert'))return;
 opened=true;keepAlertPage();history.replaceState(history.state,'',location.pathname+location.hash);
}
export function keepAlertPage(){if(opened)try{sessionStorage.setItem(workspaceStorageKey,'legal')}catch{/* The chooser, then. */}}
