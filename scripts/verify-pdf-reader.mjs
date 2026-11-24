import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {createWorker} from 'tesseract.js';

const compile=(file,replacements={})=>{
 let code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [from,to] of Object.entries(replacements))code=code.replaceAll(from,to);
 return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
};
const fieldsURL=compile('lib/document-fields.ts',{"'./kuwait-areas.ts'":"'"+compile('lib/kuwait-areas.ts')+"'"});
const {extractFields,extractionSummary,parseDocumentDate,assessText,amountInWords}=await import(fieldsURL);
const {readPDFPages}=await import(compile('lib/pdf-reader.ts',{'./document-fields':fieldsURL,'./asset-url':compile('lib/asset-url.ts'),"'./stamp-ink'":"'"+compile('lib/stamp-ink.ts')+"'"}));
assert.equal(parseDocumentDate('٠٨/١٢/٢٠٢٤'),'2024-12-08');
assert.equal(parseDocumentDate('2024/12/8'),'2024-12-08');
assert.equal(parseDocumentDate('14 OCT 2025'),'2025-10-14');
assert.equal(parseDocumentDate('31/02/2025'),'');
// «أداء» misread on a real order (the number and year read right): the order number is still found.
assert.equal(extractFields('باسم حضرة صاحب السمو أمير دولة الكويت\n\nأمر shal رقم 563705/ 2024\n\nنحن قاضي محكمة العاصمة الجزئية','x.pdf').orderNumber,'563705/2024');
assert.equal(parseDocumentDate('14 OCT 5'),'');
assert.equal(assessText('a1 , .. abc $$$ '.repeat(30)).usable,false);
assert.equal(extractionSummary(extractFields('a1 , .. abc $$$ '.repeat(30))).status,'failed');
assert.equal(extractFields('أمر أداء رقم 2026 / 12345').orderNumber,'12345/2026');
const other=extractFields('مقدمه: شركة الاختبار\nضد: محمد سالم أحمد\nالجنسية: الكويت الرقم المدني: 290010100123\nمبلغ: ٢٣٤.٥٦٧ د.ك\nأمر أداء رقم ١٢٣٤٥ / ٢٠٢٦','مرفقات كود 321.pdf');
assert.equal(other.company,'شركة الاختبار');assert.equal(other.defendant,'محمد سالم أحمد');assert.equal(other.amount,'234.567');assert.equal(other.code,'321');assert.equal(other.rejectedDate,'');
assert.equal(extractFields('ملف ليس له رقم').code,'');
assert.equal(extractFields('مبلغ: 1,770.254 د.ك').amount,'1770.254');
assert.equal(extractFields('مبلغ: 770,254 د.ك').amount,'770.254');
assert.equal(amountInWords('770.254'),'سبعمائة وسبعون ديناراً كويتياً ومائتان وأربعة وخمسون فلساً');
// The counted noun follows the last part of the number (court papers print this text).
for(const [n,w] of [['1','دينار كويتي واحد'],['2','ديناران كويتيان'],['5','خمسة دنانير كويتية'],['12','اثنا عشر ديناراً كويتياً'],['100','مائة دينار كويتي'],['200','مائتا دينار كويتي'],['205','مائتان وخمسة دنانير كويتية'],
 ['1000','ألف دينار كويتي'],['2000','ألفا دينار كويتي'],['3000','ثلاثة آلاف دينار كويتي'],['15000','خمسة عشر ألف دينار كويتي'],['1200','ألف ومائتا دينار كويتي'],
 ['1004.61','ألف وأربعة دنانير كويتية وستمائة وعشرة فلوس'],['177.8','مائة وسبعة وسبعون ديناراً كويتياً وثمانمائة فلس'],['0.002','فلسان'],['3000000','ثلاثة ملايين دينار كويتي']])
 assert.equal(amountInWords(n),w,n);
