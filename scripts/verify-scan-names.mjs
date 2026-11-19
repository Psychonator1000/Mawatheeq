// Naming the day's scans (owner, 16 November 2026: «we name files based on what they are and give them the code»): the
// first page tells what the document is and the session's date, and the case register gives the code from the court's
// automated number or the other party's full name. Texts below are as the reader gives them from real scans (misreadings kept).
import assert from 'node:assert/strict';
import { scanCase, scanDate, scanKind, scanTitle, sessionNearScan } from '../lib/scan-names.ts';

const note = 'MAWATHEEQ_ LEGAL CONSULTANTS & LAW FIRM للاستشارات القانونبة وأعمال المحاماة نوتة حضور عن يوم 2026/11/16 أمام الخبرة | شركة الاتصالات المتنقلة مدعية الخصسسم | مريم سعدون مبارك سعدون مدعى عليه | موضوع الدعوى: مطالبة يمبلغ 4381/446 د.ك قرار آخر جلسة: نحضر بتوكيل ونقدم مذكرة دفاع وحافظة مستندات';
assert.equal(scanKind(note), 'نوته جلسه', 'A session note that mentions a memo and a bundle is still a session note');
assert.equal(scanTitle(note), 'نوته جلسه', 'What it is, no date (owner: «ditch the dates»)');
assert.equal(scanTitle('نوقة حضور عن ايهم 2026/11/16 أمام الخبرة'), 'نوته جلسه');
assert.equal(scanDate('نوقة حضور عن يوم 2026/11/16'), '16 11 2026');
assert.equal(scanKind('State Of Kuwait Court of Appeal بسم الله الرحمن الرحيم باسم حضرة صاحب السمو أمير دولة الكوبت'), 'حكم استئناف');
assert.equal(scanKind('باسم حضرة صاحب السمو أمير دولة الكويت المحكمة الكلية بالجلسة المنعقدة علنا'), 'حكم');
assert.equal(scanTitle('مذكرة بدفاع السيد / عصام في الدعوى رقم 24015295/ 2024 والمحدد لنظرها بجلسة 2026/11/16'), 'مذكرة دفاع');
assert.equal(scanKind('حافظة مستندات مقدمة من شركة الاتصالات المتنقلة في الدعوى رقم 6039 لسنة 2026'), 'حافظة مستندات');
assert.equal(scanKind('https://eservices.moj.gov.kw/viewResults/validCase معلومات القضية 261101610'), 'بيانات القضية');
assert.equal(scanKind('الهيئة العامة للمعلومات المدنية THE PUBLIC AUTHORITY FOR CIVIL INFORMATION ملخص بيانات فرد'), 'بيانات مدنية');
assert.equal(scanKind('MAWATHEEQ حافظة مستتدات مقدمة من شركة الاتصالات المتنقلة'), 'حافظة مستندات', 'A garbled heading after «حافظة»');
assert.equal(scanKind('مقدمة من شركة الاتصالات المتنقلة مدعية في الدعوى رقم 2963 لسنة 2026 رقم تاريخ المستند موضوع المستند عدد الأوراق'), 'حافظة مستندات', 'The heading lost: the table columns');
assert.equal(scanKind('MAWATHEEQ للاستشارات القانونية 2026/11/16 حضور عن يوم الشركة الوطنية ونقدم حافظة مستتدات'), 'نوته جلسه', 'A note whose heading lost «نوتة» is not taken for the bundle it mentions');
assert.equal(scanKind('الإدارة العامة للخبراء - القسم الحسابي "التقرير" الواردة من شركة الاتصالات المتنقلة'), 'تقرير خبير');
assert.equal(scanKind('السيد المستشار/ رئيس دائرة تجاري مدني جزئي/19 المحترم تحية طيبة الموضوع : طلب تصحيح خطأ مادي'), 'طلب');
assert.equal(scanKind('شيء لا يُعرف'), '');
assert.equal(scanDate('جلسة ١٥/١١/٢٠٢٦'), '15 11 2026', 'Arabic digits, day first');
assert.equal(scanDate('بلا تاريخ جلسة 2026/13/40'), '', 'No impossible dates');

