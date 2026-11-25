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
// The lessons of 25 November 2026 (twenty collection files read short or wrong from their orders), each on made-up papers.
{const {nationKey,plainNationality,civilIdNationality,statementNationality}=await import(fieldsURL);
 const order=(...lines)=>['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية',...lines].join('\n');
 // Labels garbled around the debtor's name: the clean copy of the same name, never the label under «الطرف الثانى».
 {const f=extractFields([order('ضد: سالم احمد AY الكندري الجنسية: الكويت الرقم المدني: 290010100123','نأمر المقدم Dads سالم احمد علي الكندري','بأن يؤدى إلى : شركة الاتصالات الكويتية'),
  'الصفحة 2','الطرف الأول','الطرف الثانى','المبلغ','قيمة الدعوى'].join('\n'),'x.pdf');
  assert.equal(f.defendant,'سالم احمد علي الكندري','A garbled «نأمر المقدم ضده» still gives the clean name');}
 {const f=extractFields([order('ضد: سالم احمد FF الكندري الجنسية: الكويت'),'الصفحة 2','كشف حساب لمشترك','| اسم المشترك سالم احمد علي الكندري FT','رقم العقد | 1.3123456'].join('\n'),'x.pdf');
  assert.equal(f.defendant,'سالم احمد علي الكندري','«اسم المشترك» with Latin at its end');}
 {const f=extractFields([order('ضد: سالم احمد AY الكندري'),'الصفحة 2','الطرف الأول','الطرف الثانى','المبلغ'].join('\n'),'x.pdf');
  assert.notEqual(f.defendant,'المبلغ','A label is never a name');}
 // Nationality however the scan writes it; order against statement; the card's own word, never a lawyer's.
 for(const [raw,want] of [['الكويثت','كويتي الجنسية'],['مصر ي','مصر'],['مصرى','مصر'],['Kuwait','كويتي الجنسية'],['الأردن','الأردن'],['المقيمين بصورة غير قانونية','المقيمين بصورة غير قانونية']])
  assert.equal(plainNationality(raw),want,raw);
 assert.equal(nationKey('yma'),'');
 assert.equal(extractFields(order('ضد: سالم احمد علي الجنسية : الكويثت الرقم المدني: 290010100123'),'x.pdf').nationality,'كويتي الجنسية');
 const conflict=[order('ضد: سالم احمد علي . الجنسية : البحرين الرقم المدني 290010100123'),'الصفحة 2','كشف حساب لمشترك خارج الخدمة','رقم العقد 1.31234','| الجنسيه Kuwait'].join('\n');
 assert.equal(statementNationality(conflict),'KWT');
 assert.equal(extractFields(conflict,'x.pdf').nationality,'','Order and statement disagree: the card decides');
 assert.equal(extractFields(conflict,'x.pdf').account,'1.31234','A five-decimal account');
 assert.equal(civilIdNationality('الاسم\nالجنسية الجنس\nالشارع 4 كويتي ذكر'),'كويتي الجنسية');
 assert.equal(civilIdNationality('المحامي / سالم احمد ؛ كويتي الجنسية ؛ الرقم المدني 290010100123\nالجنسية : الجنس'),'');
 // The demand letter's fuller address only when it is the order's own place; scan brackets dropped.
 const withLetter=(orderLine,letterLine)=>extractFields([order('ضد: سالم احمد علي الجنسية: الكويت',orderLine),'الصفحة 3','كتاب التكليف بالوفاء','حيث انكم مدينون',letterLine].join('\n'),'x.pdf').address;
 assert.equal(withLetter('و موطنه: الفروانية - الفردوس - ق 7 - ش 2 - م 30','] الفردوس - قطعة 7 - شارع 2 - قسيمة 30 - منزل 4'),'الفروانية - الفردوس - قطعة 7 - شارع 2 - قسيمة 30 - منزل 4');
 assert.match(withLetter('و موطنه: الفروانية - الفردوس - ق 7 - ش 2 - م 30','الفردوس - قطعة 7 - شارع 3 - قسيمة 9 - منزل 2'),/ق 7 - ش 2 - م 30/,'A letter to another place leaves the order\'s address');
 // A copy of the amount that lost a digit: the amount written out settles it.
 assert.equal(extractFields(order('ضد: سالم احمد علي','يدين الطالب المقدم ضده بمبلغ: 545.06 د.ك','مبلغ: 645.060 د.ك فقط ستمائة و خمسة و اربعون دينارا و ستون فلسا لا غير','مبلغ: 545.06 د.ك'),'x.pdf').amount,'645.060');
 // The slash of «510372 / 2024» read as a seventh digit.
 assert.equal(extractFields(order('أمر أداء رقم 7510372 2024'),'x.pdf').orderNumber,'510372/2024');
}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي الجنسية: الكويت','و موطنه: الجهراء - النسيم - ق 2 - ش 11 - م 8 - الرقم الآلي للعنوان','11223344'].join('\n'),'x.pdf');
 assert.equal(f.address,'الجهراء - النسيم - ق 2 - ش 11 - م 8 - الرقم الآلي للعنوان: 11223344')}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي الجنسية: الكويت','و موطنه: الجهراء - النسيم - ق 2 - ش 11 - م 8 - الرقم الآلي للعنوان','بأن يؤدى'].join('\n'),'x.pdf');
 assert.equal(f.address,'الجهراء - النسيم - ق 2 - ش 11 - م 8')}
{const {sureSex}=await import(fieldsURL);
 assert.equal(sureSex('m','حنان سالم احمد'),'','A woman\'s name read as a man: the name decides');
 assert.equal(sureSex('m','هدى سالم احمد'),'');
 assert.equal(sureSex('f','عبدالله سالم احمد'),'');
 assert.equal(sureSex('f','نور سالم احمد'),'f','A name given to both keeps the card');
 assert.equal(sureSex('m','نور سالم احمد'),'m');
 assert.equal(sureSex('f','حنان سالم احمد'),'f');assert.equal(sureSex('m','سالم احمد'),'m');}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي','يدين الطالب المقدم ضده بمبلغ: 2 دك بموجب | كشف حساب رقم 1.34541772','الصفحة 2','كشف حساب لمشترك','| رقم العقد CT | 1.34641772','الصفحة 6','رقم الحساب 1346417726 Account No.'].join('\n'),'x.pdf');
 assert.equal(f.account,'1.34641772','A digit misread on the order: the other readings settle the account');}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي','كشف حساب رقم 1.34541772','الصفحة 2','كشف حساب لمشترك','رقم العقد 1.34641772'].join('\n'),'x.pdf');
 assert.equal(f.account,'1.34641772','A tie goes to the statement');}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','ضد: سالم ناصر فهد التحطاني . الجنسية : الكويت','الصفحة 2','F1000002','شركة الاتصالات الكويتية','','سالم ناصر فهد القحطاني','','31.355','الصفحة 3','كشف حساب لمشترك','سالم ناصر فهد القحطاني'].join('\n'),'x.pdf');
 assert.equal(f.defendant,'سالم ناصر فهد القحطاني','A letter misread in the order\'s copy of the name, outvoted');}
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم ناصر فهد القحطاني','الصفحة 2','كشف حساب لمشترك','سالم ناصر فهد القحطان'].join('\n'),'x.pdf');
 assert.equal(f.defendant,'سالم ناصر فهد القحطاني','One other copy never outvotes the order');}
