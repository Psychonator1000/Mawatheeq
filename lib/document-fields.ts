export type Evidence = {id:string;included:boolean;date:string;description:string;pages:number};
import {withGovernorate,governorateOf} from './kuwait-areas.ts';
export type DocumentData = {company:string;defendant:string;civilId:string;nationality:string;address:string;address2:string;amount:string;amountWords:string;account:string;phone:string;orderNumber:string;court:string;rejectedDate:string;demandDate:string;statementDate:string;companyCivil:string;companyRegister:string;email:string;code:string;hearingCourt:string;hearingDay:string;hearingDate:string;hearingCircuit:string;lawsuitNumber:string;lawsuitYear:string;receiptDate:string;receiptFee:string;receiptNumber:string;orderAuto:string;evidence:Evidence[];[key:string]:unknown};
export const blankDocument = ():DocumentData => ({company:'',defendant:'',civilId:'',nationality:'',address:'',address2:'',amount:'',amountWords:'',account:'',phone:'',orderNumber:'',court:'',rejectedDate:'',demandDate:'',statementDate:'',companyCivil:'',companyRegister:'',email:'',code:'',hearingCourt:'',hearingDay:'',hearingDate:'',hearingCircuit:'',lawsuitNumber:'',lawsuitYear:'',receiptDate:'',receiptFee:'',receiptNumber:'',orderAuto:'',evidence:[]});
export const normalizeDigits = (text:string) => text.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
export const cleanDocumentText = (raw:string) => normalizeDigits(raw.normalize('NFKC'))
  .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'')
  .replace(/[ـ\u064b-\u065f\u0670]/g,'').replace(/\r/g,'').replace(/[^\S\n]+/g,' ').trim();
const matchText = (raw:string) => cleanDocumentText(raw).replace(/[أإآ]/g,'ا').replace(/ى/g,'ي');
const tidy = (s:string) => s.replace(/^[\s:،,._/\-]+|[\s:،,._/\-]+$/g,'').trim();

