// Naming the day's scans (owner, 16 November 2026: «we name files based on what they are and give them the code»): the
// first page tells what the document is and the session's date, and the case register gives the code from the court's
// automated number or the other party's full name. Texts below are as the reader gives them from real scans (misreadings kept).
import assert from 'node:assert/strict';
import { DATED, isSessionNote, officeDate, officeName, scanCase, scanDate, scanKind, scanPaperDate, scanTitle, sessionNearScan, splitOfficeName, stampKind } from '../lib/scan-names.ts';
import { inkBoxes, inkPicture, stampInk } from '../lib/stamp-ink.ts';
import { endsWithCode, caseFolderMatches } from '../lib/file-room.ts';

const note = 'MAWATHEEQ_ LEGAL CONSULTANTS & LAW FIRM للاستشارات القانونبة وأعمال المحاماة نوتة حضور عن يوم 2026/11/16 أمام الخبرة | شركة الاتصالات المتنقلة مدعية الخصسسم | مريم سعدون مبارك سعدون مدعى عليه | موضوع الدعوى: مطالبة يمبلغ 4381/446 د.ك قرار آخر جلسة: نحضر بتوكيل ونقدم مذكرة دفاع وحافظة مستندات';
assert.equal(scanKind(note), 'نوتة حضور جلسة', 'A session note that mentions a memo and a bundle is still a session note');
assert.equal(scanTitle(note), 'نوتة حضور جلسة', 'What it is, as the office names it (its date is added from the scan: scan-reading)');
assert.equal(scanTitle('نوقة حضور عن ايهم 2026/11/16 أمام الخبرة'), 'نوتة حضور جلسة');
assert.equal(scanDate('نوقة حضور عن يوم 2026/11/16'), '16 11 2026');
assert.equal(scanTitle('State Of Kuwait Court of Appeal بسم الله الرحمن الرحيم باسم حضرة صاحب السمو أمير دولة الكوبت'), 'حكم استئناف');
assert.equal(scanTitle('باسم حضرة صاحب السمو أمير دولة الكويت المحكمة الكلية بالجلسة المنعقدة علنا'), 'حكم أول درجة');
assert.equal(scanTitle('مذكرة بدفاع السيد / عصام في الدعوى رقم 24015295/ 2024 والمحدد لنظرها بجلسة 2026/11/16'), 'مذكرة الخصم', 'No letterhead of the office: the other side\'s');
assert.equal(scanTitle('حافظة مستندات مقدمة من شركة الاتصالات المتنقلة في الدعوى رقم 6039 لسنة 2026 المحامي/ يوسف الشطي'), 'حافظة منا');
assert.equal(scanTitle('https://eservices.moj.gov.kw/viewResults/validCase معلومات القضية 261101610'), 'قرار جلسة', 'The court site\'s page: the office\'s «قرار جلسة»');
assert.equal(scanTitle('الهيئة العامة للمعلومات المدنية THE PUBLIC AUTHORITY FOR CIVIL INFORMATION ملخص بيانات فرد'), 'معلومات مدنية');
assert.equal(scanTitle('MAWATHEEQ حافظة مستتدات مقدمة من شركة الاتصالات المتنقلة'), 'حافظة منا', 'A garbled heading after «حافظة»');
assert.equal(scanTitle('MAWATHEEQ مقدمة من شركة الاتصالات المتنقلة مدعية في الدعوى رقم 2963 لسنة 2026 رقم تاريخ المستند موضوع المستند عدد الأوراق'), 'حافظة منا', 'The heading lost: the table columns');
assert.equal(scanTitle('MAWATHEEQ للاستشارات القانونية 2026/11/16 حضور عن يوم الشركة الوطنية ونقدم حافظة مستتدات'), 'نوتة حضور جلسة', 'A note whose heading lost «نوتة» is not taken for the bundle it mentions');
assert.equal(scanTitle('الإدارة العامة للخبراء - القسم الحسابي "التقرير" الواردة من شركة الاتصالات المتنقلة'), 'تقرير ادارة الخبراء');
assert.equal(scanTitle('السيد المستشار/ رئيس دائرة تجاري مدني جزئي/19 المحترم تحية طيبة الموضوع : طلب تصحيح خطأ مادي'), 'طلب');
assert.equal(scanTitle('شيء لا يُعرف'), '');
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
assert.equal(scanTitle('بسم الله الرحمن الرحيم\nباسم حضرة صاحب pad) أمير دولة الكويت\nالشيخ مشعل الأحمد الجابر الصباح\nبالجلسة المتعقدة'), 'حكم أول درجة');
assert.equal(scanTitle('باسم صاهحب السمو pol دولة الكوية\nالمتعقدة علنا بالمحكمة الكلية\n' + 'x '.repeat(200) + 'وقدم حافظة مستندات'), 'حكم أول درجة');
assert.equal(scanTitle('بسم الله الرحمن الرحيم\nباسم Bas صاحب السمو أمير دولة Capel\nالشيخ/ مشعل الأحمد الجابر\n' + 'x '.repeat(200) + 'بموجب أمر أداء'), 'حكم أول درجة');
assert.equal(scanTitle('جد ول المحكمة الكلية\nتاريخ تسجيلها\nرقم القاعة\nاسم السكرتير'), 'صحيفة دعوى منا', 'The court\'s slip, short: a claim of ours');
assert.equal(scanTitle('مكتب مواثيق للاستشارات القانونية\nإسم الخصم : مشارى خالد\nموضوع الدعوى : مطالبه\nتاريخ الورود : 12/01/2026'), 'ملف الدعوى');
const day = Date.parse('2026-11-18T09:00:00+03:00');
assert.deepEqual([sessionNearScan('2026-04-18', day), sessionNearScan('2026-11-17', day), sessionNearScan('2026-10-18', day)], ['2026-11-18', '2026-11-17', '2026-10-18']);
// The office's own names (owner, 23 November 2026: the boss commented on the names; learnt from the 1,599 scans named by
// hand in the daily-scan folder): «م» or «ت» for an insurance case, what the paper is as the office calls it, «منا» or
// «الخصم», the session's date on the papers of a session only, then «كود» and Mawatheeq's code.
assert.equal(scanTitle('باسم حضرة صاحب السمو أمير دولة الكويت بالجلسة المنعقدة علنا حكمت المحكمة بندب إدارة الخبراء لأداء المأمورية وأبقت الفصل في المصروفات'), 'حكم احالة لادارة الخبراء');
assert.equal(scanTitle('باسم حضرة صاحب السمو أمير دولة الكويت بالجلسة المنعقدة علنا حكمت المحكمة باعتبار الدعوى كأن لم يكن'), 'حكم كأن لم يكن');
assert.equal(scanTitle('باسم حضرة صاحب السمو أمير دولة الكويت بالجلسة المنعقدة علنا حكمت المحكمة بعدم اختصاصها نوعياً وإحالتها'), 'حكم عدم اختصاص واحالة');
assert.equal(scanTitle('باسم حضرة صاحب السمو أمير دولة الكويت محكمة التمييز الدائرة التجارية'), 'حكم تمييز');
assert.equal(scanTitle('الصيغة التنفيذية باسم حضرة صاحب السمو أمير دولة الكويت'), 'صيغة تنفيذية');
assert.equal(scanTitle('الإدارة العامة للخبراء إيصال سداد أمانة الخبير مبلغ 100 د.ك'), 'ايصال سداد امانة خبير');
assert.equal(scanTitle('إخطار بورود التقرير من الإدارة العامة للخبراء'), 'اخطار بورود تقرير خبير');
assert.equal(scanTitle('طلب استصدار أمر أداء'), 'مرفقات أمر أداء');
assert.equal(scanTitle('صحيفة دعوى'), 'صحيفة دعوى منا');
assert.equal(scanTitle('صورة طبق الأصل إعلان'), 'صورة طبق الاصل للاعلان');
assert.ok(isSessionNote('نوتة حضور جلسة') && isSessionNote('نوتة حضور + قرار جلسة') && isSessionNote('نوته جلسه') && isSessionNote('م نوتة حضور جلسة') && !isSessionNote('حافظة منا'));
assert.ok(DATED.includes('حافظة منا') && DATED.includes('نوتة حضور جلسة') && !DATED.includes('حكم أول درجة') && !DATED.includes('معلومات مدنية'));
// Whose bundle or memo: the office's own carry its letterhead (MAWATHEEQ, Qibla Square, its lawyer); the other side's do not.
assert.equal(scanTitle('MAWATHEEQ حافظة مستندات مقدمة من: شركة تجريبية مدعية'), 'حافظة منا');
assert.equal(scanTitle('مكتب محاماة آخر حافظة مستندات مقدمة من: فلان الفلاني مدعى عليه'), 'وجه حافظة الخصم');
assert.equal(scanTitle('مذكرة بدفاع شركة تجريبية Qibla Square Tower, Floor 24'), 'مذكرة منا');
assert.equal(scanTitle('مكتب محاماة آخر مذكرة بدفاع السيد / فلان الفلاني المحدد لنظرها جلسة 2026/11/9'), 'مذكرة الخصم');
// The name: «م»/«ت», the paper, its date when it has one, «كود» and our code.
assert.equal(officeName('حافظة منا 18-11-2026', '913'), 'م حافظة منا 18-11-2026 كود 913');
assert.equal(officeName('حكم أول درجة', 'ت-845'), 'ت حكم أول درجة كود 845', 'An insurance case');
assert.equal(officeName('م قرار جلسة 22-11-2026 كود 1562', '1562'), 'م قرار جلسة 22-11-2026 كود 1562', 'Typed in the office\'s own way: kept, not doubled');
assert.equal(officeName('حكم أول درجة', ''), 'حكم أول درجة', 'No code: what it is alone');
assert.deepEqual(splitOfficeName('م حافظة منا 18-11-2026 كود 913 (2).pdf'), { title: 'حافظة منا 18-11-2026', code: '913' });
assert.deepEqual(splitOfficeName('ت حكم أول درجة كود 845.pdf'), { title: 'حكم أول درجة', code: 'ت-845' });
assert.deepEqual(splitOfficeName('م. حافظة منا 11-11-2026 كود 307.pdf'), { title: 'حافظة منا 11-11-2026', code: '307' });
assert.equal(splitOfficeName('DOC001.pdf'), null);
assert.deepEqual([officeDate('16 11 2026'), officeDate('2026-11-05'), officeDate('5-1-2026'), officeDate('')], ['16-11-2026', '5-11-2026', '5-1-2026', '']);
assert.ok(endsWithCode('ت حكم أول درجة كود 845.pdf', 'ت-845') && endsWithCode('م حافظة منا 18-11-2026 كود 913.pdf', '913') && !endsWithCode('م حافظة منا كود 913.pdf', '91'));
// Learnt from 149 scans the office named by hand, read here as the app reads them (owner, 23 November 2026). Synthetic text
// in the shape the reader gives (misreadings kept), never the scans themselves.
const T = (text, scan) => scanTitle(text, scan);
assert.equal(T('بوابة الخدمات الإلكترونية معلومات القضية 260000001 التاريخ العملية 1 2026-10-28 جلسة المحكمة الكلية - للحكم'), 'قرار جلسة', 'The court site\'s page of a case');
const slip = 'وزارة العدل مركز نظم المعلومات بيانات القضية في جدول المحكمة الكلية رقم القضية 26/1 تاريخ تسجيلها : 2026-11-02 اسم السكرتير: فلان';
assert.equal(T(slip, { pages: 3 }), 'صحيفة دعوى منا', 'The court\'s slip with the claim: a claim of ours');
assert.equal(T(slip, { pages: 14 }), 'ملف الدعوى', 'The slip with the whole file behind it');
assert.equal(T(slip.replace('الكلية', 'الكلية تظلمات / 03'), { pages: 3 }), 'صحيفة تظلم منا');
assert.equal(T('زارة العدل بيانات 232865010 محكمة التمييز رقم القضية اريخ يتسجيلها : 2026-11-02'), 'مذكرة تمييز', 'A cassation slip, «تسجيلها» misread');
assert.equal(T('MAWATHEEQ صحيفة دعوى إنه في يوم: الموافق: الموضوع بناء على طلب: السادة/ شركة تجريبية ومحلها المختار مكتب مواثيق'), 'صحيفة اعلان جلسة', 'Our claim as served');
assert.equal(T('MAWATHEEQ صحيفة دعوى قرعية إنه في يوم: بناء على طلب السادة/ شركة تجريبية مواثيق'), 'صحيفة دعوى فرعية منا', '«فرعية» misread');
assert.equal(T('صحيفة ادخال خصم جديد في الدعوى إنه في يوم بناء على طلب فلان'), 'صحيفة الخصم');
assert.equal(T('تشهد إدارة كتاب المحكمة الكلية أن القضية رقم 1 وحدد لنظرها جلسة 2026-12-03 تأجيل'), 'شهادة بقرار جلسة');
assert.equal(T('عدم حصبول استئناف بعد الاطلاع على سجلات محكمة الاستكتاف تبين أن الحكم لم يطعن عليه'), 'شهادة بعدم حصول استئناف');
assert.equal(T('المحكمة الكلية التاريخ : 2026-11-19 متطوق رقم القضية أنه يوجد بسجلاتها الدعوى وأنه بجلسة 2026-10-20 صدر الحكم'), 'شهادة منطوق حكم');
assert.equal(T('2026-11-02 JDPFZ471 اخطار تورود تقرير خبير وزاره العدل الى السيد/ فلان'), 'اخطار بورود تقرير خبير', '«بورود» misread; the court\'s print code tells nothing');
assert.equal(T('PCI3333 الى السيد/ فلان الطابق 7'), 'اخطار بورود تقرير خبير', 'The notice\'s form code');
assert.equal(T('نظام الدفع | الحكومي نتيجة العملية : تمت عملية الدفع بنجاح نوع الحساب : أمانة خبير'), 'سداد الكتروني', 'Paid online, whatever for');
assert.equal(T('ايصال تحصيل رقم القضية الآلي تاريخ الاجراء 2026-11-18 نوع الحساب امانةهة ضير'), 'ايصال سداد امانة خبير', '«أمانة خبير» misread');
assert.equal(T('رقم القضية تاريخ الاجراء القسم المنفذ مدير اداره الرسوم الفضائيه رسوم قضائية'), 'مرفقات أمر أداء', 'A court fee receipt');
assert.equal(T('السيد المستشار/ رئيس دائرة تجاري المحترم الموضوع: طلب تجديد الدعوى رقم 1/2026 من الوقف'), 'طلب تجديد من الوقف');
assert.equal(T('مكتب الادعاء العام صحيفة اتهام المتهم : فلان التهمة'), 'ملف جنحة');
assert.equal(T('مذكرة برأي نيابة التمييز في الطعن رقم 1 لسنة 2026'), 'مذكرة تمييز');
assert.equal(T('مكتب آخر الإدارة العامة للخبراء مذكرة بدفاع مقدمة من فلان (مدعي)'), 'مذكرة الخصم', 'A memo\'s heading wins over the experts named above it');
assert.equal(T('الإدارة العامة للخبراء Department of Experts التاريخ الواردة من محكمة حولي وقدم حافظة مستندات'), 'تقرير ادارة الخبراء', 'The heading first, not a bundle it mentions');
// Judgments: by the court, then by what the ruling decided and the copy's last page.
const amir = 'باسم حضرة صاحب السمو أمير دولة الكويت بالجلسة المنعقدة علنا ';
assert.equal(T(amir + 'الدائرة: دائرة الطعون (التمييز)'), 'حكم تمييز');
assert.equal(T('محكمة التمييز قرار غرفة المشورة الدائرة التجارية'), 'حكم تمييز');
assert.equal(T(amir + 'المحكمة الكلية', { pages: 3, last: 'حكمت المحكمة بندب إدارة الخبراء لأداء المأمورية … وحتى يقدم الخبير تقريره وأبقت الفصل في المصروفات' }), 'حكم احالة لادارة الخبراء');
assert.equal(T(amir + 'المحكمة الكلية وقد باشر الخبير المأمورية', { pages: 3, last: 'فلهذه الأسباب حكمت المحكمة بإلزام المدعى عليه بأن يؤدي' }), 'حكم أول درجة', 'A final judgment quoting the expert\'s task');
assert.equal(T(amir + 'المحكمة الكلية', { pages: 6, last: 'بعد الاطلاع على سجلات محكمة الاستئناف تبين أن الحكم لم يطعن عليه' }), 'صيغة تنفيذية + شهادة بعدم حصول استئناف');
assert.equal(T(amir + 'حكمت المحكمة باعتبار الدعوى كأن لم تكن', { pages: 2, last: 'لم يطعن عليه' }), 'حكم كأن لم يكن', 'What the judgment decided before the papers after it');
assert.equal(T(amir + 'المحكمة الكلية', { pages: 4, last: 'حكمت المحكمة بإلزام المدعى عليه' }), 'حكم أول درجة');
// Dates as the office writes them, only on the papers of a session.
assert.equal(scanPaperDate('قرار جلسة', 'العملية 1 2026-11-24 جلسة - الجلسة القادمة 2 2026-11-10 جلسة 3 2026-09-13 اعلان', '12-11-2026'), '10-11-2026', 'The latest session up to the scan, not the next');
assert.equal(scanPaperDate('صحيفة دعوى منا', slip + ' تاريخ الجلسة 2027-07-15', '3-11-2026'), '2-11-2026', 'The day the case was entered');
assert.equal(scanPaperDate('حافظة منا', 'حافظة مستندات جلئسة 2026/11/24', '23-11-2026'), '24-11-2026', 'A bundle for the coming session, «جلسة» misread');
assert.equal(scanPaperDate('مذكرة الخصم', 'مذكرة بدفاع الموافق 2026/11/4', '7-11-2026'), '4-11-2026');
assert.equal(scanPaperDate('مذكرة منا', 'مذكرة بدفاع الموافق 756/11/5', '9-11-2026'), '9-11-2026', 'No impossible year: the day of the scan');
assert.equal(scanPaperDate('حكم أول درجة', 'جلسة 2026/11/4', '7-11-2026'), '', 'No date on a judgment');

