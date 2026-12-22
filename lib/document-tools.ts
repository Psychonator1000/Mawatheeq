import {formatDate,todayISO} from './domain';
import {getWordTemplate} from './client-api';
import {genderLine,genderWords,handwrittenBlanks,nationalityPhrase,paperAddress,partyGender,partyNames,withAllParties,inPaperOrder,paperEvidence,withoutMissingDates,type CollectionParty,type DocumentData,type Evidence} from './document-fields';
export {blankDocument,extractFields,extractionSummary,normalizeDigits,amountInWords} from './document-fields';
export type {DocumentData,Evidence} from './document-fields';
export {extractPDF} from './pdf-reader';
export type {PDFPageText} from './pdf-reader';
export function suggestedEvidence(d:DocumentData):Evidence[]{const g=partyGender(d.defendantGender,d.defendant);return paperEvidence(d).map(e=>({...e,included:false,description:genderLine(e.description,g)}));}
// Two rules for every paper made here (owner, 3 December 2026):
// - no typist's initials such as «ص.ع/م», ever («remove these letters man. just never add them ever anywhere»);
// - money as the office's own papers write it (owner: «people want a dash instead of a dot in money numbers», then three
//   of the office's bundles): fils, a slash, then dinars, the fils always three digits: 500/678 د.ك for 678.5, 996/1201
//   for 1201.996, whole dinars plain (31 د.ك). Only an amount next to «د.ك» or «دينار», or a money field, is changed; a
//   contract number written with a dot (1.34641772) is not money and stays as it is.
export const kdDash=(v:string)=>{const m=String(v||'').trim().match(/^(\d+)(?:[.٫](\d{1,3}))?$/);return m?(m[2]&&Number(m[2])?m[2].padEnd(3,'0')+'/'+m[1]:m[1]):String(v||'')};
export const paperText=(t:string)=>t.replace(/(^|[^\u0621-\u064A])[\u0621-\u064A]\.[\u0621-\u064A]\/[\u0621-\u064A](?![\u0621-\u064A])/g,'$1')
 .replace(/(?<![\d.])(\d+)[.٫](\d{1,3})(?![\d.])(?=\s*(?:د\s*\.?\s*ك|دينار))/g,(_,d:string,f:string)=>Number(f)?f.padEnd(3,'0')+'/'+d:d);
