// Collection files from payment-order PDFs: which fields are flagged for checking, which client an order belongs to,
// and the new file's details (amount in words, the bundle's documents, the source).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { cleanMoney, clientNameOnFiles, existingOrderFile, fromSameDebtor, fallbackClient, fieldsToCheck, filesPerClient, fillEmpty, guessClient, orderPayload, orderSave, pagesText } from '../lib/order-import.ts';
import { NOT_A_NAME, blankDocument , civilIdNationality, handwrittenBlanks, extractFields, withAllParties } from '../lib/document-fields.ts';
import { isOrderList, mapOrderList } from '../lib/collections.ts';
const good = { ...blankDocument(), orderAuto: '251234567', orderNumber: '612345/2025', company: 'شركة الاختبار', defendant: 'خالد سالم عبدالله', civilId: '290010100123',
  address: 'حولي - ق 1', amount: '512.25', account: '1234567890', demandDate: '2024-11-06', statementDate: '2024-04-08', receiptNumber: 'F0123456', receiptFee: '12.806', receiptDate: '2025-04-23', court: 'جزئي العاصمة' };
assert.deepEqual(fieldsToCheck(good), [], 'A complete order needs no checking');
assert.deepEqual(fieldsToCheck({ ...good, receiptDate: '2025-04-3', amount: '0', receiptNumber: '', defendant: 'خالد aml' }), ['defendant', 'amount', 'receiptNumber', 'receiptDate'], 'Missing, zero, malformed and garbled fields are flagged');
const clients = [{ id: 'stc', name: 'STC' }, { id: 'zain', name: 'Zain' }, { id: 'oo', name: 'Ooredoo' }, { id: 'x', name: 'شركة الاختبار' }];
assert.equal(guessClient('شركة الاتصالات الكويتية', clients), 'stc', 'The Arabic name of a telecom company finds its English-named client');
assert.equal(guessClient('شركة الاتصالات المتنقلة', clients), 'zain');
assert.equal(guessClient('الشركة الوطنية للاتصالات المتنقلة', clients), 'oo');
assert.equal(guessClient('شركة الاختبار', clients), 'x', 'The same name');
assert.equal(guessClient('شركة أخرى', clients), '', 'No guess for an unknown creditor');
// One client, never two (owner, 14 November 2026): two client files fit the creditor → the one holding the files; an
// unreadable creditor → the client of the rest of the reading, else the client nearly all files belong to; the creditor
// written as that client's files write it.
{const two = [{ id: 'main', name: 'شركة الاتصالات الكويتية' }, { id: 'old', name: 'شركة الاتصالات الكويتية STC' }, { id: 'zain', name: 'Zain' }];
 const files = [...Array(9)].map(() => ({ payload: { clientEntityId: 'main', company: 'شركة الإتصالات الكويتية ( Stc)' } })).concat([{ payload: { clientEntityId: 'main', company: 'شركة الاتصالات الكويتية' } }, { payload: { clientEntityId: 'old', company: 'شركة الاتصالات الكويتية' } }, { archived: true, payload: { clientEntityId: 'old', company: 'x' } }]);
 const held = filesPerClient(files);
 assert.deepEqual([...held.entries()].sort(), [['main', 10], ['old', 1]], 'Archived files are not counted');
 assert.equal(guessClient('شركة الإتصالات الكويتية', two, held), 'main', 'Two client files fit: the one holding the files');
 assert.equal(guessClient('شركة الاتصالات الكويتية', two), 'main', 'The same name still wins outright');
 assert.equal(guessClient('شركة الكويتية للاتصالات STC', two, new Map()), '', 'Two fit and neither holds more: no guess');
 assert.equal(fallbackClient(['', 'zain', 'zain', 'main'], held), 'zain', 'The client most of the reading was read for');
 assert.equal(fallbackClient(['', ''], held), 'main', 'Nothing read: the client nearly all files belong to');
 assert.equal(fallbackClient([], new Map([['a', 5], ['b', 4]])), '', 'No clear client: nobody');
 assert.equal(clientNameOnFiles('main', files, two), 'شركة الإتصالات الكويتية ( Stc)', 'Written as most of its files write it');
 assert.equal(clientNameOnFiles('zain', files, two), 'Zain', 'No files yet: as its client file has it');
 assert.equal(clientNameOnFiles('', files, two), '');}
