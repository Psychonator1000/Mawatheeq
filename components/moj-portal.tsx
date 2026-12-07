import {Landmark} from 'lucide-react';
import {toast} from 'sonner';
import {copyText} from '@/lib/polyfills';

/** The ministry's case lookup by automatic number (a picture code is typed there by hand, so the number cannot be sent in). */
export const MOJ_CASE_SEARCH='https://eservices.moj.gov.kw/searchPages/searchCases.jsp';

/**
 * Opens the lookup in a new tab and copies the automatic number (owner, 7 December 2026: «when you press each auto number
 * it opens the portal to that auto number; the employee will do the rest»): paste it, type the picture code, search.
 */
export function openOnPortal(autoNumber:string){
 const number=String(autoNumber||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g,'');
 window.open(MOJ_CASE_SEARCH,'_blank','noopener,noreferrer');
 if(!number)return;
 void copyText(number).then(()=>toast.success(`نُسخ الرقم الآلي ${number}`,{description:'الصقه في خانة «الرقم الآلي» في البوابة، واكتب رمز الصورة، ثم «بحث».'}),()=>toast.info(`الرقم الآلي: ${number}`,{description:'اكتبه في خانة «الرقم الآلي» في البوابة.'}));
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