const cancelled=new AbortController();cancelled.abort();
await assert.rejects(()=>readPDFPages({numPages:1},()=>{},()=>{},()=>{},cancelled.signal),e=>e.name==='AbortError');
for(const name of ['jbig2.wasm','jbig2_nowasm_fallback.js','openjpeg.wasm'])assert.ok(fs.statSync('public/ocr/pdfjs/wasm/'+name).size>0);
// A scanned payment-order bundle (synthetic): one copy of the amount loses its digits, the order number loses its slash,
// the receipt's second date loses a digit under its underline, the receipt number's zero reads as O, and the debtor's
// name picks up stray Latin letters in one copy.
{const scan=['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاختبار للاتصالات','ضد: خالد سالم aml pl الجنسية : الكويت الرقم المدنى: 290010100123',
 'يدين الطالب المقدم ضده بمبلغ: 0 دك بموجب كشف حساب رقم 1234567890','مبلغ: 512.25 د.ك فقط','أمر أداء رقم 20259612345','نأمر المقدم ضده : خالد سالم عبدالله','مبلغ : 512.25 د.ك فقط',
 'الصفحة 2','2026/2025','FO123456','251234567','25612345','2025-04-23','12.806','512.250 دك','رسوم قضائية','2025-04-3','14:37:01'].join('\n');
 const f=extractFields(scan,'order.pdf');
 assert.equal(Number(f.amount),512.25,'The amount most copies agree on, not a copy that lost its digits');
 assert.equal(f.orderNumber,'612345/2025','An order number read without its slash');
 assert.equal(f.receiptFee,'12.806','The fee is the smaller sum on the receipt');
 assert.equal(f.receiptDate,'2025-04-23','A fully written receipt date wins over one that lost a digit');
 assert.equal(f.receiptNumber,'F0123456','A receipt number whose zero was read as O');
 assert.equal(f.defendant,'خالد سالم عبدالله','A clean copy of the name replaces one with stray letters');
 assert.equal(f.account,'1234567890','The statement number');
 const noSlash=extractFields(scan.replace('أمر أداء رقم 20259612345','أمر أداء رقم'),'order.pdf');
 assert.equal(noSlash.orderNumber,'612345/2025','The order number from the receipt\'s case number');}
// The creditor through the scan's slips (owner, 14 November 2026: left empty on a clear order): a stray dot after «مقدمه:»,
// a space inside «شركة», and the order's own line «بأن يؤدي الى» without the hamza when the first line is lost.
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','ضد: اماني سعدي عواد الشمري الجنسية: السعودية الرقم المدني: 296091701464','و موطنه: ol gall - تيماء - ق 7 - ش 1 - م 196 - الرقم الالي للعنوان: 14441421','يدين الطالب المقدم ضده بمبلغ: 806.658 د.ك'].join('\n'),'250256370.pdf');
 assert.equal(f.address,'الجهراء - تيماء - ق 7 - ش 1 - م 196 - الرقم الآلي للعنوان: 14441421','The governorate read as Latin junk comes back from its area');}
{const {withGovernorate}=await import('../lib/kuwait-areas.ts');
 assert.equal(withGovernorate('الفراونيــه - خيطان - ق 8 - ش 70'),'الفروانية - خيطان - ق 8 - ش 70','A governorate read by the scan is written in its proper form');
 assert.equal(withGovernorate('حولـــي - السالمية - ق 2'),'حولي - السالمية - ق 2');
 assert.equal(withGovernorate('العاصمه - القبلة - ق 14'),'العاصمة - القبلة - ق 14');
 assert.equal(withGovernorate('السالمية - ق 2 - ش سالم المبارك'),'حولي - السالمية - ق 2 - ش سالم المبارك','No governorate at all: it comes from the area');
 assert.equal(withGovernorate('xx yy - منطقة غير معروفة - ق 1'),'xx yy - منطقة غير معروفة - ق 1','An unknown area changes nothing');
 assert.equal(withGovernorate('ol gall - صباح الأحمد - ق 3'),'الأحمدي - صباح الأحمد - ق 3');
 assert.equal(withGovernorate('الاحصدي - صباح الاحمد السكنيه - ق 1 - ش 120 - م 86'),'الأحمدي - صباح الاحمد السكنيه - ق 1 - ش 120 - م 86','A governorate misread by a letter is put right from its area');
 assert.equal(withGovernorate('الجهـــراء - تيماء - ق 7'),'الجهراء - تيماء - ق 7','A governorate read right stays, without the stretching');
 assert.equal(withGovernorate('العديلية - ق 3 - ش 31'),'العاصمة - العديلية - ق 3 - ش 31');
 assert.equal(withGovernorate('السالمي - خيطان - ق 8'),'السالمي - خيطان - ق 8','Far from the governorate of its area: left as read');
 assert.equal(withGovernorate('مدينة سعد العبدالله - ق 1 - ش 103'),'الجهراء - مدينة سعد العبدالله - ق 1 - ش 103');
 assert.equal(withGovernorate('عبدالله مبارك الصباح - قطعة 4'),'الفروانية - عبدالله مبارك الصباح - قطعة 4');}
