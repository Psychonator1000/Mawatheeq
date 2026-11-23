import {formatDate,todayISO} from './domain';
import {getWordTemplate} from './client-api';
import {genderLine,genderWords,handwrittenBlanks,nationalityPhrase,paperAddress,partyGender,partyNames,withAllParties,type CollectionParty,type DocumentData,type Evidence} from './document-fields';
export {blankDocument,extractFields,extractionSummary,normalizeDigits,amountInWords} from './document-fields';
export type {DocumentData,Evidence} from './document-fields';
export {extractPDF} from './pdf-reader';
export type {PDFPageText} from './pdf-reader';
export function suggestedEvidence(d:DocumentData):Evidence[]{const g=partyGender(d.defendantGender,d.defendant);return ([
 {id:'statement',included:false,date:d.statementDate,description:`صورة كشف حساب المشترك${d.account?' رقم ('+d.account+')':''}${d.amount?'، بإجمالي مديونية قدرها '+d.amount+' د.ك':''}.`,pages:1},
 {id:'contract',included:false,date:'',description:'صورة عقد طلب الخدمة المذيل بتوقيع المدعى عليه وشروطه العامة.',pages:2},
 {id:'demand',included:false,date:d.demandDate,description:'صورة كتاب التكليف بالوفاء، مرفقاً به صورة كشف البعثية البريدية.',pages:2},
 {id:'civil',included:false,date:'',description:`صورة البطاقة المدنية للمدعى عليه ${d.defendant}.`,pages:1},
 {id:'order',included:false,date:d.rejectedDate,description:`صورة طلب استصدار أمر الأداء ${d.court}، والمؤشر عليه بالرفض${d.rejectedDate?' بتاريخ '+formatDate(d.rejectedDate):''}.`,pages:1},
 {id:'receipt',included:false,date:d.receiptDate,description:'صورة إيصال سداد الرسوم القضائية عن طلب أمر الأداء.',pages:1}] as Evidence[]).map(e=>({...e,description:genderLine(e.description,g)}));}
export async function generateWord(kind:'claim'|'bundle',data:DocumentData&{plaintiffs?:CollectionParty[];defendants?:CollectionParty[]}):Promise<Blob>{const d:DocumentData=withAllParties(data);const PizZip=(await import('pizzip')).default;const base64=await getWordTemplate(kind);const zip=new PizZip(base64,{base64:true});const xml=zip.file('word/document.xml')!.asText();const parser=new DOMParser();const dom=parser.parseFromString(xml,'application/xml');const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';const fields:Record<string,string>={};for(const [k,v]of Object.entries(d)){if(typeof v==='string')fields[k]=k.toLowerCase().includes('date')?formatDate(v):v||'................'}Object.assign(fields,handwrittenBlanks(d,todayISO().slice(0,4)));;fields.nationality=nationalityPhrase(d.nationality)||'................';
 // The opposite party's «السيد/السيدة» and the words that follow it (owner, 23 November 2026: «Mr and Mrs is a must»).
 const gender=partyGender(data.defendantGender,data.defendant);Object.assign(fields,genderWords(gender,partyNames(data.defendant,data.defendants).length>1));
 fields.nationality=nationalityPhrase(d.nationality,gender)||'................';
 // The address as the boss writes it, on one line with its second part (his claim, 23 November 2026).
 fields.fullAddress=[paperAddress(d.address),String(d.address2||'').trim()].filter(Boolean).join(' ')||'................';
 // His claim leaves the hearing's day, date and circuit as plain blanks of these widths, without the date's slashes.
 if(kind==='claim'){const blank=handwrittenBlanks(d,'');if(blank.hearingDay)fields.hearingDay=' '.repeat(10);if(blank.hearingDate)fields.hearingDate=' '.repeat(23);if(blank.hearingCircuit)fields.hearingCircuit=' '.repeat(6);}
 const docs=d.evidence.filter(e=>e.included);fields.documentCount=String(docs.length);fields.pageCount=String(docs.reduce((n,e)=>n+Number(e.pages),0));if(kind==='bundle'){const table=dom.getElementsByTagNameNS(ns,'tbl')[1];const rows=table.getElementsByTagNameNS(ns,'tr');const proto=rows[1].cloneNode(true);rows[1].remove();docs.forEach((e,i)=>{const row=proto.cloneNode(true) as Element;let description=e.description;for(const id of [d.civilId,d.receiptNumber,d.orderNumber,d.orderAuto])if(id)description=description.split(id).join('');const r={index:String(i+1),date:formatDate(e.date),description:genderLine(description,gender).replace(/\(\s*\)/g,'').replace(/رقم\s*[,،.]/g,'').trim(),pages:String(e.pages)};for(const text of Array.from(row.getElementsByTagNameNS(ns,'t')))text.textContent=(text.textContent||'').replace(/\{\{(\w+)\}\}/g,(_,key)=>r[key as keyof typeof r]||'');table.appendChild(row)})}
 // The company's own address has a line of its own, left out when the file has none.
 if(!String(d.companyAddress||'').trim())for(const p of Array.from(dom.getElementsByTagNameNS(ns,'p')))if((p.textContent||'').includes('{{companyAddress}}'))p.remove();
 for(const text of Array.from(dom.getElementsByTagNameNS(ns,'t')))text.textContent=(text.textContent||'').replace(/\{\{(\w+)\}\}/g,(_,key)=>fields[key]||'................');zip.file('word/document.xml',new XMLSerializer().serializeToString(dom));return zip.generate({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',compression:'DEFLATE'});}