const p = orderPayload(good, { clientEntityId: 'x', source: 'أمر أداء (PDF): a.pdf' });
assert.equal(p.amountWords, 'خمسمائة واثنا عشر ديناراً كويتياً ومائتان وخمسون فلساً', 'The amount in words');
assert.equal(p.evidence.length, 6, 'The bundle lists the order\'s six documents');
assert.deepEqual(p.evidence.map(e => e.id), ['contract', 'statement', 'demand', 'order', 'civil', 'receipt'], 'The office\'s order: contract, statement, demand, order');
assert.ok(p.evidence[0].description.includes('1234567890') && p.evidence.slice(0, 4).every(e => e.included) && !p.evidence.slice(4).some(e => e.included), 'Contract number in the list; the four office rows included, civil ID and fee receipt left out');
assert.equal(p.clientEntityId, 'x'); assert.equal(p.sourceReference, 'أمر أداء (PDF): a.pdf');
assert.equal(pagesText([{ page: 1, text: 'أ' }, { page: 2, text: 'ب', warning: 'x' }]), 'الصفحة 1\nأ', 'Pages that could not be read are left out');
assert.equal(guessClient('شركة الإتصالات الكويتية ( Stc)', clients), 'stc', 'A hamza and the English name in brackets still find the client');
// A client's list of payment orders: a title row, headings on row 2, one order a row, no file number yet.
const sheet = [['2026-11-07'], ['المدعى', 'المدعى عليه', 'الرقم المدنى', 'رقم العقد', 'الرقم الالى', 'مبلغ المطالبة', 'تاريخ الحكم', 'العنوان'],
  ['شركة الاختبار', 'خالد سالم', 290010100123, 1234567890, 251234567, 512.25, '2025-11-30', 'حولي - ق 1'], ['', '', '', '', '', '', '', ''], ['شركة الاختبار', 'سالم خالد', '', '', 'بدون', 10, '', '']];