// 14 November 2026: the debtor's address found whatever the scan does to its label or line order, the creditor's own
// address never taken for it, and written as the order spells it («سلوى», «الأندلس»); every subscription line of the
// statement table read for the claim («الخاص بخط الاشتراك رقم (…)»).
{const order=(line,before='')=>['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاختبار','و موطنه:حولي - السالمية - ق 2 - ش سالم المب - الرقم الالي للعنوان: .,',before,
   'ضد: سالم أحمد علي الجنسية : الكويت الرقم المدنى: 290010100123',line,'يدين الطالب المقدم ضده بمبلغ: 100.500 د.ك'].filter(Boolean).join('\n');
 const want='حولي - سلوى - ق 4 - ش 4 - م 259';
 for(const line of ['و موطنه: حولـــي - سلوى - ق 4 - ش 4 - م 259 -','و موطنه حولي - سلوى - ق 4 - ش 4 - م 259 -','و موطنة : حولي - سلوى - ق 4 - ش 4 - م 259','و مرطنه: Jol - سلوى - ق 4 - ش 4 - م 259 -'])
  assert.equal(extractFields(order(line),'x.pdf').address,want,`Address from «${line}»`);
 assert.equal(extractFields(order('','و موطنه: حولي - سلوى - ق 4 - ش 4 - م 259 -'),'x.pdf').address,want,'The address line read before «ضد»');
 assert.equal(extractFields(order('و موطنه: الفروانية - الأندلس - ق 6 - ش 5 - م 219'),'x.pdf').address,'الفروانية - الأندلس - ق 6 - ش 5 - م 219','Spelled as written');
 const table=['الصفحة 4','كشف حساب لمشترك خارج الخدمة','رقم الاشتراك المبالغ المستحقة تاريخ الفاتورة المبالغ المسددة الرصيد','50000001 100.250 2025/2/2 0 100.250','50000002 0.250 2025/3/2 0 0.250','50000001 1 2025/4/2 0 1','0','اجمالى المستحق 101.5 0 101.5'];
 assert.equal(extractFields(order('')+'\n'+table.join('\n'),'x.pdf').phone,'50000001، 50000002','Each line of the table once');
 const column=['الصفحة 4','كشف حساب لمشترك خارج الخدمة','رقم العقد','رقم الاشتراك','','50000003','','51000004','','290010100123','اجمالى المستحق'];
 assert.equal(extractFields(order('')+'\n'+column.join('\n'),'x.pdf').phone,'50000003، 51000004','The table read as a column');
 // A row read the other way round, its line number last (15 November 2026); the address's unit number above the table is not taken.
 const reversed=['الصفحة 4','كشف حساب لمشترك خارج الخدمة','90000001 الرقم الآلي للوحدة 12000000','رقم الاشتراك المبالغ المستحقة تاريخ الفاتورة المبالغ المسددة الرصيد','B 852.6 [ 0 202/1 852.6 51000005','0','i; - -','اجمالى المستحق 852.6 0 | 852.6','290010100123'];
 assert.equal(extractFields(order('')+'\n'+reversed.join('\n'),'x.pdf').phone,'51000005','The line number at the end of its row');}
// The receipt number underlined (stuck «_», a space, E for F) and the debtor's name cut short on the order but whole on the receipt.
for(const [receiptNo,want] of [['F0939577_','F0939577'],['F 0939577','F0939577'],['E0939577','F0939577'],['FO939577','F0939577']]){
 const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','ضد: ابراهيم محمد عبدالقادر الحاج','الجنسية: الكويت الرقم المدني: 273122700105','مبلغ: 911.170 د.ك',
  'الصفحة 2','2025/2024',receiptNo,'250255690','25504467','2025-01-20','المحكمة الكلية','جدول المحكمة الكلية - العاصمة','شركة الاتصالات الكويتية','ابراهيم محمد عبدالقادر الحاج محمد','22.780','911.170','رسوم قضائية','2025-01-20','16:13:07'].join('\n'),'250255690.pdf');
 assert.equal(f.receiptNumber,want,'receipt number from «'+receiptNo+'»');
 assert.equal(f.defendant,'ابراهيم محمد عبدالقادر الحاج محمد','The whole name from the receipt');}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','ضد: سالم احمد علي','الصفحة 2','F0939577','شركة الاتصالات الكويتية','خالد يوسف فهد'].join('\n'),'x.pdf');
 assert.equal(f.defendant,'سالم احمد علي','Another name on the receipt never replaces the debtor');}
