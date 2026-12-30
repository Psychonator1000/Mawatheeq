import {useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from './ui/dialog';
import {ChoicePreview} from './appearance-previews';
import {BACKDROPS,CURSORS,DENSITIES,FONTS,DEFAULT_APPEARANCE,FOLLOWERS,LOOKS,MODES,MOTION_LEVELS,PATTERNS,PERFORMANCE,liteMode,liteReason,markedSlow,clearSlow,TEXT_SIZES,THEMES,isHidden,loadAppearance,saveAppearance,type Appearance} from '@/lib/appearance';
import {lookChanged,useLook} from '@/lib/use-look';

// In the new look only the background moves with the mouse, and the pattern is the side bar's.
const DESK_MOTION={full:{label:'كاملة',hint:'الخلفية تتحرك مع المؤشر'},calm:{label:'هادئة',hint:'حركة بطيئة لا تتبع المؤشر'},off:{label:'متوقفة',hint:'بدون أي حركة'}};
const BAR_PATTERNS={...PATTERNS,calligraphy:{label:'خط عربي',hint:'خط المكتب باهتاً خلف الأيقونات'}};

/** Colour theme, moving background, text and density, and in the look before the pointer too; applied instantly. */
export default function AppearanceDialog({onClose}:{onClose:()=>void}) {
 const [value,setValue]=useState<Appearance>(loadAppearance);
 const classic=useLook()==='classic';
 // Leaving a hidden theme hides it again until its secret word is typed.
 const set=<K extends keyof Appearance>(key:K,next:Appearance[K])=>{const leaving=key==='theme'&&isHidden(value.theme)&&next!==value.theme;const updated={...value,[key]:next,...(leaving?{unlocked:value.unlocked.filter(t=>t!==value.theme),previous:undefined}:{})};setValue(updated);if(key==='look')lookChanged();saveAppearance(updated)};
 const visibleThemes=Object.fromEntries(Object.entries(THEMES).filter(([id])=>!isHidden(id)||value.theme===id));
 const group=<K extends keyof Appearance>(key:K,title:string,options:Record<string,{label:string;hint?:string;swatch?:string;accent?:string}>,swatches=false)=>
  <fieldset className="appearance-section"><legend><h3>{title}</h3></legend><div className={swatches?'swatches':'choice-list'}>{Object.entries(options).map(([id,o])=>
   <label key={id} className="choice"><input type="radio" name={key} value={id} checked={value[key]===id} onChange={()=>set(key,id as Appearance[K])}/>{!swatches&&<ChoicePreview group={key as string} id={id}/>}{o.swatch&&<span className="swatch-dot" style={{background:`linear-gradient(135deg,${o.accent||o.swatch} 0 38%,${o.swatch} 62%)`}}/>}<span>{o.label}{o.hint&&<small>{o.hint}</small>}</span></label>)}</div></fieldset>;
 return <Dialog open onOpenChange={open=>!open&&onClose()}><DialogContent dir="rtl" className="office-dialog appearance-dialog"><DialogHeader><DialogTitle>المظهر والحركة</DialogTitle><DialogDescription>تُحفظ اختياراتك على هذا الجهاز وتطبق فوراً، ولا تؤثر على السجلات أو الزملاء.</DialogDescription></DialogHeader>
  {group('look','شكل البرنامج',LOOKS)}
  {group('theme','لون الواجهة',visibleThemes,true)}
  {group('mode','فاتح أو داكن',MODES)}
  {group('backdrop','الخلفية المتحركة',BACKDROPS)}
  {group('pattern',classic?'نقش اللوحات الملونة':'نقش الشريط الجانبي',classic?PATTERNS:BAR_PATTERNS)}
  {group('motion','مستوى الحركة',classic?MOTION_LEVELS:DESK_MOTION)}
  {group('performance','الأداء',PERFORMANCE)}
  {value.performance==='auto'&&liteMode(value)&&<div className="perf-reason"><p className="subtitle">الوضع الخفيف مفعّل تلقائياً على هذا الجهاز: {liteReason()}</p>
   {markedSlow()&&<button type="button" className="btn" onClick={()=>{clearSlow();const v={...value};setValue(v);saveAppearance(v)}}>إعادة تفعيل المؤثرات وقياس الجهاز من جديد</button>}<p className="subtitle">أو اختر «كامل» لتشغيل كل المؤثرات دائماً على هذا الجهاز.</p></div>}
  {classic&&<>{group('cursor','مؤشر الفأرة',CURSORS)}
  {group('follower','الشكل الذي يتبع المؤشر',FOLLOWERS)}</>}
  {group('font','نوع الخط',FONTS)}
  {group('text','حجم الخط',TEXT_SIZES)}
  {group('density','كثافة العرض',DENSITIES)}
  <p className="subtitle">إذا كان جهازك مضبوطاً على تقليل الحركة، تبقى الواجهة ثابتة مهما كان الاختيار.</p>
  {classic&&<p className="subtitle easter-hint">✦ بعض السمات مخفية… جرّب كتابة اسمها في أي مكان خارج الحقول.</p>}
  <div className="actions"><button className="btn" onClick={()=>{const reset={...DEFAULT_APPEARANCE,unlocked:value.unlocked};setValue(reset);saveAppearance(reset)}}>استعادة الافتراضي</button><button className="btn primary" onClick={onClose}>تم</button></div>
 </DialogContent></Dialog>;
}