const at = sheet.findIndex(r => isOrderList(r));
assert.equal(at, 1, 'The headings are found on the second row');
const list = mapOrderList(sheet[at], sheet.slice(at + 1), v => String(v), at + 1);
// A spreadsheet holding names in their display shapes («ﺍﺣﻤﺪ») gives the ordinary letters (owner, 15 November 2026).
assert.equal(mapOrderList(sheet[at], [sheet[at + 1].map((c, i) => i === sheet[at].findIndex(h => /المدعى عليه/.test(String(h))) ? 'ﺍﺣﻤﺪ ﺳﻤﻴﺮ' : c)], v => String(v), at + 1)[0].payload.defendant, 'احمد سمير');
assert.equal(list.length, 1, 'Blank rows and rows without an automatic number are left out');
assert.deepEqual([list[0].row, list[0].autoNumber, list[0].payload.orderAuto, list[0].payload.amount, list[0].payload.rejectedDate, list[0].payload.civilId, list[0].payload.code], [3, '251234567', '251234567', '512.25', '2025-11-30', '290010100123', ''], 'An order row becomes a file known by its automatic number');
assert.equal(isOrderList(['اسم الموكل', 'رقم الملف', 'اسم الخصم']), false, 'The office export is not an order list');
// The PDF completes a file made from the list: empty fields filled, typed ones kept, documents listed once.
const fromList = { ...blankDocument(), defendant: 'خالد سالم', address: 'العنوان المكتوب في الملف', amount: '512.25', orderAuto: '251234567', evidence: [] };
const done = fillEmpty(fromList, { ...good, address: 'عنوان آخر من الأمر' });
assert.equal(done.address, 'العنوان المكتوب في الملف', 'What is already on the file is kept');
assert.equal(done.defendant, 'خالد سالم');
assert.deepEqual([done.receiptNumber, done.orderNumber, done.receiptFee], ['F0123456', '612345/2025', '12.806'], 'Empty fields are filled from the order');
assert.equal(done.evidence.length, 6, 'The bundle documents are listed when the file had none');
assert.equal(fillEmpty({ ...fromList, evidence: [{ id: 'x', included: true, date: '', description: 'مستند', pages: 1 }] }, good).evidence.length, 1, 'A file\'s own document list is kept');
// The bundle's heading keeps the party's role at the far edge with a tab, not with spaces that wrap long names.
{const PizZip = createRequire(import.meta.url)('pizzip'), t = JSON.parse(fs.readFileSync('lib/data/templates.json', 'utf8'));
 const xml = new PizZip(t.bundle, { base64: true }).file('word/document.xml').asText();
 assert.ok(xml.includes('{{company}}</w:t><w:tab/><w:t>مدعية') && xml.includes('{{defendant}}</w:t><w:tab/><w:t>{{defendantWord}}'), 'The roles follow a tab');
 assert.equal(/\{\{(?:company|defendant)\}\} {5,}/.test(xml), false, 'No run of spaces after a party\'s name');}
{const PizZip=createRequire(import.meta.url)('pizzip');const claim=new PizZip(JSON.parse(fs.readFileSync('lib/data/templates.json','utf8')).claim,{base64:true}).file('word/document.xml').asText();
 const at=k=>claim.indexOf('{{'+k+'}}');assert.ok(at('company')<at('companyAddress')&&at('companyAddress')<at('email')&&at('email')<at('companyCivil'),'The claim states the company, its address, email, then its civil and register numbers');}
// The claim's page footer carries the page number only, no typist's mark (owner, 14 November 2026: «remove that footer»).
{const PizZip=createRequire(import.meta.url)('pizzip');const zip=new PizZip(JSON.parse(fs.readFileSync('lib/data/templates.json','utf8')).claim,{base64:true});
 const footer=zip.file('word/footer1.xml').asText().replace(/<[^>]+>/g,'');assert.equal(/[\u0621-\u064A]/.test(footer),false,'No Arabic mark in the claim footer');assert.ok(footer.includes('PAGE'),'The page number stays');}
// The hearing's day, date and circuit not known yet: blank space to write by hand, not dots (owner, 18 November 2026).
{const nb = n => '\u00a0'.repeat(n);
 assert.deepEqual(handwrittenBlanks({ hearingDay: '', hearingDate: '', hearingCircuit: '' }, '2026'), { hearingDay: nb(16), hearingDate: nb(8) + '/' + nb(8) + '/2026', hearingCircuit: nb(14) });
 assert.deepEqual(handwrittenBlanks({ hearingDay: 'الأربعاء', hearingDate: '2026-11-18', hearingCircuit: 'تجاري كلي / 1' }, '2026'), {}, 'What is known is printed');}