const cases = [
  { code: '1650', autoNumber: '261101610', opponent: 'أحمد علي حسن', archived: false },
  { code: '1651', autoNumber: '250000001', opponent: 'مريم سعدون مبارك سعدون', archived: false },
  { code: '1700', autoNumber: '', opponent: 'فهد مبارك حمود العنزي', archived: false },
  { code: '1701', autoNumber: '', opponent: 'فهد مبارك حمود العنزي', archived: false },
  { code: '1800', autoNumber: '243530380', opponent: 'سعيد', archived: true },
];
assert.equal(scanCase('معلومات القضية 261101610 ب م التاريخ', cases)?.code, '1650', 'By the automated number');
assert.equal(scanCase('معلومات القضية ٢٦١١٠١٦١٠', cases)?.code, '1650', 'Arabic digits too');
assert.equal(scanCase(note, cases)?.code, '1651', 'By the other party\'s full name');
assert.equal(scanCase('الخصم فهد مبارك حمود العنزي مدعى عليه', cases), undefined, 'Two cases with that name: no guess');
assert.equal(scanCase('الرقم الآلي 243530380', cases), undefined, 'An archived case is not offered');
assert.equal(scanCase('الخصم مريم سعدون مدعى عليها', cases), undefined, 'Part of a name is not enough');
// By name, as the reader gives it (owner, 16 November 2026: «link the names to an actual existing case»): a letter
// misread or «ال» lost is forgiven, one part of a long name may be missing, the client decides between equal fits, and
// nothing that does not fit is offered.
const register = [
  { code: '3733', opponent: 'عمر حمد مطلق السهلي', client: 'شركة الاتصالات المتنقلة', archived: false },
  { code: '4100', opponent: 'سارة خالد ناصر العجمي', client: 'شركة الاتصالات الكويتية', archived: false },
  { code: '4101', opponent: 'سارة خالد ناصر العجمي', client: 'بيت التمويل الكويتي', archived: false },
  { code: '4200', opponent: 'محمد احمد علي', client: 'شركة الاتصالات المتنقلة', archived: false },
];
const bundle = 'حافظة مستندات مقدمة من: شركة الاتصالات المتنقلة مدعية ضد عمر حمد مطلق السهلى مدعى عليه مقدمة في الدعوى رقم 2963 لسنة 2026';
assert.equal(scanCase(bundle, register)?.code, '3733', 'ى for ي');
assert.equal(scanCase(bundle.replace('السهلى', 'سهلي'), register)?.code, '3733', '«ال» lost');
assert.equal(scanCase(bundle.replace('مطلق ', 'مطلب '), register)?.code, '3733', 'One letter misread');
assert.equal(scanCase(bundle.replace('حمد مطلق ', ''), register), undefined, 'Two parts missing: not this case');
assert.equal(scanCase('مقدمة من بيت التمويل الكويتي ضد سارة خالد ناصر العجمي', register)?.code, '4101', 'The client decides between two with that name');
assert.equal(scanCase('ضد سارة خالد ناصر العجمي', register), undefined, 'Two with that name and no client on the page: no guess');
assert.equal(scanCase('حضر المحامي محمد عن الشركة. قرار احمد في الجلسة. بحضور علي', register), undefined, 'Parts of a name scattered on the page are not the name');
assert.equal(scanCase('الخصم: خالد يوسف عبدالله المطيري', register), undefined, 'Nobody in the register: the code stays empty');
// Learnt from the day's batch of 18 November 2026: judgments whose heading was misread, a judgment that mentions a payment
// order, the court's schedule print and the office's own case sheet without its heading, and a session date gone over in pen.
assert.equal(scanKind('بسم الله الرحمن الرحيم\nباسم حضرة صاحب pad) أمير دولة الكويت\nالشيخ مشعل الأحمد الجابر الصباح\nبالجلسة المتعقدة'), 'حكم');
assert.equal(scanKind('باسم صاهحب السمو pol دولة الكوية\nالمتعقدة علنا بالمحكمة الكلية\n' + 'x '.repeat(200) + 'وقدم حافظة مستندات'), 'حكم');
assert.equal(scanKind('بسم الله الرحمن الرحيم\nباسم Bas صاحب السمو أمير دولة Capel\nالشيخ/ مشعل الأحمد الجابر\n' + 'x '.repeat(200) + 'بموجب أمر أداء'), 'حكم');
assert.equal(scanKind('جد ول المحكمة الكلية\nتاريخ تسجيلها\nرقم القاعة\nاسم السكرتير'), 'بيانات القضية');
assert.equal(scanKind('مكتب مواثيق للاستشارات القانونية\nإسم الخصم : مشارى خالد\nموضوع الدعوى : مطالبه\nتاريخ الورود : 12/01/2026'), 'بيانات القضية');
const day = Date.parse('2026-11-18T09:00:00+03:00');
assert.deepEqual([sessionNearScan('2026-04-18', day), sessionNearScan('2026-11-17', day), sessionNearScan('2026-10-18', day)], ['2026-11-18', '2026-11-17', '2026-10-18']);
console.log('Passed scan names: kinds, session dates, codes from the automated number or the full name, no guesses.');