// The court's blue stamps (lib/stamp-ink.ts), read on their own: readings as the reader gives them, misreadings kept.
const execStamp = 'وزارة العدل المحكمة الكلية الصيعة التميدية على الجهة التى ينا بها السميد ان يبادر يه متى طلب سنها. وملى كل سلطة ان تعين على إجرائه ولو باستعمال القوة الجبرية';
const execStamp2 = 'الصلفه اللنفينية جح على الحهه الي يباط بها التعيد ال ببادر له منى طب مها. وعلى كل لطة أن نعين على جراده';
const copyStamp = 'صورة طابق الأصل, سلمت 9 الو جهة للإصلان بتاريغ التوقيع';
const copyStamp2 = 'صورة طنبق الاوك سبلمت را انوكي التوقيع';
assert.equal(stampKind(execStamp), 'صيغة تنفيذية');
assert.equal(stampKind(execStamp2), 'صيغة تنفيذية', 'Badly read, still several of its phrases');
assert.equal(stampKind('الصيقة لناشضدذية ال عليالجهة ان تعادر اليه منى طلف مند كل ملطة ان بمين على حرا و استعمال القوة الجدرية مني ويه لك طبقا للفادو التوقيع'), 'صيغة تنفيذية', '«طبقاً للقانون» is not «طبق الأصل»');
assert.equal(stampKind(copyStamp), 'صورة طبق الاصل للاعلان');
assert.equal(stampKind(copyStamp2), 'صورة طبق الاصل للاعلان');
assert.equal(stampKind('وزارة العدل محكمة محافظة العاصمة'), '', 'A round seal alone says neither');
assert.equal(stampKind(''), '');
const plain = 'باسم حضرة صاحب السمو أمير دولة الكويت المحكمة الكلية بالجلسة المنعقدة علنا';
assert.equal(scanTitle(plain, { pages: 4, last: 'حكمت المحكمة بإلزام المدعى عليه', stamps: execStamp }), 'صيغة تنفيذية');
assert.equal(scanTitle(plain, { pages: 4, last: 'حكمت المحكمة بإلزام المدعى عليه', stamps: copyStamp }), 'صورة طبق الاصل للاعلان');
assert.equal(scanTitle(plain, { pages: 4, last: 'حكمت المحكمة بإلزام المدعى عليه', stamps: 'وزارة العدل محكمة' }), 'حكم أول درجة', 'No readable stamp: as before');
assert.equal(scanTitle(plain, { pages: 5, last: 'شهادة بأن الحكم لم يطعن عليه بالاستئناف', stamps: execStamp }), 'صيغة تنفيذية + شهادة بعدم حصول استئناف', 'The certificate with it still names both');
assert.equal(scanTitle('State Of Kuwait Court of Appeal باسم حضرة صاحب السمو أمير دولة الكويت', { pages: 3, stamps: copyStamp }), 'حكم استئناف', 'The court first');