// The order's number as the reader slipped on it on three Stc orders (owner, 19 November 2026): the line read the wrong
// way round with «أمر» misread, and only the court receipt's case number after «رقم القضية».
assert.equal(extractFields('الصفحة 1\nطلب استصدار أمر أداء\nضد: علي\n2025 / 526678 أداء رقم al\n', 'x.pdf').orderNumber, '526678/2025');
assert.equal(extractFields('الصفحة 1\nطلب استصدار أمر أداء\nضد: علي\nالصفحة 2\nرقم الايصال F123456\nرقم القضية 25526659 المحكمة الكلبة امر اداء جزئي\n', 'y.pdf').orderNumber, '526659/2025');
assert.equal(extractFields('الصفحة 1\nطلب استصدار أمر أداء\nأمر أداء رقم 526717 / 2025\n', 'z.pdf').orderNumber, '526717/2025');
// The papers print a plaintiff without its Latin brand in brackets; the app keeps it (owner, 23 November 2026).
assert.equal(withAllParties({ ...blankDocument(), company: 'شركة الإتصالات الكويتية ( Stc)', defendant: 'خالد' }).company, 'شركة الإتصالات الكويتية');
assert.equal(withAllParties({ ...blankDocument(), company: 'شركة الاتصالات المتنقلة (اوريدو)', defendant: 'خالد' }).company, 'شركة الاتصالات المتنقلة (اوريدو)');
// Saving a read order, the same when checked on screen and when a delivery is read whole from «الملفات» (owner, 24 November
// 2026: «they should be saved once read»): a new file, the file it completes (empty fields only), or nothing to add.
{const read = { ...blankDocument(), orderAuto: '250000001', orderNumber: '1234/2025', company: 'الشركة الوطنية للاتصالات', defendant: 'سالم احمد', civilId: '290010100123', amount: '120.500' };
 const files = [{ id: 'f1', archived: false, updatedAt: '2026-11-01', payload: { clientEntityId: 'c1', company: 'Ooredoo', companyCivil: '111', companyRegister: '222', orderAuto: '250000009', defendant: 'خالد' } }];
 const clients = [{ id: 'c1', name: 'Ooredoo' }];
 let out = orderSave(read, 'أمر أداء (PDF): 250000001.pdf', 'c1', files, clients);
 assert.equal(out.have, null); assert.equal(out.payload.company, 'Ooredoo', 'Written as the client\'s files write it');
 assert.deepEqual([out.payload.companyCivil, out.payload.companyRegister, out.payload.clientEntityId], ['111', '222', 'c1'], 'The client\'s own details from its latest file');
 assert.equal(out.payload.amountWords, 'مائة وعشرون ديناراً كويتياً وخمسمائة فلس');
 const made = [...files, { id: 'f2', archived: false, payload: { ...out.payload, address: '' } }];
 assert.equal(existingOrderFile(read, made)?.id, 'f2', 'Found by its automatic number');
 assert.equal(existingOrderFile({ ...read, orderAuto: '' }, made)?.id, 'f2', 'Without it: the same order for the same debtor');
 out = orderSave({ ...read, address: 'خيطان' }, 'x', 'c1', made, clients);
 assert.equal(out.have.id, 'f2'); assert.equal(out.payload.address, 'خيطان', 'Completes the empty field');
 assert.equal(orderSave(read, 'x', 'c1', [...files, { id: 'f3', archived: false, payload: { ...made[1].payload, address: 'الجهراء' } }], clients), null, 'Nothing to add: left as it is');}