export function parseDocumentDate(raw:string):string {
  const text=cleanDocumentText(raw);let y=0,m=0,d=0;
  const numeric=text.match(/\b(20\d{2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\b/);
  const reverse=text.match(/\b(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(20\d{2})\b/);
  const english=text.match(/\b(\d{1,2})\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+(20\d{2})\b/i);
  if(numeric){[,y,m,d]=numeric.map(Number);}else if(reverse){[,d,m,y]=reverse.map(Number);}else if(english){d=+english[1];m=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(english[2].toUpperCase())+1;y=+english[3];}else{return '';}
  const date=new Date(Date.UTC(y,m-1,d));
  return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d ? `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}` : '';
}
const datePattern=/(?:20\d{2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{1,2}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*20\d{2}|\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+20\d{2})/gi;
const datesIn=(text:string)=>Array.from(text.matchAll(datePattern),m=>parseDocumentDate(m[0])).filter(Boolean);
const after=(text:string,label:RegExp,limit=130)=>{const m=label.exec(text);return m ? text.slice(m.index+m[0].length,m.index+m[0].length+limit) : '';};
const money=(s:string)=>s.replace(/٬/g,'').replace(/٫/g,'.').replace(/,(?=\d{3}$)/,'.').replace(/,/g,'');
/** How many digits apart two numbers are (insertions, deletions, changes). */
function digitDistance(a:string,b:string){
  const row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const cur=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=cur;}}
  return row[b.length];
}
const selectNumber=(text:string,pattern:RegExp)=>{const counts=new Map<string,number>();for(const m of text.matchAll(pattern)){const value=m[1];counts.set(value,(counts.get(value)||0)+1)}return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';};

export function numericReadings(raw:string){
  const text=cleanDocumentText(raw);
  // The civil ID card's machine-readable line (its holder's sex), read best by this English pass.
  const mrz=(text.match(/[A-Z0-9<]{12,}/g)||[]).find(w=>MRZ_SEX.test(w));
  return [...new Set([...Array.from(text.matchAll(datePattern),m=>m[0]).filter(v=>!!parseDocumentDate(v)),...Array.from(text.matchAll(/\bF\d{6,12}\b/gi),m=>m[0]),...(mrz?[mrz]:[])])].join('\n');
}
export function needsNumericReading(raw:string){
  const text=matchText(raw);
  return /طلب\s*استصدار\s*امر\s*اداء|كشف\s*حساب\s*لمشترك|رقم\s*الايصال/.test(text)||CIVIL_CARD.test(text);
}
/**
 * The sex of a civil ID card's holder (owner, 24 November 2026: «read these 189 files and adjust the app to read the mr
 * and mrs names correctly»; the order itself says «المقدم ضده» of a woman too): the card's machine-readable line on its
 * back (birth date, a check digit, then M or F, then the expiry and «KWT»), its «Sex» on the front, or «الجنس: ذكر/أنثى»
 * on the Kuwait Mobile ID screen. Learnt from 189 of the office's payment orders, whose bundle ends with the debtor's card.
 */
// M or F, then the card's expiry and its check digit, then the holder's nationality (KWT, IND, EGY …); the reader often
// loses the birth date before it («B6F2610139KWT») and reads W as V («M2408224KVT»).
/** A field's label read in place of the debtor's name («المبلغ», «التاريخ» …). */
export const NOT_A_NAME=/^(?:ال)?(?:مبلغ|تاريخ|بيان|اسم|عنوان|رقم|مدعي|مدعى|مطلوب|جنسي[ةه]|رسوم|ملاحظات|المبلغ\s*المطلوب)$/;
/** A debtor's name the scan got wrong: a label («المبلغ»), or Latin letters mixed into an Arabic name («حبيبه محمد alae الهكري»). */
export const oddName=(name:unknown)=>{const n=String(name??'').trim();return !!n&&(NOT_A_NAME.test(n)||(/[A-Za-z]/.test(n)&&/[\u0621-\u064A]/.test(n)))};
const MRZ_SEX=/(?:\d|[BOS])([MF])[0-9OSB]{6}[0-9OSB<]?[A-Z<]{3}/;
const CIVIL_CARD=/civil\s*id|state\s*of\s*kuwait|idkwt|البطاق[ةه]\s*المدني[ةه]|هوي[ةه]\s*الكويت|الجنس/i;
/** Whether a page is a civil ID card's (its number, its machine-readable lines, the Kuwait Mobile ID screen's fields). */
export const looksLikeCard=(raw:string)=>{const t=matchText(raw);return CIVIL_CARD.test(t)||/<<<|الرقم\s*المدني|مسلسل\s*(?:اخر|آخر)\s*بطاق/.test(t)};
// The holder's nationality from the same line (owner, 25 November 2026: «check and fix those»: ten files of a delivery
// lacked it, their order's line unreadable), written as the office's files write it.
const NATIONS:Record<string,string>={KWT:'كويتي الجنسية',SAU:'السعودية',EGY:'مصر',IND:'الهند',PHL:'الفلبين',SYR:'سوريا',LKA:'سيريلانكا',BGD:'بنغلاديش',
 BHR:'البحرين',JOR:'الاردن',IRQ:'العراق',AFG:'افغانستان',SDN:'السودان',OMN:'عمان',IRN:'ايران',PAK:'باكستان',NPL:'نيبال',LBN:'لبنان',YEM:'اليمن',
 QAT:'قطر',ARE:'الامارات',PSE:'فلسطين',ETH:'اثيوبيا',IDN:'اندونيسيا'};
// A country however the papers or the scan write it (owner, 25 November 2026: «الكويثت», «مصر ي», «Kuwait»): its
// card code, or '' when it is not one the office meets.
const NATION_STEMS:[string,RegExp][]=[['KWT',/^(?:ال)?كو[يى]?[تث]{1,2}|^kuwait/],['EGY',/^مصر|^egypt/],['SAU',/^(?:المملك[ةه]العربي[ةه])?(?:ال)?سعود|^saudi/],
 ['BHR',/^(?:ال)?بحرين|^bahrain/],['SYR',/^سور|^syria/],['JOR',/^(?:ال)?[اأ]رد[نن]|^jordan/],['IRQ',/^(?:ال)?عرا?ق|^iraq/],['LBN',/^لبنا?ن|^leban/],
 ['YEM',/^(?:ال)?يمن|^yemen/],['IND',/^(?:ال)?هند|^india/],['PHL',/^(?:ال)?فلبين|^philippin|^filipin/],['LKA',/^سي?ري?لانك|^srilank/],['BGD',/^بنغلاد|^بنجلاد|^bangla/],
 ['IRN',/^[اإ]يران|^iran/],['PAK',/^باكستان|^pakistan/],['NPL',/^نيبال|^nepal/],['SDN',/^(?:ال)?سودان|^sudan/],['OMN',/^(?:سلطن[ةه])?عمان|^oman/],
 ['QAT',/^قطر|^qatar/],['ARE',/^(?:ال)?[اإ]مارات|^emirat|^uae/],['PSE',/^فلسطين|^palestin/],['ETH',/^[اإ]ثيوبي|^ethiopi/],['IDN',/^[اإ]ندونيسي|^indonesi/],
 ['AFG',/^[اأ]فغان|^afghan/]];
export function nationKey(raw:string):string{
  const v=String(raw||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/[^a-z\u0621-\u064A]/g,'').replace(/الجنسي[ةه]$/,'');
  if(!v||/غيرمحدد|المقيمين|بدون|غيرقانوني/.test(v))return '';
  return NATION_STEMS.find(([,re])=>re.test(v))?.[0]||'';
}
// The card's own nationality word («… كويتي ذكر» under «الجنسية»), on a card's page alone: never «كويتي الجنسية» of a
// lawyer in a power of attorney.
const CARD_WORDS:[string,RegExp][]=[['KWT',/كويتي/],['EGY',/مصري/],['SAU',/سعودي/],['BHR',/بحريني/],['SYR',/سوري/],['JOR',/[اأ]ردني/],['IRQ',/عراقي/],
 ['LBN',/لبناني/],['YEM',/يمني/],['IND',/هندي/],['PHL',/فلبيني/],['IRN',/[اإ]يراني/],['PAK',/باكستاني/],['SDN',/سوداني/],['BGD',/بنغلاديشي/]];
/** The nationality on a civil ID card's machine-readable line (KWT, EGY …), or '' when it is not there or not known. */
export function civilIdNationality(raw:string):string{
 const text=matchText(raw);
 for(const w of text.match(/[A-Z0-9<]{12,}/g)||[]){const m=w.match(/(?:\d|[BOS])[MF][0-9OSB]{6}[0-9OSB<]?([A-Z]{3})/);if(m){const code=m[1]==='KVT'?'KWT':m[1];if(NATIONS[code])return NATIONS[code]}}
 if(/الجنسي[ةه]/.test(text)&&/الجنس(?![\u0621-\u064a])|ذكر|انث[يا]/.test(text)&&!/المحامي|بصفت|وكال[ةه]|الموكل/.test(text)){
  const found=new Set(CARD_WORDS.filter(([,re])=>new RegExp('(?:^|[^\\u0621-\\u064a])'+re.source+'[ةه]?(?![\\u0621-\\u064a])(?!\\s*الجنسي)').test(text)).map(([c])=>c));
  if(found.size===1){const code=[...found][0];if(NATIONS[code])return NATIONS[code]}
 }
 return '';
}
/** The country the company's statement gives the subscriber («الجنسيه Kuwait»), as its card code, or ''. */
export function statementNationality(raw:string):string{
  const statement=matchText(raw).split(/(?:^|\n)الصفحة\s+\d+\s*\n/).find(t=>/كشف\s*حساب\s*لمشترك|تاريخ\s*الفاتور[ةه]/.test(t))||'';
  return nationKey(statement.match(/الجنسي[ةه]\s*[:|\-]?\s*([^\n|:]{2,30})/)?.[1]||'');
}
/** A nationality written as the office's files write it («كويتي الجنسية», «مصر»), or as read when it is no known country. */
export const plainNationality=(raw:string)=>{
  const code=nationKey(raw),fold=(v:string)=>v.replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
  return code&&NATIONS[code]&&fold(raw)!==fold(NATIONS[code])?NATIONS[code]:tidy(raw);
};
/** The address number on a civil ID card's machine line (the eight digits after «KWT»), or ''. */
export function civilIdAddressNumber(raw:string):string{
 const text=matchText(raw),seen=new Map<string,number>();
 for(const w of text.match(/[A-Z0-9<]{12,}/g)||[]){const m=w.match(/[MF][0-9OSB]{6}[0-9OSB<]?K[WVN]T(\d{8})(?!\d)/);if(m)seen.set(m[1],(seen.get(m[1])||0)+1)}
 return [...seen].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
}
/**
 * An address whose number is a digit or two off the card's takes the card's (owner, 25 November 2026: «12345698» read on
 * an order for «12345678»). A number further off is another address (the debtor moved), and stays.
 */
export function withCardAddressNumber(address:string,card:string):string{
 const own=String(address||'').match(/للعنوان\s*:?\s*(\d{8})(?!\d)/)?.[1];
 // Digits misread in place: the same length, one or two places different.
 const apart=own&&card&&own.length===card.length?[...own].filter((c,i)=>c!==card[i]).length:99;
 return own&&apart>0&&apart<=2?address.replace(own,card):address;
}
/** `card`: the text is the card's page alone, where the value by itself («ذكر», «Female») is safe to take. */
export function civilIdSex(raw:string,card=false):''|'m'|'f'{
  const text=matchText(raw),mrz=(text.match(/[A-Z0-9<]{12,}/g)||[]).map(w=>w.match(MRZ_SEX)?.[1]).find(Boolean);
  if(mrz)return mrz==='F'?'f':'m';
  const en=text.match(/\bsex\b[^a-z]{0,8}\b(m|f|male|female)\b/i)?.[1]?.toLowerCase();
  if(en)return en.startsWith('f')?'f':'m';
  const ar=text.match(/الجنس(?![\u0621-\u064a])[\s:\/]{0,6}(?:[^\s]{0,12}\s+){0,2}?(ذكر|انثي)(?![\u0621-\u064a])/)?.[1];
  if(ar)return ar==='ذكر'?'m':'f';
  if(!card)return '';
  // The Kuwait Mobile ID screen sets each value under its label: the value alone, when only one of the two is there.
  const m=/(?:^|[^\u0621-\u064a])ذكر(?![\u0621-\u064a])|\bmale\b/i.test(text),f=/(?:^|[^\u0621-\u064a])انث[يا](?![\u0621-\u064a])|\bfemale\b/i.test(text);
  return m!==f?m?'m':'f':'';
}

// Derive currency wording from the extracted, reviewable amount instead of OCR spelling. The counted noun follows the
// last part of the number: 3–10 take the plural (دنانير), 11–99 the accusative singular (ديناراً), and round hundreds,
// thousands and millions the genitive singular (دينار), before which مائتان/ألفان/مليونان drop their ن.
type Noun={one:string;two:string;plural:string;acc:string;gen:string};
const DINAR:Noun={one:'دينار كويتي واحد',two:'ديناران كويتيان',plural:'دنانير كويتية',acc:'ديناراً كويتياً',gen:'دينار كويتي'};
const FILS:Noun={one:'فلس واحد',two:'فلسان',plural:'فلوس',acc:'فلساً',gen:'فلس'};
const ONES=['','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة','أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر'];
const TENS=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
const HUNDREDS=['','مائة','مائتان','ثلاثمائة','أربعمائة','خمسمائة','ستمائة','سبعمائة','ثمانمائة','تسعمائة'];
const small=(n:number):string=>n>=100?[HUNDREDS[Math.floor(n/100)],small(n%100)].filter(Boolean).join(' و'):n<20?ONES[n]:[ONES[n%10],TENS[Math.floor(n/10)]].filter(Boolean).join(' و');
// The dual loses its ن when a noun follows it directly (مائتا دينار، ألفا دينار).
const construct=(words:string)=>words.replace(/(مائتان|ألفان|مليونان)$/,m=>m.slice(0,-1));
/** «number noun» for 1–999,999,999 with the noun in its correct form. */
function counted(n:number,noun:Noun):string{
  if(n===1)return noun.one;if(n===2)return noun.two;
  const parts:string[]=[];let rest=n;
  for(const [size,scale] of [[1000000,{one:'مليون',two:'مليونان',plural:'ملايين',acc:'مليوناً',gen:'مليون'}],[1000,{one:'ألف',two:'ألفان',plural:'آلاف',acc:'ألفاً',gen:'ألف'}]] as const){
    const v=Math.floor(rest/size);rest%=size;
    if(!v)continue;
    parts.push(counted(v,scale));
  }
  if(rest)parts.push(small(rest));
  const words=parts.join(' و');
  // A round thousand or million is followed directly by the noun: ثلاثة آلاف دينار، أحد عشر ألف دينار.
  if(!rest)return `${construct(words).replace(/(ألف|مليون)اً$/,'$1')} ${noun.gen}`;
  const r=rest%100;
  if(r>=3&&r<=10)return `${words} ${noun.plural}`;
  if(r>=11)return `${words} ${noun.acc}`;
  return `${construct(words)} ${noun.gen}`;
}
export function amountInWords(amount:string){
  if(!/^\d{1,9}(?:\.\d{1,3})?$/.test(amount))return '';
  const [whole,fraction='']=amount.split('.');const dinars=+whole,fils=+fraction.padEnd(3,'0');
  if(!dinars&&!fils)return 'صفر دينار كويتي';
  const dinarWords=dinars?counted(dinars,DINAR):'',filsWords=fils?counted(fils,FILS):'';
  return dinars&&fils?`${dinarWords} و${filsWords}`:fils?filsWords:dinarWords;
}

/** Match document labels and page context, never a saved/example case. */
/** The value that occurs most often (the first such on a tie), compared as numbers when they are numbers. */
function topValue(values:string[]){
  const key=(v:string)=>/^\d+(?:\.\d+)?$/.test(v)?String(Number(v)):v,count=new Map<string,number>();
  for(const v of values)count.set(key(v),(count.get(key(v))||0)+1);
  let best='',n=0;for(const v of values){const c=count.get(key(v))!;if(c>n){best=v;n=c}}return best;
}
/** The court receipt's two sums (each with three decimals): the judicial fee and the claim value. */
/** The words of an amount, plainly spelled, for comparing a reading with the amount written out. */
const wordKey=(s:string)=>s.replace(/[\u064B-\u065F]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').split(/[\s،,]+/)
  .map(w=>w.replace(/^و(?=\S{3,})/,'').replace(/ا$/,'')).filter(w=>w.length>1&&!/^(?:فقط|لا|غير|دينار|كويتي|كويتيا|فلس|فلسا|فلسآ)$/.test(w));
/** How much of the amount written out a reading's own words share (0 to 1). */
function wordsAgree(amount:string,words:string){
  const a=new Set(wordKey(amountInWords(amount))),b=new Set(wordKey(words));if(!a.size||!b.size)return 0;
  let n=0;for(const w of a)if(b.has(w))n++;return n/Math.max(a.size,b.size);
}
function receiptValues(receipt:string){
  const values=[...new Set(Array.from(receipt.matchAll(/(?:^|[\s:])(\d+[.,٫]\d{3})(?=\s|د|$)/g),m=>money(m[1])))].map(Number).filter(v=>v>0);
  if(values.length!==2)return {fee:'',claim:''};
  const [fee,claim]=values.sort((a,b)=>a-b);return {fee:fee.toFixed(3),claim:claim.toFixed(3)};
}
/** A value read on the flattened text, given back in the original's spelling (the two line up letter for letter). */
function spelledAsWritten(value:string,flat:string,original:string):string{
  if(!value||flat.length!==original.length)return value;
  const at=flat.indexOf(value);
  return at<0?value:original.slice(at,at+value.length);
}
export function extractFields(raw:string,filename=''):DocumentData {
  const original=cleanDocumentText(raw),text=matchText(raw),d=blankDocument();
  const get=(r:RegExp)=>tidy(text.match(r)?.[1]||'');
  const chunks=text.split(/(?:^|\n)الصفحة\s+\d+\s*\n/).filter(Boolean);
  const order=chunks.find(t=>/طلب\s*استصدار\s*امر\s*اداء/.test(t))||text;
  const statement=chunks.find(t=>/كشف\s*حساب\s*لمشترك|تاريخ\s*الفاتور[ةه]/.test(t))||'';
  // The court's receipt, in either of its layouts (the second: «رقم القضية الالى … تاريخ الاجراء»; a hearing slip has the first, never the second).
  const receipt=chunks.find(t=>/رقم\s*الايصال|رسوم\s*قضائية|F\d{6,12}/i.test(t))||chunks.find(t=>/رقم\s*القضي[ةه]\s*الال[يى]/.test(t)&&/تاريخ\s*الاجراء/.test(t))||'';
  const demand=chunks.find(t=>/حيث انكم مدينون/.test(t))||chunks.find(t=>/كتاب\s*التكليف\s*بالوفاء/.test(t))||'';
  const originalOrder=original.split(/(?:^|\n)الصفحة\s+\d+\s*\n/).find(t=>/طلب\s*استصدار\s*[اأ]مر\s*[اأ]داء/.test(t))||original;

  // The scan slips: «مقدمه: . شركة», «مقدمه: شر كة» (owner, 14 November 2026: the creditor left empty on a clear order).
  const fixCompany=(v:string)=>tidy(v).replace(/^(ال)?شر\s+ك/,'$1شرك');
  d.company=fixCompany(originalOrder.match(/(?:مقدم[هة]|الطالبة|الدائنة|المدعية)\s*[:/\-]?\s*[.،,]?\s*((?:ال)?شر\s?ك[ةه][^\n]{4,110})/)?.[1]||'');
  if(!d.company)d.company=tidy(original.match(/((?:ال)?شرك[ةه]\s+الوطنية\s+للاتصالات\s*المتنقلة|شركة\s+الاتصالات\s*المتنقلة)/)?.[1]||'');
  d.company=d.company.replace(/للاتصالات(?=المتنقلة)/g,'للاتصالات ');
  if(!d.company||/[a-z]/i.test(d.company)){
    const clearer=fixCompany(originalOrder.match(/بأن\s*يؤد[ىي]\s*[إاأ]ل[ىي]\s*:?\s*[.،,]?\s*((?:ال)?شر\s?ك[ةه][^\n]{4,110})/)?.[1]||'');
    if(clearer&&!/[a-z]/i.test(clearer))d.company=clearer;
    else d.company=tidy(original.match(/((?:ال)?شرك[ةه]\s+الوطنية\s+للاتصالات\s*المتنقلة|شركة\s+الاتصالات\s*المتنقلة)/)?.[1]||'');
  }
  const defendantPattern=/(?:^|\n)\s*(?:ضد|المدعى عليه|المدعي عليه|المطلوب ضده|المعلن إليه|المعلن اليه|المقدم ضده)\s*[:/\-]\s*([^\n:0-9]{5,100})/;
  d.defendant=tidy(originalOrder.match(defendantPattern)?.[1]?.split(/الجنسية|الجنسيه|الرقم|مواليد/)[0]||'');
  if(!d.defendant)d.defendant=tidy(original.match(/(?:اسم\s*المشترك|المعلن إليه|المطلوب ضده)\s*[:/\-]?\s*([^\n\d]{5,80})/)?.[1]||'');
  // A name read with stray Latin letters is replaced by a clean reading of the same name elsewhere in the order.
  // The labels before it can be garbled too («نأمر المقدم Dads خلود …», «اسم المشترك خلود … FT»), and a label is never
  // taken for the name on the line below it (owner, 25 November 2026: «الطرف الثانى» over «المبلغ» named a file
  // «المبلغ»). Of the clean readings, the one that begins like the name read first.
  if(!d.defendant||/[a-z]/i.test(d.defendant)){
    const first=d.defendant.split(/\s+/)[0]||'';
    const clean=[
      originalOrder.match(/نأمر[ \t]*(?:ب[اإ]لزام[ \t]*)?المقدم[ \t]*(?:ض[دذ][هة]|ده|[A-Za-z|\]\[]{1,8})?[ \t]*[:/\-]?[ \t]*([\u0621-\u064A][\u0621-\u064A \t]{4,100})/)?.[1],
      original.match(/الطرف[ \t]*الثان[يى][ \t]*[:\-][ \t]*([^\n:0-9]{5,100})/)?.[1],
      original.match(/اسم[ \t]*المشترك[ \t|:\-]*([\u0621-\u064A][\u0621-\u064A \t]{4,80})/)?.[1],
    ].map(v=>tidy((v||'').split(/الجنسي|الرقم|مواليد|بأن\s/)[0])).filter(v=>v&&!/[a-z]/i.test(v)&&!NOT_A_NAME.test(v)&&v.split(/\s+/).length>=2);
    const pick=clean.find(v=>first&&v.split(/\s+/)[0]===first)||clean[0];
    if(pick)d.defendant=pick;
  }
  // The court receipt prints the debtor's whole name on the line after the creditor's: when it carries on the name read
  // above (same words, then more), the name above lost its end in the scan (owner, 14 November 2026: «… الحاج» for
  // «… الحاج محمد»).
  {const lines=receipt.split('\n').map(l=>tidy(l)).filter(Boolean),at=lines.findIndex(l=>/^(?:ال)?شرك[ةه]\s/.test(l));
   // A label of the receipt is no name (owner, 25 November 2026: six files named «المبلغ»).
   const onReceipt=at>=0?lines.slice(at+1).find(l=>/^[\u0621-\u064A\s]{5,100}$/.test(l)&&!/رسوم|المحكم[ةه]|جدول|امر|اداء|قضائي/.test(l)&&!NOT_A_NAME.test(l))||'':'';
   const key=(v:string)=>v.replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
   if(onReceipt&&(!d.defendant||(key(onReceipt).startsWith(key(d.defendant)+' ')&&onReceipt.split(/\s+/).length-d.defendant.split(/\s+/).length<=3)))d.defendant=onReceipt;}
  // The same name is printed again on the receipt, the statement and the letters: a letter or two misread in one copy
  // («التحطاني» on the order, «القحطاني» three times elsewhere; owner, 25 November 2026) is outvoted by the others.
  {const words=d.defendant.split(/\s+/).filter(Boolean),key=(v:string)=>v.replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
   if(words.length>=3&&words.every(w=>/^[\u0621-\u064A]+$/.test(w))){
     const count=new Map<string,number>();
     for(const line of original.split('\n')){
       const parts=line.replace(/[|"“”«»()]/g,' ').split(/\s+/).filter(Boolean);
       for(let i=0;i+words.length<=parts.length;i++){
         if(key(parts[i])!==key(words[0]))continue;
         const copy=parts.slice(i,i+words.length);
         if(!copy.every(w=>/^[\u0621-\u064A]+$/.test(w)))continue;
         const apart=copy.reduce((n,w,j)=>n+digitDistance(key(w),key(words[j])),0);
         if(apart<=2){const v=copy.join(' ');count.set(v,(count.get(v)||0)+1);}
       }
     }
     const own=[...count].filter(([v])=>key(v)===key(d.defendant)).reduce((n,[,c])=>n+c,0);
     const best=[...count].filter(([v])=>key(v)!==key(d.defendant)).sort((a,b)=>b[1]-a[1])[0];
     if(best&&best[1]>Math.max(own,1)&&!NOT_A_NAME.test(best[0]))d.defendant=best[0];
   }}
  // «خيراله» for «خيرالله»: a letter of «الله» lost in a compound name.
  d.defendant=d.defendant.replace(/(^|\s)(عبد|خير|فضل|نصر|جاد|عطا|حسب|فتح|رزق|ضيف|عوض|جار|سعد|هب[ةه]|حمد|نعم[ةه]|دخيل|عبيد)\s?اله(?=\s|$)/g,'$1$2الله');
  if(NOT_A_NAME.test(d.defendant))d.defendant='';
  d.civilId=selectNumber(order,/الرقم\s*المد[نتم][يى]\s*[:\-]?\s*([23]\d{11})\b/g)||selectNumber(text,/(?<!\d)([23]\d{11})(?!\d)/g);
  // A little junk between the label and the number («رقم العقد CT | 1.34641772») is passed over. When the order and the
  // statement read the account differently (a digit misread in one, owner 25 November 2026: «1.34541772» for
  // «1.34641772»), every other reading of it in the bundle (the contract form's «1346417726» …) votes for the nearer, and
  // a tie goes to the company's printed statement.
  const accountPattern=/(?:حساب|عقد|العقد|الحساب)\s*(?:رقم)?[^\d\n]{0,8}?(\d{1,4}[.]\d{5,12})(?!\d)/g;
  d.account=selectNumber(statement+'\n'+order+'\n'+text,accountPattern)||get(/\b(1\.\d{7,10})\b/);
  {const onStatement=selectNumber(statement,accountPattern),onOrder=selectNumber(order,accountPattern),digits=(v:string)=>v.replace(/\D/g,'');
   if(onStatement&&onOrder&&onStatement!==onOrder){
     let forStatement=0,forOrder=0;
     for(const m of text.matchAll(/(?<![\d.])(1[\d.]{7,12}\d)(?![\d.])/g)){
       const r=digits(m[1]),a=digitDistance(r,digits(onStatement)),b=digitDistance(r,digits(onOrder));
       if(Math.min(a,b)<=2&&a!==b){if(a<b)forStatement++;else forOrder++;}
     }
     d.account=forOrder>forStatement?onOrder:onStatement;
   }}
  if(!d.account)d.account=selectNumber(order+'\n'+text,/كشف\s*حساب\s*رقم\s*[:\-]?\s*(\d{8,12})\b/g);
  d.phone=subscriptionLines(statement||text)||tidy((statement||text).match(/(?:رقم\s*(?:الاشتراك|الخط)|خط\s*الاشتراك|الهاتف\s*النقال)\s*[:\-]?\s*([569]\d{7})\b/)?.[1]||'');
  const amounts=[...order.matchAll(/(?:مبلغ|بمبلغ|المديونية|قيمة\s*الدعوي)[^\d\n]{0,30}(\d+(?:[,٬]\d{3})*[.٫]\d{1,3}|\d+,\d{3}|\d+(?=\s*(?:د\.?ك|دينار)))(?![\d.,٫])/g)].map(m=>money(m[1]));
  // The amount is written several times and a scan can lose digits in one copy («0», «1»): the value most copies agree
  // on wins, amounts with fils before bare whole numbers, and the court receipt's claim value counts as one more copy.
  const claim=receiptValues(receipt).claim;
  const voted=[...amounts.filter(v=>v.includes('.')),...(claim?[claim]:[])];
  d.amount=topValue(voted.length?voted:amounts)||'';
  // The amount in words («فقط ستمائة و خمسة و أربعون دينارا … و ستون فلساً لا غير») settles which reading of the figures
  // is right when a copy lost a digit (owner, 25 November 2026: «345.06» read on an order for 645.060, which its receipt,
  // its statement and its words all said): every reading, the statement's too, is checked against the words.
  // Written out after «فقط» or in brackets after the figures («600.952 د.ك (ستمائة دينار كويتي وتسعمائة …)»).
  const bracketed=text.match(/(\d+(?:[.٫]\d{1,3})?)\s*د\.?\s*ك\.?\s*\(\s*(?:فقط\s*)?([\u0621-\u064A\s]{8,200}?)\s*(?:لا\s*غير\s*)?\)/);
  const words=text.match(/فقط\s+([^\n]{8,160}?)\s*لا\s*غير/)?.[1]||bracketed?.[2]||'';
  if(words){
    const statementAmounts=statement.split('\n').filter(l=>/\d{1,2}\/\d{1,2}\/\d{4}|اجمالي|المستحق/.test(l)).flatMap(l=>[...l.matchAll(/(?<![\d.])(\d{1,6}[.٫]\d{2,3})(?![\d.])/g)].map(m=>money(m[1])));
    const seen=new Map<string,string>();for(const v of [...voted,...amounts,...statementAmounts,...(bracketed?[money(bracketed[1])]:[])])if(Number(v)>0&&!seen.has(String(Number(v))))seen.set(String(Number(v)),v);
    const scored=[...seen.values()].map(v=>({v,s:wordsAgree(v,words)})).sort((x,y)=>y.s-x.s);
    if(scored[0]&&scored[0].s>=0.6&&(scored.length<2||scored[0].s>scored[1].s)&&Number(scored[0].v)!==Number(d.amount)){
      const best=scored[0].v;d.amount=/\.\d{3}$/.test(best)?best:[...seen.values()].concat(voted).find(v=>Number(v)===Number(best)&&/\.\d{3}$/.test(v))||Number(best).toFixed(3);
    }
  }
  d.amountWords=amountInWords(d.amount);
  const orderMatch=order.match(/امر\s*(?:ال)?اداء\s*(?:رقم)?\s*[:\-]?\s*(\d{1,8})\s*[/\\]\s*(\d{1,8})/);
  if(orderMatch){const [,a,b]=orderMatch;if(/^20\d{2}$/.test(b))d.orderNumber=`${a}/${b}`;else if(/^20\d{2}$/.test(a))d.orderNumber=`${b}/${a}`;}
  // A scan can drop the slash or add a stray digit («20257526614», «523048 20257»): the number and the year are taken
  // from what follows «اداء رقم»; failing that, from the case number on the court receipt (25523032 → 523032/2025).
  if(!d.orderNumber){
    const line=(order.match(/اداء\s*رقم\s*[:\-]?\s*([\d\s/\\]{6,24})/)?.[1]||'').replace(/[^\d]+/g,' ').trim();
    const year=line.match(/20\d{2}/)?.[0];let num=line.split(' ').map(t=>t.length>=10&&t.startsWith('20')?t.slice(-6):t).find(t=>/^\d{5,7}$/.test(t)&&!/^20\d{2}\d?$/.test(t));
    // The slash read as a digit («512345 / 2024» → «7512345 2024»): order numbers have six digits, so a seventh in front
    // that looks like a slash (7, 1) is the slash (owner, 25 November 2026).
    const raw=order.match(/اداء\s*رقم\s*[:\-]?\s*([\d\s/\\]{6,24})/)?.[1]||'';
    if(num&&num.length===7&&/^[71]/.test(num)&&!/[/\\]/.test(raw))num=num.slice(1);
    if(year&&num)d.orderNumber=`${num}/${year}`;
  }
  // «أداء» itself misread (seen on a real order stored sideways: «أمر shal رقم 563705/ 2024»): one short word between
  // «أمر» and «رقم», then the number and a year.
  // The slash can drift past the year in the scan («رقم 534567 2024/7», owner 25 November 2026).
  if(!d.orderNumber){const m=order.match(/امر\s+\S{1,8}\s+رقم\s*[:\-]?\s*(\d{5,7})(?:\s*[/\\]\s*|\s+)(20\d{2})(?!\d)/);if(m)d.orderNumber=`${m[1]}/${m[2]}`;}
  // The line read the wrong way round, the number before its words and «أمر» misread («2025 / 526678 أداء رقم al»).
  if(!d.orderNumber){const m=order.match(/(?<!\d)(?:(20\d{2})\s*[/\\]\s*(\d{5,7})|(\d{5,7})\s*[/\\]\s*(20\d{2}))\s*(?:امر\s*)?اداء\s*رقم/);if(m)d.orderNumber=m[1]?`${m[2]}/${m[1]}`:`${m[3]}/${m[4]}`;}
  // The receipt's case number is the order's, after its year («26000123 امر اداء جزئي» for 123/2026; the label can be
  // garbled, «رقم القفيسسسسه»): taken when the order's own line left the number blank (owner, 25 November 2026).
  const receiptCase=receipt.match(/(?:^|\n|رقم\s*القضي[ةه]\s*:?|رقم\s*الق\S{0,12}\s*[.…]*\s*:)\s*(\d{2})(\d{6})(?!\d)\s*(?:المحكم|ا\S?مر|\n)/);
  if(!d.orderNumber&&receiptCase)d.orderNumber=`${String(Number(receiptCase[2]))}/20${receiptCase[1]}`;
  // The receipt prints the case as its year and number («26512345»): the same number with another year on the order is
  // a misread year (owner, 25 November 2026: «2025» read for «2026»).
  {const c=receiptCase,[num,year]=d.orderNumber.split('/');
   if(c&&num===String(Number(c[2]))&&year&&year!==`20${c[1]}`&&Math.abs(Number(year)-Number(`20${c[1]}`))===1)d.orderNumber=`${num}/20${c[1]}`;}
  const court=order.match(/محكمة\s*(العاصمة|الاحمدي|الجهراء|حولي|الفروانية|مبارك الكبير)\s*الجزئية/);
  d.court=court?`جزئي ${court[1]}`:get(/(جزئي\s*(?:العاصمة|الاحمدي|الجهراء|حولي|الفروانية|مبارك الكبير))/);
  const nationality=tidy(order.match(/الجنسي[ةه]\s*[:\-]?\s*([^\n:]{2,30}?)(?=\s*الرقم|\n)/)?.[1]||'');
  // Latin from a scan («yma») is no nationality: left empty, so it is checked by hand (owner, 14 November 2026).
  d.nationality=nationKey(nationality)?plainNationality(nationality):/[A-Za-z]/.test(nationality)?'':nationality;
  // The company's statement prints the subscriber's nationality too («الجنسيه Kuwait»): when it names another country,
  // one of the two was typed wrong (owner, 25 November 2026: «البحرين» on an order, «Kuwait» on its statement and card),
  // so neither is taken and the civil ID card decides; no card, the file is left to check by hand.
  const onStatement=statementNationality(raw);
  if(onStatement&&nationKey(d.nationality)&&onStatement!==nationKey(d.nationality))d.nationality='';
  if(!d.nationality&&onStatement&&!nationality)d.nationality=NATIONS[onStatement]||'';
  const opponentPart=after(order,/(?:^|\n)\s*ضد\s*:/,700);
  const home=opponentPart.match(/(?:مو[طظ]ن[هة]\s*[:\-.؛]?|(?:العنوان|عنوانه|ويعلن في)\s*[:\-])\s*([^\n]{5,180})(?:\n\s*([^\n]*))?/);
  d.address=tidy(home?.[1]||'');
  // The address's own number put on the next line by the scan («… الرقم الآلي للعنوان» / «11223344»).
  const spilled=/الرقم\s*ال[اآ]لي\s*للعنوان\s*:?\s*$/.test(d.address)&&home?.[2]?.match(/^\s*(\d{7,9})(?!\d)/)?.[1];
  if(spilled)d.address=`${d.address.replace(/\s*:?\s*$/,'')}: ${spilled}`;
  // A scan that garbles the label («موطنة», no colon) or puts the line out of order (owner, 14 November 2026: 250254890
  // came out with no address): the first line of the order shaped like an address («… - ق 4 - ش 4 - م 259») that is not
  // the creditor's own, the one under «مقدمه».
  if(!d.address){
    const own=after(order,/مقدم[هة]\s*:/,400).split('\n').slice(0,3).find(l=>/مو[طظ]ن/.test(l))||'\u0000';
    const shaped=order.split('\n').find(l=>l!==own&&!/للعنوان\s*:?\s*[.,،]*\s*$/.test(l)&&/(?:^|[\s\-])ق\s*\d/.test(l)&&/(?:^|[\s\-])(?:ش|م)\s*\S/.test(l)&&/\s-\s/.test(l));
    if(shaped)d.address=tidy(shaped.replace(/^.*?مو[طظ]ن[هة]\s*[:\-.؛]?/,'').replace(/^\s*و?\s*[^\s:\-]{2,8}\s*:\s*/,'').replace(/^\s*و\s+/,''));
  }
  if(!d.address)d.address=tidy((demand||text).match(/(?:العنوان|عنوانه|ويعلن في|المقيم)\s*[:/\-]\s*([^\n]{5,180})/)?.[1]||'');
  const detailedAddress=demand.split('\n').find(line=>/قطع[ةه]\s*\d/.test(line)&&/شارع\s*\d/.test(line)&&/منزل/.test(line));
  // The fuller address of the demand letter is the boss's way of writing it, but only when it is the order's own place:
  // the same block and street. A letter sent to another address (a postal list, an older home) leaves the order's.
  const blockStreet=(v:string)=>[v.match(/(?:^|[\s\-])(?:ق|قطع[ةه])\s*(\d+)/)?.[1],v.match(/(?:^|[\s\-])(?:ش|شارع)\s*(\d+)/)?.[1]];
  const [orderBlock,orderStreet]=blockStreet(d.address),[letterBlock,letterStreet]=blockStreet(detailedAddress||'');
  if(detailedAddress&&!((orderBlock&&letterBlock&&orderBlock!==letterBlock)||(orderStreet&&letterStreet&&orderStreet!==letterStreet))){
    // The letter can leave out the governorate («شمال غرب الصليبيخات - قطعة 1 …»): the order's own is kept.
    const orderGovernorate=governorateOf(withGovernorate(d.address).split(/\s+-\s+/)[0]||'');
    d.address=tidy(detailedAddress).replace(/^[ل)]\s+/,'').replace(/\s*-?\s*الرقم\s*$/,'');
    if(orderGovernorate&&!governorateOf(d.address.replace(/[\[\]|{}]/g,'').split(/\s+-\s+/)[0].trim()))d.address=`${orderGovernorate} - ${d.address}`;
    const unit=after(demand,/المقيم\s*\//,100).split('\n')[0];
    const unitNumber=unit.match(/\b\d{7,9}\b/)?.[0];
    if(unitNumber)d.address2=`الرقم الآلي للوحدة: ${unitNumber}`;
  }
  // A stretched name (« الجهـــراء ») can come out of the scan as Latin junk («ol gall - تيماء…»): its governorate comes
  // back from the area that follows (lib/kuwait-areas.ts), then the address keeps the Arabic and its numbers only
  // (owner, 14 November 2026: «we need the full address though»).
  // Read on the flattened text (أ/إ/آ as ا, ى as ي) but written as the order spells it: «سلوى», not «سلوي».
  // The address's number is printed again on the letters («الرقم الآلي للوحدة 12345678», three times): a digit misread
  // in the order's copy («12345698») is outvoted (owner, 25 November 2026).
  {const own=d.address.match(/للعنوان\s*:?\s*(\d{8})(?!\d)/)?.[1];
   if(own){const all=[...text.matchAll(/(?<!\d)(\d{8})(?!\d)/g)].map(m=>m[1]),times=(v:string)=>all.filter(x=>x===v).length;
     const better=[...new Set(all)].filter(v=>v!==own&&digitDistance(v,own)===1&&times(v)>=2&&times(v)>times(own)).sort((a,b)=>times(b)-times(a))[0];
     if(better)d.address=d.address.replace(own,better);}}
  d.address=spelledAsWritten(d.address,text,original);
  d.address=withGovernorate(d.address).replace(/الرقم\s+الالي/g,'الرقم الآلي').replace(/[A-Za-z][A-Za-z.'’]*(?:\s+[A-Za-z][A-Za-z.'’]*)*/g,' ').replace(/[\[\]|{}=«»]/g,' ').replace(/([\u0621-\u064A])\s+(?=(?:قطع[ةه]|ق)\s*\d)/g,'$1 - ').replace(/\s{2,}/g,' ').replace(/(?:\s*-\s*){2,}/g,' - ').replace(/^[\s\-–,.،]+|[\s\-–,.،]+$/g,'').trim()
    // «… منزل 25 - الرقم الآلي للعنوان» with its number lost to the next line: the label alone is dropped (owner, 25 November 2026).
    .replace(/[\s\-–,.،]*الرقم(?:\s*الآلي|\s*الالي)?(?:\s*لل(?:عنوان|وحد[ةه]))?\s*:?$/,'').trim();
  d.code=get(/(?:كود|الكود)\s*[:\-]?\s*(\d{1,6})(?!\d)/)||tidy(matchText(filename).match(/(?:كود|code)\s*[_: -]?\s*(\d{1,6})(?!\d)/i)?.[1]||'');
  // «بعثة» is often read as Latin junk («King بريدية فى تاريخ : 21-05-2025»): the date is also found after «بريدية فى
  // تاريخ» and after «بتكليفه بضرورة الوفاء», which opens the same sentence (owner, 14 November 2026).
  d.demandDate=datesIn(after(order,/(?:بعث[ةيه]+\s*بريدية|البعثية|ارسل بتاريخ|كتاب\s*التكليف|بتكليفه\s*بضرورة\s*الوفاء|بريدي[ةه]\s*(?:ف[يى]\s*)?تاريخ)/,170))[0]||'';
  d.statementDate=datesIn(after(statement,/(?:تاريخ\s*الفاتور[ةه]|تاريخ\s*الكشف|كشف\s*الحساب)/,160))[0]||'';
  if(!d.statementDate){const dates=[...new Set(datesIn(statement))];if(dates.length===1)d.statementDate=dates[0];}
  const refused=after(order,/(?:رفض|الرفض|مرفوض)/,180);
  d.rejectedDate=datesIn(refused)[0]||'';
  // A complete date stamp on the signed order page is distinct from the demand date.
  if(!d.rejectedDate){const stamp=order.match(/\b\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+20\d{2}\b/i);if(stamp&&/امر\s*اداء/.test(order)&&/رفض|مرفوض/.test(text))d.rejectedDate=parseDocumentDate(stamp[0]);}
  // «F» then digits; a scan may read the first zero as the letter O.
  // Underlined on the receipt, so the scan can leave the line stuck to it («F0939577_»), a space after the letter, or E for F
  // (owner, 14 November 2026: the receipt number missed on a clear receipt).
  d.receiptNumber=tidy(receipt.match(/(?<![A-Za-z0-9])([FE]\s?[0Oo]\d{5,11})(?!\d)/)?.[1]||'').toUpperCase().replace(/\s/g,'').replace(/^E/,'F').replace(/^FO/,'F0');
  // The receipt prints the date twice; a copy under an underline can lose a digit («2025-04-3»): fully written dates
  // are preferred, then the one most copies agree on.
  const written=Array.from(receipt.matchAll(/\b20\d{2}-\d{1,2}-\d{1,2}\b/g),m=>m[0]),full=written.filter(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&parseDocumentDate(v));
  d.receiptDate=parseDocumentDate(topValue(full)||'')||datesIn(after(receipt,/(?:^|\n)\s*التاريخ\s*[:\-]?\s*\n/,100))[0]||datesIn(receipt).at(-1)||'';
  // The fee and the claim value are the two sums on the receipt; the fee is the smaller.
  d.receiptFee=receiptValues(receipt).fee||money(tidy(receipt.match(/(?:المبلغ\s*[:\-]?\s*\n?)(\d+[.,٫]\d{3})/)?.[1]||''));
  d.orderAuto=selectNumber(receipt,/رقم\s*ال[اأا]?ل[يى]\s*[:\-]?\s*(\d{9})\b/g)||tidy(receipt.match(/(?:^|\n)\s*(\d{9})\s*(?=\n|$)/)?.[1]||'');
  d.companyRegister=tidy(statement.match(/C\.?\s*R\.?\s*[:\-]?\s*(\d{3,10})\b/i)?.[1]||'');
  // The debtor's civil ID card at the end of the bundle tells «السيد» or «السيدة».
  const sex=civilIdSex(original);
  if(sureSex(sex,d.defendant))d.defendantGender=sureSex(sex,d.defendant);
  return d;
}

export function extractionSummary(d:DocumentData){
  const labels:Record<string,string>={company:'المدعي',defendant:'المعلن إليه',amount:'مبلغ المطالبة',orderNumber:'رقم أمر الأداء',rejectedDate:'تاريخ رفض أمر الأداء',statementDate:'تاريخ كشف الحساب',demandDate:'تاريخ البعثية'};
  const filled=Object.entries(d).filter(([k,v])=>k!=='evidence'&&typeof v==='string'&&v.trim()).length;
  const missing=Object.entries(labels).filter(([k])=>!d[k]).map(([,v])=>v);
  const core=['company','defendant','amount'].filter(k=>!!d[k]).length;
  return {filled,missing,status:core===0?'failed':missing.length?'partial':'ready'} as const;
}

export function assessText(raw:string){
  const text=matchText(raw),letters=(text.match(/[\p{L}\p{N}]/gu)||[]).length;
  const arabic=(text.match(/[\u0621-\u064a]/g)||[]).length;
  const anchors=(text.match(/(?:المحكمة|محكمة|المدين|المدعي|المدني|المدني[ةه]|الجنسي[ةه]|الشركة|شرك[ةه]|للاتصالات|امر\s*اداء|حساب|العقد|المشترك|المبلغ|مبلغ|دينار|المطالبة|الايصال|الاطلاع|العنوان|الرسوم|ضده|تاريخ|فاتور[ةه])/g)||[]).length;
  return {letters,arabic,anchors,usable:letters>=35&&arabic>=20&&anchors>=2};
}

/** Further plaintiffs or defendants on one collection file; the first of each stays in the usual fields. */

// The nationality as the statement of claim words it after the debtor's name («…، ويحمل بطاقة مدنية»): «مصري الجنسية»,
// not «مصر» (owner, 14 November 2026: the claims of non-Kuwaiti debtors read «مصر، ويحمل بطاقة مدنية»). Junk from a
// scan («yma») gives nothing, so the claim keeps its dotted blank to fill by hand.
const NATIONALITY_WORDS:Record<string,string>={'الكويت':'كويتي','كويت':'كويتي','مصر':'مصري','الفلبين':'فلبيني','السعوديه':'سعودي','المملكه العربيه السعوديه':'سعودي','سوريا':'سوري','سوريه':'سوري','الهند':'هندي','ايران':'إيراني','الاردن':'أردني','العراق':'عراقي','السودان':'سوداني','عمان':'عماني','سلطنه عمان':'عماني','لبنان':'لبناني','فلسطين':'فلسطيني','اليمن':'يمني','البحرين':'بحريني','قطر':'قطري','الامارات':'إماراتي','الامارات العربيه المتحده':'إماراتي','باكستان':'باكستاني','بنجلاديش':'بنغلاديشي','بنغلاديش':'بنغلاديشي','سريلانكا':'سريلانكي','سيريلانكا':'سريلانكي','نيبال':'نيبالي','تونس':'تونسي','المغرب':'مغربي','الجزائر':'جزائري','ليبيا':'ليبي','اثيوبيا':'إثيوبي','الصومال':'صومالي','ارتيريا':'إريتري','اريتريا':'إريتري','تركيا':'تركي','افغانستان':'أفغاني','اندونيسيا':'إندونيسي','الصين':'صيني','كندا':'كندي','بريطانيا':'بريطاني','المملكه المتحده':'بريطاني','الولايات المتحده':'أمريكي','الولايات المتحده الامريكيه':'أمريكي','امريكا':'أمريكي'};
export function nationalityPhrase(raw:string,gender:Gender='m'):string{
  const phrase=maleNationality(raw);
  // A woman: «كويتي الجنسية» → «كويتية الجنسية», «غير محدد الجنسية» → «غير محددة الجنسية» (boss's claim, 23 November 2026).
  return gender==='f'?phrase.replace(/^(.*?[يد])( الجنسي[ةه])$/,'$1ة$2'):phrase;
}
function maleNationality(raw:string):string{
  const v=String(raw||'').replace(/\s+/g,' ').trim();
  if(!v||/[A-Za-z]/.test(v))return '';
  if(/الجنسي[ةه]|المقيمين|بدون|غير محدد/.test(v))return /^المقيمين/.test(v)?'من '+v:v;
  const key=v.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي');
  const word=NATIONALITY_WORDS[key];
  if(word)return word+' الجنسية';
  // Already an adjective («مصري», «هندي»): it only needs «الجنسية».
  return /ي$/.test(v)?v+' الجنسية':v;
}
/**
 * The subscription numbers of a statement whose table reads «رقم الاشتراك | المبالغ المستحقة | …» with a row per line
 * (owner, 14 November 2026: «subscription number is a must to have»): the eight-digit number of each row, down to the
 * total, every line once («50388990، 50591736»). Amounts, dates and longer numbers (civil IDs) are never taken.
 */
export function subscriptionLines(text:string):string{
  const lines=String(text||'').split('\n').map(l=>l.trim());
  for(let i=0;i<lines.length;i++){
    if(!/رقم\s*الاشتراك/.test(lines[i]))continue;
    // Each row's line number, wherever the scan put it in the row: first, or last when it read the row the other way
    // round («B 852.6 [ 0 202/1 852.6 51132430», owner, 15 November 2026), down to the total.
    const found:string[]=[];
    for(const l of lines.slice(i+1,i+20)){
      if(/اجمال[يى]|إجمال[يى]/.test(l))break;
      for(const n of l.match(/(?<![\d.\/,-])[4569]\d{7}(?![\d.\/,])/g)||[])if(!found.includes(n))found.push(n);
    }
    if(found.length)return found.join('، ');
  }
  return '';
}
export type CollectionParty = { id: string; name: string; civilId?: string; job?: string; nationality?: string; address?: string; phone?: string; clientEntityId?: string };
/** Every name on one side, the first party first, blanks dropped. */
export const partyNames = (first: string, more: CollectionParty[] = []) => [first, ...more.map(x => x.name)].map(n => (n || '').trim()).filter(Boolean);
/** Names as written in Arabic papers: «أ، ب و ج». */
export const joinNames = (names: string[]) => names.length < 2 ? names[0] || '' : names.slice(0, -1).join('، ') + ' و' + names[names.length - 1];
/** A short label for lists and window titles: the first name, and how many more. */
export const partyLabel = (first: string, more: CollectionParty[] = []) => { const n = partyNames(first, more); return n.length > 1 ? `${n[0]} و${n.length - 1 === 1 ? 'آخر' : `${n.length - 1} آخرون`}` : n[0] || ''; };
/**
 * A plaintiff's name as the papers print it (owner, 23 November 2026: «remove (STC) in printing, only show in the app»):
 * a brand in Latin letters between brackets, kept in the app to tell the companies apart, is left off the paper:
 * «شركة الإتصالات الكويتية ( Stc)» → «شركة الإتصالات الكويتية».
 */
export const paperParty = (name: string) => name.replace(/\s*\(\s*[A-Za-z][A-Za-z0-9 .&'-]*\)/g, '').replace(/\s+/g, ' ').trim() || name.trim();
/** The papers name every plaintiff and every defendant. */
export const withAllParties = <T extends DocumentData & { plaintiffs?: CollectionParty[]; defendants?: CollectionParty[] }>(d: T): T =>
  ({ ...d, company: joinNames(partyNames(d.company, d.plaintiffs).map(paperParty)), defendant: joinNames(partyNames(d.defendant, d.defendants)) });

/**
 * The hearing's day, date and circuit are written by hand once the lawsuit is filed (owner, 18 November 2026: the boss
 * wants «an empty area because it would be hand written»): blank space where they are not known yet, the date's slashes
 * and year kept, instead of dots. Returns only the blanks to use.
 */
export function handwrittenBlanks(d: Partial<Record<'hearingDay' | 'hearingDate' | 'hearingCircuit', string>>, year: string): Record<string, string> {
  const gap = (n: number) => '\u00a0'.repeat(n), out: Record<string, string> = {};
  if (!String(d.hearingDay || '').trim()) out.hearingDay = gap(16);
  if (!String(d.hearingDate || '').trim()) out.hearingDate = gap(8) + '/' + gap(8) + '/' + year;
  if (!String(d.hearingCircuit || '').trim()) out.hearingCircuit = gap(14);
  return out;
}

/**
 * «السيد» or «السيدة» (owner, 23 November 2026: «Mr and Mrs is a must in the app everywhere»): a party is a man or a
 * woman as chosen on the file, else as the first name tells: women's names ending in «ة/ه» (not «عبدالله», «حمزة»,
 * «طه» …) or known ones («مريم», «هند», «موضي», «عذاري», «مها», «ماري» …); anything else is taken for a man.
 */
export type Gender = 'm' | 'f';
const arabicKey = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ـ\u064b-\u065f\u0670]/g, '');
const MEN_ENDING_H = new Set(['حمزه', 'اسامه', 'طلحه', 'عبيده', 'معاويه', 'عطيه', 'جمعه', 'قتيبه', 'عكرمه', 'خليفه', 'حذيفه', 'عروه', 'ربيعه', 'شيبه', 'ضمره', 'عنتره', 'مسلمه', 'سلامه', 'نوفه', 'طه', 'وجيه', 'نبيه', 'فقيه', 'سيبويه', 'ماجه', 'شاه', 'عبده', 'حماده', 'ابوطه']);
// Learnt from the civil ID cards of 189 payment orders (24 November 2026): «أفراح», «هناء», «أنوار» are women; «فجري» a man.
const WOMEN = new Set(['خلود', 'سناء', 'لاشيني', 'اسيل', 'هديل', 'وجدان', 'جود', 'لين', 'تالا', 'ليان', 'مي', 'ميس', 'روان', 'رهف', 'ابرار', 'تسنيم', 'ريهام', 'سماح', 'فاتن', 'نادين', 'يارا', 'سهي', 'شروق', 'اشواق', 'تغريد', 'اسراء', 'الاء', 'ولاء', 'بتول', 'زهور', 'وداد', 'ابتهال', 'مناير', 'ايناس', 'سوسن', 'فدوي', 'رباب', 'زينات', 'كريمان', 'افراح', 'هناء', 'انوار', 'مريم', 'زينب', 'هند', 'سعاد', 'امل', 'مني', 'هدي', 'ليلي', 'سلمي', 'نهي', 'سلوي', 'لبني', 'بشري', 'ندي', 'رؤي', 'ضحي', 'دعاء', 'اسماء', 'شيماء', 'نجلاء', 'هيفاء', 'وفاء', 'صفاء', 'رجاء', 'عبير', 'حنان', 'ايمان', 'نوال', 'احلام', 'سهام', 'ابتسام', 'وئام', 'مرام', 'ريم', 'رهف', 'شهد', 'دلال', 'نسرين', 'ياسمين', 'شيرين', 'نيفين', 'جيهان', 'سوزان', 'كوثر', 'عفاف', 'هيام', 'الهام', 'افنان', 'غدير', 'عهود', 'اريج', 'نوف', 'بدور', 'بشاير', 'موضي', 'عذاري', 'اماني', 'تهاني', 'بندري', 'البندري', 'العنود', 'عنود', 'جواهر', 'مها', 'هيا', 'رشا', 'لما', 'رنا', 'دينا', 'رولا', 'لينا', 'ريما', 'دانيا', 'علا', 'هاجر', 'فريال', 'مشاعل', 'وعد', 'سديم', 'اسرار', 'نوير', 'فجر', 'سحر', 'قمر', 'نجود', 'شوق', 'رغد', 'غلا', 'رزان', 'جنان', 'حلا', 'ميار', 'لجين', 'رحاب', 'انتصار', 'اعتماد', 'منار', 'نور', 'ماري', 'ماريا', 'ماورين', 'دونا', 'سابرا', 'روز', 'روزا', 'انجيل', 'جوي', 'ميشيل']);
// Titles before a name («الدكتور منصور …» is not named «الدكتور»); the feminine ones say «السيدة» by themselves.
const TITLE = /^\s*(?:(?:السيد|الدكتور|المهندس|الشيخ|المحامي|الاستاذ|الأستاذ)[ةه]?|السادة|د\.|م\.)\s*\/?\s*/;
const WOMAN_TITLE = /^\s*(?:السيد|الدكتور|المهندس|الشيخ|المحامي|الاستاذ|الأستاذ)[ةه]/;
const firstName = (name: string) => arabicKey(String(name || '').replace(TITLE, '').replace(TITLE, '').trim()).split(/\s+/)[0] || '';
export function guessGender(name: string): Gender {
  if (WOMAN_TITLE.test(String(name || ''))) return 'f';
  const first = firstName(name);
  if (!first || /^عبد/.test(first) || /الله$/.test(first)) return 'm';
  // «المها»: a name written with «ال».
  if (WOMEN.has(first) || WOMEN.has(first.replace(/^ال(?=\S\S)/, ''))) return 'f';
  return /ه$/.test(first) && !MEN_ENDING_H.has(first) ? 'f' : 'm';
}
// Names given to both (a card says which).
const UNISEX = new Set(['نور', 'وعد', 'فجر', 'قمر', 'امل', 'جوي', 'روز']);
/**
 * A sex read from a card or a page, unless the debtor's first name says otherwise for sure (owner, 25 November 2026:
 * «حنان» and «هدى» saved as «السيد»): then nothing, and the name decides. A name given to both keeps what was read.
 */
export function sureSex(sex: '' | 'm' | 'f', name: string): '' | 'm' | 'f' {
  const first = firstName(name);
  if (!sex || !first || UNISEX.has(first)) return sex;
  const woman = WOMEN.has(first) || WOMEN.has(first.replace(/^ال(?=\S\S)/, '')), man = /^عبد/.test(first) || /الله$/.test(first);
  return (sex === 'm' && woman) || (sex === 'f' && man) ? '' : sex;
}
// Men's first names met on the office's files and common in Kuwait, for telling a name known to be a man's from one
// not known at all (`genderUnsure`). Names in «عبد…» and «…الله» are men's already.
const MEN = new Set(['محمد', 'احمد', 'محمود', 'مصطفي', 'فهد', 'خالد', 'ناصر', 'علي', 'يوسف', 'راكان', 'بدر', 'سالم', 'سلطان', 'لؤي', 'سعود', 'نواف',
  'عادل', 'صالح', 'راشد', 'مشاري', 'فيصل', 'جراح', 'جمال', 'سعد', 'سعيد', 'مشعل', 'ابراهيم', 'طلال', 'عمر', 'عمرو', 'عيسي', 'فلاح', 'جابر', 'جاسم',
  'عيد', 'حمد', 'حمود', 'سلمان', 'مبارك', 'رائد', 'فاروق', 'منذر', 'سامح', 'انور', 'ثاني', 'جحيل', 'همام', 'خلف', 'منصور', 'غازي', 'حسين', 'حسن',
  'ماجد', 'موسي', 'وليد', 'مهدي', 'مشعان', 'امين', 'داود', 'جميل', 'حاتم', 'سمير', 'طارق', 'نصر', 'مساعد', 'اسلام', 'نصار', 'هشام', 'راجح', 'رجا',
  'بشار', 'اسماعيل', 'صلاح', 'دعيج', 'يعقوب', 'نايف', 'مطر', 'جواد', 'غريب', 'شهاب', 'عدنان', 'عسيم', 'فجري', 'رهق', 'اريك', 'سانتوش', 'كازي',
  'بريلال', 'عبيد', 'عبيدان', 'عايض', 'عوض', 'مرزوق', 'بندر', 'تركي', 'زياد', 'ضاري', 'مطلق', 'شبيب', 'هادي', 'صقر', 'عباس', 'حيدر', 'كريم',
  'كمال', 'وائل', 'باسل', 'ثامر', 'زيد', 'نبيل', 'رامي', 'شريف', 'اشرف', 'ياسر', 'ياسين', 'عماد', 'ايمن', 'عصام', 'خليل', 'اياد', 'رياض', 'فارس',
  'معاذ', 'انس', 'بلال', 'عثمان', 'ابوبكر', 'عزيز', 'متعب', 'مشعل', 'حجي', 'حجاج', 'دخيل', 'دهام', 'ذياب', 'زايد', 'سامي', 'سيف', 'شافي', 'شاكر',
  'ضيف', 'عامر', 'عايد', 'عقاب', 'عواد', 'غانم', 'فالح', 'فرحان', 'فواز', 'قاسم', 'كاظم', 'لافي', 'مانع', 'مثني', 'محسن', 'مرشد', 'مزيد', 'مشرف',
  'مطيع', 'مفرح', 'مناور', 'منير', 'مهند', 'نادر', 'نجم', 'نزار', 'هاني', 'هايف', 'هزاع', 'وسام', 'يحيي', 'يزيد', 'جعفر', 'حامد', 'حمدان', 'خضر',
  'رشيد', 'رضا', 'زكريا', 'شعبان', 'صابر', 'صفوان', 'طلق', 'عاطف', 'عبيد', 'عزام', 'عطا', 'علاء', 'عوده', 'غسان', 'فتحي', 'فراس',
  'فؤاد', 'قيس', 'مازن', 'مالك', 'مجدي', 'مدحت', 'مراد', 'مروان', 'معتز', 'مقبل', 'ممدوح', 'مهنا', 'نشمي', 'نعيم', 'هلال', 'وحيد', 'وضاح', 'سليمان',
  'سلامه', 'حمزه', 'اسامه', 'عيال', 'جويعد', 'دغيم', 'ظاهر', 'عساف', 'عناد', 'فيحان', 'مسفر', 'مشل', 'مطني', 'مهدي', 'نهار', 'هليل', 'شايع', 'ضويحي']);
/**
 * No السيد/السيدة chosen on the file and the first name does not tell for sure (one given to both, or one not known):
 * the file waits for a person to choose rather than print a guess (owner, 25 November 2026: «make sure mrs is accurate»).
 */
export function genderUnsure(name: string, chosen: unknown): boolean {
  if (chosen === 'm' || chosen === 'f' || WOMAN_TITLE.test(String(name || ''))) return false;
  const first = firstName(name);
  if (!first || /[A-Za-z]/.test(first)) return false;
  if (UNISEX.has(first)) return true;
  if (/^عبد/.test(first) || /الله$/.test(first) || MEN.has(first) || MEN_ENDING_H.has(first)) return false;
  if (WOMEN.has(first) || WOMEN.has(first.replace(/^ال(?=\S\S)/, '')) || /ه$/.test(first)) return false;
  return true;
}
/** The gender chosen on the file, else guessed from the name. */
export const partyGender = (chosen: unknown, name: string): Gender => chosen === 'f' || chosen === 'm' ? chosen : guessGender(name);
/**
 * The words of the papers that follow the opposite party: «السيد/السيدة», «ويحمل/وتحمل», «المعلن إليه/إليها» … One
 * party only; several are «السادة» and otherwise worded after the first.
 */
export function genderWords(gender: Gender, several = false): Record<string, string> {
  const f = gender === 'f';
  return {
    title: several ? 'السادة/' : f ? 'السيدة/' : 'السيد/',
    carries: f ? 'وتحمل' : 'ويحمل', servedAt: f ? 'وتعلن' : 'ويعلن', informedHim: f ? 'أعلنتها' : 'أعلنته',
    toHim: f ? 'إليها' : 'إليه', heRefused: f ? 'أنها امتنعت' : 'أنه امتنع', pays: f ? 'تؤدي' : 'يؤدي',
    handedHim: f ? 'وسلمتها' : 'وسلمته', summonedHim: f ? 'وكلفتها' : 'وكلفته', obligeHim: f ? 'إلزامها' : 'إلزامه',
    defendantWord: f ? 'مدعى عليها' : 'مدعى عليه', theDefendant: f ? 'المدعى عليها' : 'المدعى عليه'
  };
}
/** « بتاريخ {{rejectedDate}}» and the like dropped when that date is empty; the hearing's handwritten blanks stay. */
export const withoutMissingDates=(t:string,d:Record<string,unknown>)=>t.replace(/\s*بتاريخ\s*\{\{(rejectedDate|demandDate|statementDate|receiptDate)\}\}/g,(all,key:string)=>String(d[key]||'').trim()?all:'');
/** A suggested paper's line worded for a woman («المدعى عليه» → «المدعى عليها»), and back. */
export const genderLine = (text: string, gender: Gender) => gender === 'f' ? text.replace(/(لمدعى عليه)(?![\u0621-\u064a])/g, '$1ا') : text.replace(/(لمدعى عليه)ا(?![\u0621-\u064a])/g, '$1');
/**
 * An address as the boss writes it on the claim (23 November 2026): «خيطان - قطعة 5 - شارع 46 - قسيمة 162 - منزل 20 -
 * الدور الأرضي - الرقم الآلي للوحدة 12203841» → «خيطان، قطعة (5)، شارع (46)، قسيمة (162)، منزل (20). الدور الأرضي،
 * الرقم الآلي للوحدة 12203841»: commas, numbers in brackets, «ق/ش/ج/م» written out, the place then the unit after a full
 * stop, and the address's own number left out when the unit's is there. Anything it does not know is kept as written.
 */
export function paperAddress(raw: string): string {
  const parts = String(raw || '').replace(/\s+/g, ' ').split(/\s+[-–/]\s+|\s*[،,]\s*|\s+-(?=\S)|(?<=\S)-\s+/).map(s => s.trim()).filter(s => s && !/^[.\-–]+$/.test(s));
  if (!parts.length) return '';
  const place: string[] = [], unit: string[] = [];
  // Full words first; a one-letter short form only before a space, a dot or a digit («ق 3», «ق2», «ش.»).
  const short = (full: string, letter: string) => `^(?:${full}|${letter}(?=[\\s.\\d]))\\s*\\.?\\s*(.+)$`;
  const word: [RegExp, string, 'place' | 'unit'][] = [
    [new RegExp(short('قطع[ةه]', 'ق')), 'قطعة', 'place'], [new RegExp(short('شارع', 'ش')), 'شارع', 'place'], [new RegExp(short('جاد[ةه]', 'ج')), 'جادة', 'place'],
    [/^قسيم[ةه]\s*\.?\s*(.+)$/, 'قسيمة', 'place'], [new RegExp(short('منزل', 'م')), 'منزل', 'place'], [/^مبنى\s*\.?\s*(.+)$/, 'مبنى', 'place'],
    [/^شق[ةه]\s*\.?\s*(.+)$/, 'شقة', 'unit'], [/^وحد[ةه]\s*\.?\s*(.+)$/, 'وحدة', 'unit'], [/^(?:طابق|الطابق|الدور|دور)\s*\.?\s*(.+)$/, 'الدور', 'unit']];
  let addressNumber = '', unitNumber = '';
  for (const part of parts) {
    const pac = part.match(/^الرقم الآلي (للعنوان|للوحد[ةه])\s*:?\s*(\d+)$/);
    if (pac) { if (/للعنوان/.test(pac[1])) addressNumber = 'الرقم الآلي للعنوان ' + pac[2]; else unitNumber = 'الرقم الآلي للوحدة ' + pac[2]; continue; }
    if (/^(?:الدور|الطابق)\s+الأرضي$/.test(part) || /^(?:طابق|الطابق|الدور)\s*0$/.test(part)) { unit.push('الدور الأرضي'); continue; }
    const hit = word.find(([re]) => re.test(part));
    if (!hit) { (unit.length ? unit : place).push(part); continue; }
    const value = part.match(hit[0])![1].trim();
    if (/^[.\-–]+$/.test(value)) continue;
    (hit[2] === 'unit' ? unit : place).push(/^[\d٠-٩A-Za-zء-ي]{1,6}$/.test(value) && /\d/.test(value) ? `${hit[1]} (${value})` : `${hit[1]} ${value}`);
  }
  if (unitNumber) unit.push(unitNumber); else if (addressNumber) unit.push(addressNumber);
  const where = place.join('، ');
  return [where && where.replace(/\.?$/, '.'), unit.join('، ')].filter(Boolean).join(' ');
}

/**
 * The bundle's documents in the office's own order and words (owner, 3 December 2026, with three of the office's bundles:
 * «see how they are organized in this specific order of information? they want the same in ours»): the service contract
 * with its number and the line's number, the statement with what is owed, the demand letter with its postal list, then the
 * payment order that was refused. The civil ID card and the court-fee receipt are not listed in the office's bundles; they
 * stay on the file, unticked, for the rare bundle that wants them.
 */
export function paperEvidence(d: Pick<DocumentData, 'account' | 'phone' | 'amount' | 'statementDate' | 'demandDate' | 'rejectedDate' | 'orderNumber' | 'receiptDate' | 'defendant'>): Evidence[] {
  const lines = String(d.phone || '').match(/\d{6,}/g) || [];
  const line = lines.length === 1 ? `، الخاص بالرقم (${lines[0]})` : lines.length === 2 ? `، الخاص بالرقمين (${lines[0]})، (${lines[1]})` : lines.length ? `، الخاص بالأرقام ${lines.map(l => '(' + l + ')').join('، ')}` : '';
  const order = String(d.orderNumber || '').trim().replace(/\s*\/\s*/, ' /');
  return [
    { id: 'contract', included: true, date: '', description: `صورة عقد طلب الخدمة${d.account ? ' رقم (' + d.account + ')' : ''}${line}.`, pages: 2 },
    { id: 'statement', included: true, date: d.statementDate, description: `صورة كشف حساب المشترك${line}، موضح به المبالغ المترصدة في ذمة المدعى عليه${d.amount ? '، والمقدرة بمبلغ ' + d.amount + ' د.ك' : ''}.`, pages: 1 },
    { id: 'demand', included: true, date: d.demandDate, description: 'صورة كتاب التكليف بالوفاء، مرفق به كشف البعثية البريدية المرسلة.', pages: 2 },
    { id: 'order', included: true, date: d.rejectedDate, description: `صورة أمر الأداء${order ? ' رقم (' + order + ')' : ''} والذي قضي فيه بالرفض.`, pages: 1 },
    { id: 'civil', included: false, date: '', description: `صورة البطاقة المدنية للمدعى عليه ${d.defendant}.`, pages: 1 },
    { id: 'receipt', included: false, date: d.receiptDate, description: 'صورة إيصال سداد الرسوم القضائية عن طلب أمر الأداء.', pages: 1 },
  ];
}
const PAPER_IDS = ['contract', 'statement', 'demand', 'order', 'civil', 'receipt'];
/**
 * A file's saved list made into the office's order and words when its paper is made: the standard documents are written
 * afresh from the file (their page counts kept), the four the office lists are in, the civil ID card and the receipt are
 * out; anything added by hand to the file keeps its place after them, as it was.
 */
export function inPaperOrder(d: DocumentData): Evidence[] {
  const saved = Array.isArray(d.evidence) ? d.evidence : [];
  const pages = new Map(saved.filter(e => PAPER_IDS.includes(e.id)).map(e => [e.id, e.pages]));
  return [...paperEvidence(d).map(e => ({ ...e, pages: pages.get(e.id) ?? e.pages })), ...saved.filter(e => !PAPER_IDS.includes(e.id))];
}

// Money as the office's papers write it, and typists' initials out: see the notes above their use in document-tools.ts.
export const kdDash=(v:string)=>{const m=String(v||'').trim().match(/^(\d+)(?:[.٫](\d{1,3}))?$/);return m?(m[2]&&Number(m[2])?m[2].padEnd(3,'0')+'/'+m[1]:m[1]):String(v||'')};
export const paperText=(t:string)=>t.replace(/(^|[^\u0621-\u064A])[\u0621-\u064A]\.[\u0621-\u064A]\/[\u0621-\u064A](?![\u0621-\u064A])/g,'$1')
 .replace(/(?<![\d.])(\d+)[.٫](\d{1,3})(?![\d.])(?=\s*(?:د\s*\.?\s*ك|دينار))/g,(_,d:string,f:string)=>Number(f)?f.padEnd(3,'0')+'/'+d:d);