// «بعثة» read as Latin junk on two real orders (252106630, 252104030): the notice date is still found.
for(const junk of ['King','ay','بعثة'])assert.equal(extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','ضد: سالم احمد علي',
 'لذلك فقد قام الطالب بتكليفه بضرورة الوفاء له بالمبلغ المذكور و ذلك بموجب',`كتاب مسجل / ${junk} بريدية فى تاريخ : 21-05-2025 و بما أنه بالرغم من فوات المهلة`].join('\n'),'x.pdf').demandDate,'2025-05-21','notice date after «'+junk+' بريدية»');
{const {nationalityPhrase}=await import(fieldsURL);
 for(const [raw,want] of [['كويتي الجنسية','كويتي الجنسية'],['مصر','مصري الجنسية'],['الفلبين','فلبيني الجنسية'],['السعودية','سعودي الجنسية'],['ايران','إيراني الجنسية'],['الاردن','أردني الجنسية'],
  ['المقيمين بصورة غير قانونية','من المقيمين بصورة غير قانونية'],['غير محدد الجنسية','غير محدد الجنسية'],['yma',''],['',''],['هندي','هندي الجنسية']])assert.equal(nationalityPhrase(raw),want,'nationality «'+raw+'»');}
for(const [first,last] of [['مقدمه: . شركة الاتصالات الكويتية',''],['مقدمه: شر كة الاتصالات الكويتية',''],['مقدمه: ...','بأن يؤدي الى : شركة الاتصالات الكويتية'],['مقدمه:','بأن يؤدى إلى شر كة الاتصالات الكويتية']]){
 const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء',first,'ضد: حاتم حسيني الجنسية: الهند الرقم المدني: 291070501516','يدين الطالب المقدم ضده بمبلغ: 932.279 د.ك',last,'مبلغ: 932.279 د.ك فقط'].join('\n'),'250256450.pdf');
 assert.equal(f.company,'شركة الاتصالات الكويتية',`creditor read through «${first}» / «${last}»`);}
console.log('Passed: localized labels, Arabic digits, date formats, invalid dates, empty/garbled text, filename code, cancellation, decoder assets, scanned payment orders (voted amount, order number, receipt fee, date and number, clean debtor name, statement number).');

const source=process.argv[2];
if(source){
 const req=createRequire(import.meta.url),pdfreq=createRequire(req.resolve('pdfjs-dist/package.json'));
 // Use the same native canvas version as PDF.js internally.
 const {createCanvas,DOMMatrix,ImageData,Path2D}=pdfreq('@napi-rs/canvas');
 Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const task=pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(source)),wasmUrl:path.resolve('public/ocr/pdfjs/wasm')+'/',stopAtErrors:true});
 const pdf=await task.promise;
 const pages=await readPDFPages(pdf,()=>createCanvas(1,1),async()=>{
  const worker=await createWorker(['ara','eng'],1,{langPath:path.resolve('public/ocr'),cachePath:'/tmp/mawatheeq-ocr'});
  return {...worker,recognize:(canvas,options)=>worker.recognize(canvas.toBuffer('image/png'),options)};
 },(p,message)=>console.log(Math.round(p),message),new AbortController().signal);
 await task.destroy();
 const text=pages.filter(p=>!p.warning).map(p=>`الصفحة ${p.page}\n${p.text}`).join('\n\n');
 const fields=extractFields(text,path.basename(source));
 fs.mkdirSync('/tmp/mawatheeq-ocr',{recursive:true});
 fs.writeFileSync('/tmp/mawatheeq-ocr/verified-pipeline.json',JSON.stringify({pages,fields,summary:extractionSummary(fields)},null,2));
 console.log(JSON.stringify({pages:pages.length,warnings:pages.filter(p=>p.warning).map(p=>p.page),fields,summary:extractionSummary(fields)},null,2));
}
