import {useState} from 'react';
import {Check,Copy} from 'lucide-react';
import {copyText} from '@/lib/polyfills';

/** A small chip that copies a reference number with one click and confirms it briefly. */
/** `prefix` shows before the value (a letter such as «و») but is not copied. */
export default function CopyChip({label,value,iconOnly=false,prefix=''}:{label:string;value:string;iconOnly?:boolean;prefix?:string}){
 const [copied,setCopied]=useState(false);
 if(!value)return null;
 return <button type="button" className={'copy-chip'+(iconOnly?' icon-only':'')+(copied?' copied':'')} aria-label={`نسخ ${label}: ${value}`} title={`نسخ ${label}`} onClick={e=>{e.stopPropagation();void copyText(value).then(()=>{setCopied(true);setTimeout(()=>setCopied(false),1400)},()=>undefined)}}>{copied?<Check/>:<Copy/>}{iconOnly?null:prefix?<bdi className="copy-chip-value" dir="rtl"><span className="copy-chip-prefix">{prefix}</span>{value}</bdi>:value}</button>;
}