export async function generateWord(kind:'claim'|'bundle',data:DocumentData&{plaintiffs?:CollectionParty[];defendants?:CollectionParty[]}):Promise<Blob>{const d:DocumentData=withAllParties(data);const PizZip=(await import('pizzip')).default;const base64=await getWordTemplate(kind);const zip=new PizZip(base64,{base64:true});const xml=zip.file('word/document.xml')!.asText();const parser=new DOMParser();const dom=parser.parseFromString(xml,'application/xml');const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';const fields:Record<string,string>={};for(const [k,v]of Object.entries(d)){if(typeof v==='string')fields[k]=k.toLowerCase().includes('date')?formatDate(v):v||'................'}Object.assign(fields,handwrittenBlanks(d,todayISO().slice(0,4)));;fields.nationality=nationalityPhrase(d.nationality)||'................';if(kind==='bundle'&&fields.hearingDate)fields.hearingDate=String(fields.hearingDate).replace(/(^|\/)0(?=\d)/g,'$1');for(const k of ['amount','receiptFee','orderFee','promissoryAmount','overdueAmount','installment','installmentsTotal'])if(/^\d+(?:[.٫]\d{1,3})?$/.test(String(d[k]||'').trim()))fields[k]=kdDash(String(d[k]));
 // The opposite party's «السيد/السيدة» and the words that follow it (owner, 23 November 2026: «Mr and Mrs is a must»).
 const gender=partyGender(data.defendantGender,data.defendant);Object.assign(fields,genderWords(gender,partyNames(data.defendant,data.defendants).length>1));
 fields.nationality=nationalityPhrase(d.nationality,gender)||'................';
 // The address as the boss writes it, on one line with its second part (his claim, 23 November 2026).
 fields.fullAddress=[paperAddress(d.address),String(d.address2||'').trim()].filter(Boolean).join(' ')||'................';
 // His claim leaves the hearing's day, date and circuit as plain blanks of these widths, without the date's slashes.
 if(kind==='claim'){const blank=handwrittenBlanks(d,'');if(blank.hearingDay)fields.hearingDay=' '.repeat(10);if(blank.hearingDate)fields.hearingDate=' '.repeat(23);if(blank.hearingCircuit)fields.hearingCircuit=' '.repeat(6);}
 const docs=(kind==='bundle'?inPaperOrder(d):d.evidence).filter(e=>e.included);fields.documentCount=String(docs.length);fields.pageCount=String(docs.reduce((n,e)=>n+Number(e.pages),0));if(kind==='bundle'){const table=dom.getElementsByTagNameNS(ns,'tbl')[1];const rows=table.getElementsByTagNameNS(ns,'tr');const proto=rows[1].cloneNode(true);rows[1].remove();docs.forEach((e,i)=>{const row=proto.cloneNode(true) as Element;let description=e.description;for(const id of [d.civilId,d.receiptNumber,d.orderAuto])if(id)description=description.split(id).join('');const r={index:String(i+1),date:e.date?formatDate(e.date).replace(/(^|\/)0(?=\d)/g,'$1'):'-----------',description:genderLine(description,gender).replace(/\(\s*\)/g,'').replace(/رقم\s*[,،.]/g,'').trim(),pages:String(e.pages)};for(const text of Array.from(row.getElementsByTagNameNS(ns,'t')))text.textContent=(text.textContent||'').replace(/\{\{(\w+)\}\}/g,(_,key)=>r[key as keyof typeof r]||'');table.appendChild(row)})}
 // The company's own address has a line of its own, left out when the file has none.
 if(!String(d.companyAddress||'').trim())for(const p of Array.from(dom.getElementsByTagNameNS(ns,'p')))if((p.textContent||'').includes('{{companyAddress}}'))p.remove();
 // The company's civil and commercial register numbers: each only when the file has it, and no line of dots when it has
 // neither (the boss, 21 December 2026: numbers and dates not given are not printed).
 {const has=(v:unknown)=>/[1-9]/.test(String(v||'')),line=[has(d.companyCivil)&&'الرقم المدني للجهة: {{companyCivil}}',has(d.companyRegister)&&'رقم السجل التجاري: {{companyRegister}}'].filter(Boolean).join(' ');
  if(!has(d.companyCivil)||!has(d.companyRegister))for(const p of Array.from(dom.getElementsByTagNameNS(ns,'p'))){
   if(p.getElementsByTagNameNS(ns,'p').length||!(p.textContent||'').includes('{{companyCivil}}'))continue;
   const texts=Array.from(p.getElementsByTagNameNS(ns,'t'));
   if(!line&&!p.getElementsByTagNameNS(ns,'drawing').length&&!p.getElementsByTagNameNS(ns,'pict').length)p.remove();
   else texts.forEach((t,i)=>{t.textContent=i?'':line});}}
 // A date the file does not have is left out with its «بتاريخ», not printed as a blank line (owner, 7 December 2026:
 // «if there is a date then type it and if there is not then don't bother typing the line of the date»).
 for(const text of Array.from(dom.getElementsByTagNameNS(ns,'t')))text.textContent=withoutMissingDates(text.textContent||'',d);
 for(const text of Array.from(dom.getElementsByTagNameNS(ns,'t')))text.textContent=paperText((text.textContent||'').replace(/\{\{(\w+)\}\}/g,(_,key)=>fields[key]||'................'));zip.file('word/document.xml',new XMLSerializer().serializeToString(dom));return zip.generate({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',compression:'DEFLATE'});}