// The other layout of orders: «نأمر بإلزام المقدم ضده:», the amount written out in brackets after the figures.
{const f=extractFields(['الصفحة 1','طلب استصدار أمر أداء','مقدمه: شركة الاتصالات الكويتية','صضد','السيد/سالم فهد ناصر خبرالله رقم مدنى: 290010100123',
 'ضده بموجب كشف حساب رقم 1.17703333 بقيمة 600.952 د.ك (ستمائة دينار كويتي وتسعمائة واثنان','وخمسون فلسا)','الشركة « بمبلغ 900.952د.ك',
 'نأمر بإلزام المقدم ضده: سالم فهد ناصر خيراله . أن يؤدي','اسم المشترك سالم sles طه pd الله'].join('\n'),'x.pdf');
 assert.equal(f.defendant,'سالم فهد ناصر خيرالله');assert.equal(f.amount,'600.952');}
assert.equal(extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي','و موطنه: الجهراء - النهضة - ق 2 - ش 210 - م 40','الصفحة 3','حيث انكم مدينون','الجهراء - = النهضة قطعة 2 - شارع 210 - قسيمة 40 - منزل 1'].join('\n'),'x.pdf').address,'الجهراء - النهضة - قطعة 2 - شارع 210 - قسيمة 40 - منزل 1');
assert.equal(extractFields(['الصفحة 1','باسم حضرة صاحب السمو أمير دولة الكويت','أمر ell رقم 534567 2024/7','طلب استصدار أمر أداء'].join('\n'),'x.pdf').orderNumber,'534567/2024');
{const f=extractFields(['الصفحة 1','باسم حضرة صاحب السمو أمير دولة الكويت','2025 / 512345 أداء رقم','طلب استصدار أمر أداء','ضد: سالم احمد علي','و موطنه: الأحمدي - الرقة - ق 2 - ش 3 - م 40 - الرقم الالي للعنوان: 12345698,','الصفحة 2','رقم الايصال','F1000001','26512345 المحكمة الكلية','الصفحة 5','الرقم الآلي للوحدة 12345678','الرقم الألي للوحدة 12345678'].join('\n'),'x.pdf');
 assert.equal(f.orderNumber,'512345/2026','The receipt\'s year for the same number');assert.match(f.address,/12345678$/,'The address number outvoted');}
{const {civilIdAddressNumber,withCardAddressNumber}=await import(fieldsURL);
 const card='IDKWTA100000001290010100123<<<\n9001011M2908063KWT12345678<<<7\n9001011M2908063KVT12345678<<<7';
 assert.equal(civilIdAddressNumber(card),'12345678');
 assert.equal(withCardAddressNumber('الأحمدي - الرقة - ق 1 - الرقم الآلي للعنوان: 12345698',civilIdAddressNumber(card)),'الأحمدي - الرقة - ق 1 - الرقم الآلي للعنوان: 12345678');
 assert.equal(withCardAddressNumber('الأحمدي - الرقة - ق 1 - الرقم الآلي للعنوان: 23456789','12345678'),'الأحمدي - الرقة - ق 1 - الرقم الآلي للعنوان: 23456789','Another address stays');}
assert.equal(extractFields(['الصفحة 1','طلب استصدار أمر أداء','ضد: سالم احمد علي','الصفحة 2','رقم القضية الالى ..... : 262000000','رقم القفيسسسسه .... : 26000123 امر إاداء جزئىي','لتاريخ الاجراء ......... : 2026-07-07','الصفحة 3','أمر أداء رقم / 2026'].join('\n'),'x.pdf').orderNumber,'123/2026','The receipt\'s case number when the order left it blank');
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