// Finding the stamps on a drawn page: blue ink apart from black print, grey paper and specks.
assert.ok(stampInk(40, 90, 200) && !stampInk(30, 30, 35) && !stampInk(200, 200, 210) && !stampInk(200, 40, 60), 'Blue, not black, grey paper or red');
const W = 400, H = 300, px = new Uint8ClampedArray(W * H * 4).fill(255);
const paint = (x0, y0, w, h, [r, g, b], every = 1) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x += every) { const i = (y * W + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; } };
paint(20, 20, 360, 40, [20, 20, 25], 2);   // the black print
paint(200, 120, 160, 100, [40, 90, 200], 3); // a blue stamp
paint(30, 250, 6, 6, [40, 90, 200]);       // a blue speck
const boxes = inkBoxes(px, W, H, 10);
assert.equal(boxes.length, 1, 'One stamp: the print and the speck are not stamps');
assert.deepEqual([boxes[0].x, boxes[0].y, boxes[0].width, boxes[0].height], [200, 120, 160, 100]);
const pic = inkPicture(px, W, H, boxes[0], 5);
assert.deepEqual([pic.width, pic.height], [170, 110]);
assert.equal(pic.data[(5 * 170 + 5) * 4], 0, 'The stamp\'s ink drawn black');
assert.equal(pic.data[(5 * 170 + 6) * 4], 255, 'Between its strokes, white');
assert.equal(pic.data[0], 255, 'Its margin white');
assert.deepEqual(inkBoxes(new Uint8ClampedArray(16 * 4).fill(255), 4, 4, 10), [], 'A page smaller than a square');

console.log('Passed scan names: kinds as the office names them (judgments by what they decided, receipts, executory formulas, the court\'s blue stamps), session dates, whose bundle or memo, codes from the automated number or the full name, no guesses, and names in the office\'s way with Mawatheeq\'s codes.');

// A case's folder on the share: its code first, then a folder carrying the code or its numbers as a whole word.
{
  const folders = ['2344', '2344 عبدالرحمن', '23440', 'ملف 2344', '254785660', '12344', '2345'];
  assert.deepEqual(caseFolderMatches(folders, { code: '2344', autoNumber: '254785660', caseNumber: '2026/1245' }), ['2344', '2344 عبدالرحمن', 'ملف 2344', '254785660']);
  assert.deepEqual(caseFolderMatches(folders, { code: '٢٣٤٥' }), ['2345']);
  assert.deepEqual(caseFolderMatches(folders, { code: '' }), []);
  console.log('Passed case folders: each case finds its own folder on the share, never a longer number.');
}
