import {Component,type ReactNode} from 'react';

const RELOAD_KEY='mawatheeq.reloaded-at',WHY_KEY='mawatheeq.reloaded-why';
/** True when the error means part of the app could not be downloaded, usually because a newer version was published. */
const isLoadError=(e:unknown)=>/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk/i.test(String((e as Error)?.message||e));
/** The version this page was built from: the name of its main script. */
const thisBuild=()=>document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/index-"]')?.src.split('/').pop()||'';
/**
 * Reloads the page only when a newer version of the app has really been published, and at most once in ten minutes
 * (owner, 2 December 2026: «every few seconds the entire page reloads and rebuilds itself… why???»). A part that fails
 * to download for any other reason (the network, a busy computer) no longer reloads the page, so the page never loops;
 * when it does reload, it says why once it is back.
 */
export async function reloadForUpdate(reason=''):Promise<boolean>{
 try{const last=Number(sessionStorage.getItem(RELOAD_KEY)||0);if(Date.now()-last<10*60000)return false}catch{return false}
 let newer=false;
 try{const html=await (await fetch(location.pathname,{cache:'no-store'})).text(),live=html.match(/assets\/index-[A-Za-z0-9_-]+\.js/)?.[0]?.split('/').pop()||'',mine=thisBuild();newer=!!live&&!!mine&&live!==mine}catch{newer=false}
 if(!newer){console.warn('A part of the app did not load, and no newer version is published; the page is not reloaded.',reason);return false}
 try{sessionStorage.setItem(RELOAD_KEY,String(Date.now()));sessionStorage.setItem(WHY_KEY,'نسخة أحدث من مواثيق نُشرت؛ أُعيد تحميل الصفحة مرة واحدة لتعمل بها.')}catch{/* no note */}
 location.reload();return true;
}
/** Said once after an automatic reload, so a reload is never silent. */
export function reloadNote():string{try{const w=sessionStorage.getItem(WHY_KEY)||'';sessionStorage.removeItem(WHY_KEY);return w}catch{return ''}}

/** Shows a short message with a reload button instead of a blank page if something fails while drawing the app. */
export default class ErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(error:unknown){console.error(error);if(isLoadError(error))void reloadForUpdate(String((error as Error)?.message||error))}
 render(){
  if(!this.state.failed)return this.props.children;
  return <main className="app-error" dir="rtl" role="alert"><h1>تعذر عرض الصفحة</h1><p>حدث خطأ غير متوقع. لم تُفقد بياناتك المحفوظة؛ أعد التحميل للمتابعة.</p>
   <button className="btn primary" onClick={()=>location.reload()}>إعادة التحميل</button></main>;
 }
}