// What made 19 files of a delivery incomplete or wrong (owner, 25 November 2026: «check and fix those»).
{// Amounts as the server takes them; one that cannot be is left empty, never refusing the whole order.
 assert.deepEqual(['1,234.500', '٨٦٩٫٠٤٠', '12,500', ' 627.71 ', '641.0000', '0', '0.000', 'abc', '1234567890'].map(cleanMoney), ['1234.500', '869.040', '12.500', '627.71', '641.000', '', '', '', '']);
 const read = { ...blankDocument(), orderAuto: '260612410', company: 'الشركة الوطنية للاتصالات', defendant: 'سالم احمد', civilId: '290010100123', amount: '1,234.500', receiptFee: 'x' };
 let out = orderSave(read, 'أمر أداء (PDF): 260619410.pdf', '', [], []);
 assert.equal(out.payload.orderAuto, '260619410', 'Two digits misread: the PDF\'s own name, the office\'s numbering, is right');
 assert.deepEqual([out.payload.amount, out.payload.receiptFee], ['1234.500', ''], 'Amount put right, a fee that is no amount left empty');
 assert.equal(orderSave({ ...read, orderAuto: '' }, 'أمر أداء (PDF): 262099100.pdf', '', [], []).payload.orderAuto, '262099100', 'Unread: taken from the name');
 assert.equal(orderSave({ ...read, orderAuto: '251207960' }, 'أمر أداء (PDF): 260619410.pdf', '', [], []).payload.orderAuto, '251207960', 'A wholly other number is the order\'s own');
 // The same PDF read again finds the file it made, even with neither number read (one order had been saved three times).
 const made = [{ id: 'd1', archived: false, payload: { sourceReference: 'أمر أداء (PDF): 262099100.pdf', defendant: 'خالد', orderAuto: '' } }];
 assert.equal(existingOrderFile({ ...read, orderAuto: '' }, made, 'أمر أداء (PDF): 262099100.pdf')?.id, 'd1');
 out = orderSave({ ...read, orderAuto: '', orderNumber: '' }, 'أمر أداء (PDF): 262099100.pdf', '', made, []);
 assert.equal(out?.have?.id, 'd1', 'Completed, not made a fourth time');
 // A label of the receipt is no name; the card gives the nationality.
 assert.ok(['المبلغ', 'مبلغ', 'التاريخ'].every(n => NOT_A_NAME.test(n)) && !NOT_A_NAME.test('مبارك سعد'));
 assert.equal(civilIdNationality('IDKWT0000000000290010100123<<<\n9001015F2101174KWT12345678<<<0'), 'كويتي الجنسية');
 assert.equal(civilIdNationality('A328824562284022801156<<< B6M2610139EGY21386686<<<8'), 'مصر');
 assert.equal(civilIdNationality('IDKWT0000000<<< 9001015M2408224KVT12345678<<<0'), 'كويتي الجنسية', 'W read as V');
 assert.equal(civilIdNationality('no card here'), '');}
// What the same debtor's other files know fills a missed or misread name and nationality, when they agree («just fill the
// mistakes but teach the app to be better»); a misread name on a file gives way to a clean reading.
{const files = [{ id: 'a', payload: { civilId: '295041800574', defendant: 'راكان مفرح عوض الهاجري', nationality: 'كويتي الجنسية' } }, { id: 'b', payload: { civilId: '295041800574', defendant: 'راكان مفرح عوض الهاجرى', nationality: '' } }];
 const read = { ...blankDocument(), civilId: '295041800574', defendant: 'المبلغ' };
 assert.deepEqual([fromSameDebtor(read, files).defendant, fromSameDebtor(read, files).nationality], ['راكان مفرح عوض الهاجري', 'كويتي الجنسية']);
 assert.equal(fromSameDebtor({ ...read, defendant: 'سالم' }, files).defendant, 'سالم', 'A clean reading is kept');
 const torn = [...files, { id: 'c', payload: { civilId: '295041800574', defendant: 'خالد سالم', nationality: 'مصر' } }];
 assert.deepEqual([fromSameDebtor(read, torn).defendant, fromSameDebtor(read, torn).nationality], ['المبلغ', ''], 'Files that disagree give nothing');
 assert.equal(fillEmpty({ defendant: 'حبيبه محمد alae الهكري', evidence: [] }, { ...blankDocument(), defendant: 'حبيبه محمد صالح الهكري' }).defendant, 'حبيبه محمد صالح الهكري');
 assert.equal(fillEmpty({ defendant: 'سالم احمد', evidence: [] }, { ...blankDocument(), defendant: 'سالم احمد علي' }).defendant, 'سالم احمد', 'A sound name on the file is never replaced');
 // A civil ID one digit off the same person's valid one is put right; another person's is never taken.
 const people = [{ id: 'p', payload: { civilId: '260060600527', defendant: 'سلامه اديام حسن العنتزي', nationality: 'كويتي الجنسية' } }];
 assert.equal(fromSameDebtor({ ...blankDocument(), civilId: '260080600527', defendant: 'سلامه اديلم حسن العنزي' }, people).civilId, '260060600527');
 assert.equal(fromSameDebtor({ ...blankDocument(), civilId: '260080600527', defendant: 'خالد سالم' }, people).civilId, '260080600527');}
console.log('Passed order import: fields to check, client from the creditor\'s name, new file details and bundle documents, client lists of payment orders, completing files made from a list, the claim\'s company lines in order.');
