import {Landmark} from 'lucide-react';
import {toast} from 'sonner';

/** The ministry's case lookup by automatic number (a picture code is typed there by hand, so the number cannot be sent in). */
export const MOJ_CASE_SEARCH='https://eservices.moj.gov.kw/searchPages/searchCases.jsp';

/**
 * Opens the lookup in a new tab and copies the automatic number (owner, 7 December 2026: «when you press each auto number
 * it opens the portal to that auto number; the employee will do the rest»): paste it, type the picture code, search.
 */
export function openOnPortal(autoNumber:string){
 const number=String(autoNumber||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g,'');
 // Copied before the new tab opens (owner, 7 December 2026: «when this page opens, I already have the code copied to
 // press ctrl+v»): once the portal's tab takes the focus, the browser refuses to copy from this page.
 const copied=!!number&&copyNow(number);
 if(number&&navigator.clipboard&&window.isSecureContext)void navigator.clipboard.writeText(number).catch(()=>undefined);
 window.open(MOJ_CASE_SEARCH,'_blank','noopener,noreferrer');
 if(!number)return;
 if(copied)toast.success(`نُسخ الرقم الآلي ${number}`,{description:'في البوابة: Ctrl+V في خانة «الرقم الآلي»، ثم رمز الصورة، ثم «بحث».'});
 else toast.info(`الرقم الآلي: ${number}`,{description:'اكتبه في خانة «الرقم الآلي» في البوابة.'});
}

/** Copies at once, inside the press itself, while this page still has the focus. */
function copyNow(text:string){
 const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');
 area.style.cssText='position:fixed;opacity:0;top:0;left:0;width:1px;height:1px';
 const before=document.activeElement as HTMLElement|null;document.body.appendChild(area);area.select();
 let ok=false;try{ok=document.execCommand('copy')}catch{ok=false}
 area.remove();before?.focus?.({preventScroll:true});return ok;
}

/** The automatic number as a button: pressing it opens the ministry's lookup with the number copied. */
export function PortalNumber({autoNumber,className=''}:{autoNumber:string;className?:string}){
 if(!autoNumber)return null;
 return <button type="button" className={'portal-number '+className} title="فتح في بوابة وزارة العدل (يُنسخ الرقم الآلي)" aria-label={`فتح الرقم الآلي ${autoNumber} في بوابة وزارة العدل`} onClick={e=>{e.stopPropagation();openOnPortal(autoNumber)}}><Landmark aria-hidden/><bdi className="mono">{autoNumber}</bdi></button>;
}

/** A small portal button beside a number that does something else when pressed (the register's row opens the case). */
export function PortalButton({autoNumber}:{autoNumber:string}){
 if(!autoNumber)return null;
 return <button type="button" className="portal-btn" title="فتح في بوابة وزارة العدل (يُنسخ الرقم الآلي)" aria-label={`فتح الرقم الآلي ${autoNumber} في بوابة وزارة العدل`} onClick={e=>{e.stopPropagation();openOnPortal(autoNumber)}}><Landmark aria-hidden/></button>;
}
