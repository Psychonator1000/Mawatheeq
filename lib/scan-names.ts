// Naming the day's scans (owner, 16 November 2026: «we name files based on what they are and give them the code that is
// most of the time written on the scan»). The scanner names them DOC001, DOC002…; the first page, read on this computer,
// tells what each one is (a session note, a judgment, a memo…) and usually which case: the court's automated number or
// the other party's name, found in the case register, gives the code. The code written by hand on the paper is not read;
// what is suggested is only filled in, and the person checks it before saving.
import { normalizeSearch } from './case-browse.ts';
import { INSURANCE_CODE_PREFIX, caseCode } from './domain.ts';

/**
 * The kinds of document the office files, named as the office names them (owner, 23 November 2026: the boss commented on
 * the names; learnt from the 1,599 scans named by hand in the daily-scan folder, and from 149 of them read here and put
 * beside the names people gave them). Each is told by its heading; the kind whose words come first on the page wins (a
 * session note mentions memos and bundles, an expert's report the bundles it received). Some are then told apart further
 * (scanTitle): whose paper it is, what a judgment decided (on its last page), and a claim from a whole case file.
 */
const KINDS: [string, RegExp][] = [
  // Paid through the court's site («تمت عملية الدفع بنجاح»), whatever it paid for.
  ['سداد الكتروني', /تمت\s*عمليه\s*الدفع|نظام\s*الدفع|نتيجه\s*العمليه/],
  // The court's certificates («تشهد المحكمة …»): told apart in scanTitle.
  ['شهادة', /تش\S{0,2}[دت]\s*(ال)?محكمه|تش\S{0,2}[دت]\s*ادا?\s*ر?ه\s*كتاب|شهاده\s*ب(قرار|عدم)|يوجد\s*بسجلاتها|الشهادات\s*المستخرجه|عدم\s*حص\S{0,2}ول|[مت]ن?طوق\s*(ال)?حكم|(^|\s)م?[نت]طوق(\s|$)|سجلات\s*محكمه/],
  ['اخطار بورود تقرير خبير', /اخطار\s*[بتن]ورود|[بت]+ورود\s*تقرير|pci3333/],
  // Its heading often misread («نوقة هضور», «حضور عن يوم» alone); «قرار آخر جلسة» is on no other document.
  ['نوتة حضور جلسة', /نو[تق]ه\s*[حه]ضور|نو[تق]ه\s*جلسه|[حه]ضور\s+(\S+\s+)?يوم|قرار\s*اخر\s*جلسه/],
  // The court's site page of a case: its sessions, the last decision first.
  ['قرار جلسة', /معلومات\s*القضيه|e[sc]?[sc]rvices|viewresults/],
  // The court's slip of a case entered in its schedule («بيانات القضية في جدول المحكمة … اسم السكرتير»): a claim of ours,
  // a grievance, a cassation appeal or a whole case file (scanTitle).
  ['قيد دعوى', /بيا\S*\s*(ال)?قض|جد\s*ول\s*(ال)?محكمه|اسم\s*(ال)?سكرتير|ريخ\s*\S{0,2}تسجيلها|رقم\s*القضيه\s*في\s*(ال)?محكمه/],
  // A claim as served on the other side («إنه في يوم … بناء على طلب … مندوب الإعلان»).
  ['صحيفة اعلان جلسة', /مندوب\s*(ال)?اعلان|منسدوب|بناء\s*(علي\s*)?طلب|انه\s*في\s*ي\s*و?م/],
  ['ملف جنحة', /صحيفه\s*ا[تن]هام|الادعاء\s*العام|المتهم\s*:/],
  ['ايصال تحصيل', /ايصال\s*تحصيل|الرسوم\s*القضائي|رقم\s*الايصال|امين\s*الصندوق|تاريخ\s*الاجراء|القسم\s*المنفذ|مدير\s*اداره\s*الرسوم/],
  // The bundle's heading is set in a decorated font the reader often garbles after «حافظة» (owner, 16 November 2026).
  ['حافظة', /حافظ\S*\s*مست|حافظه|بيان\s*المستن/],
  ['مذكرة', /مذ[كص]ره|بدفاع|(المحدد|والمحدد|والممدد)\s*لنظر(ها|ه)|لنظره\s*جلسه|نيابه\s*التم|(^|\s)(را)?ي\s*نيابه/],
  ['تقرير ادارة الخبراء', /الاداره\s*العامه\s*للخبراء|تقرير\s*الخبير|department\s*of\s*[er]xperts/],
  ['طلب', /الموضوع\s*:?-?\s*طلب|المستشار\S*\s*\/?\s*رئيس\s*(ال)?دائره/],
  ['صحيفة دعوى منا', /صحيفه/],
  ['مرفقات أمر أداء', /استصدار|امر\s*اداء/],
  ['معلومات مدنية', /المعلومات\s*المدنيه|civil information|بيانات\s*فرد/],
  // The office's own case sheet without its heading («اسم الخصم … موضوع الدعوى … تاريخ الورود»).
  ['ملف الدعوى', /اسم\s*الخصم[\s\S]{0,200}موضوع\s*الدعوي/],
  // A judgment, its heading often misread («باسم حضرة صاحب pad)», «المتعقدة علنا», «مدر الحكم»): the Amir's name under it
  // still tells. Which judgment, in scanTitle.
  ['حكم', /صدر\s*الحكم|محكمه\s*التمييز\s*قرار|غرفه\s*المشوره|بالجلسه\s*المنعقده|باسم\s*(حضره\s*)?صاحب\s*السمو|امير\s*دوله\s*الكوي|الشي[خح]\s*\/?\s*مشعل\s*الاحمد|المت?[نت]عقده\s*علنا|court of appeal/],
  ['صورة طبق الاصل للاعلان', /صوره\s*طبق|طبق\s*الاصل|للاعلان/],
  // Its heading lost altogether: the bundle's table columns still tell it.
  ['حافظة', /موضوع\s*المستند|تاريخ\s*المستند|عدد\s*الاوراق|بيان\s*المستند/],
];
/** What a judgment is, as the office names it: by its court, then by what its last page (its ruling and stamps) says. */
const JUDGMENTS: [string, RegExp][] = [
  ['تصحيح الخطأ المادي في الحكم', /تصحيح\s*(ال)?خطا\s*(ال)?مادي/],
  ['حكم استجواب', /باستجواب|استجواب/],
  ['حكم كأن لم يكن', /كان\s*لم\s*[يت]كن/],
  // Its ruling sets the expert's task («مأمورية»); «ندب» or «الخبراء» alone are in final judgments too.
  ['حكم احالة لادارة الخبراء', /ماموري/],
  ['حكم عدم اختصاص واحالة', /بعدم\s*اختصاص/],
];
/** Whether a paper is the office's own: its letterhead, address or lawyer. */
const OURS = /mawathe|مواثيق|موائيق|الشطي|qibla|القبله\s*سكوير/i;
/** The papers of a session, named with its date (d-m-yyyy); nothing else is («م حكم أول درجة كود 26»). */
export const DATED = ['نوتة حضور جلسة', 'نوتة حضور + قرار جلسة', 'قرار جلسة', 'حافظة منا', 'حافظة الخصم', 'وجه حافظة الخصم', 'مذكرة منا', 'مذكرة الخصم', 'صحيفة دعوى منا', 'صحيفة دعوى فرعية منا', 'صحيفة تظلم منا', 'صحيفة اعلان جلسة'];
/**
 * The date the office writes in a paper's name (d-m-yyyy), as it is on the paper: a session note's session, the latest
 * session on the court's page («قرار جلسة»), the session a bundle or memo is for («جلسة 2026/11/9»), the date the court
 * printed a case's slip; else `day` (the day it was scanned). Only for the papers of a session (DATED).
 */
export function scanPaperDate(title: string, text: string, day = ''): string {
  if (!DATED.includes(title)) return '';
  // A real date of these years only (a misread «756/11/5» is none), and none after the day of the scan.
  const t = digits(text), iso = (y: string, m: string, d: string) => /^20\d{2}$/.test(y) && +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '';
  const today = day ? iso(...(day.split('-').reverse() as [string, string, string])) : '9999-12-31';
  let found = '';
  if (title === 'قرار جلسة') {
    // The court's page lists the sessions and the next one: the decision is the latest session up to the day of the scan.
    const dates = [...t.matchAll(/(20\d{2})-(\d{1,2})-(\d{1,2})(?!\d)/g)].map(m => iso(m[1], m[2], m[3])).filter(d => d <= today).sort();
    found = dates.at(-1) || '';
  } else if (/^صحيفة (دعوى|تظلم)/.test(title)) {
    // The court's slip: the day the case was entered, written in full beside it.
    // The court's slip: the day the case was entered, written in full beside it; else the day it printed the slip.
    found = [t.match(/تسجيلها\s*:?\s*(20\d{2}-\d{2}-\d{2})/)?.[1], t.match(/(20\d{2}-\d{2}-\d{2})\s*:?\s*التاري/)?.[1], t.match(/التاري\S\s*:?\s*(20\d{2}-\d{2}-\d{2})/)?.[1], ...[...t.matchAll(/(20\d{2}-\d{2}-\d{2})/g)].map(x => x[1])]
      .map(d => d ? iso(...(d.split('-') as [string, string, string])) : '').find(d => d && d <= today) || '';
  } else if (isSessionNote(title)) found = scanDate(text, true).replace(/ /g, '-');
  else {
    // The session the paper is for («جلسة 2026/11/9», misread «جلئسة»; «الموافق 2026/11/4»; «لنظرها 2026/11/9»).
    const m = t.match(/(?:يوم|جل\S?س[ةه]|الموافق|لنظرها|لنظره)\s*:?\s*(\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/);
    // Prepared for a coming session, it may be days ahead of the scan.
    if (m) { const p = m[1].split(/[/-]/); found = p[0].length === 4 ? iso(p[0], p[1], p[2]) : iso(p[2], p[1], p[0]); }
  }
  return officeDate(found) || day;
}
/** Whether a name is a session note's (the office's «نوتة حضور جلسة», older «نوته جلسه»). */
export const isSessionNote = (title: string) => /^نوته\s*(حضور|جلسه)/.test(normalizeSearch(title.replace(/^[مت]\.?\s+/, '')));
/** The names offered while typing, so the same kind is always spelled the same way. */
export const SCAN_KINDS = ['نوتة حضور جلسة', 'نوتة حضور + قرار جلسة', 'قرار جلسة', 'حافظة منا', 'وجه حافظة الخصم', 'حافظة الخصم', 'مذكرة منا', 'مذكرة الخصم',
  'مذكرة تمييز', 'صحيفة دعوى منا', 'صحيفة دعوى فرعية منا', 'صحيفة تظلم منا', 'صحيفة اعلان جلسة', 'صحيفة الخصم', 'ملف الدعوى', 'حكم أول درجة', ...JUDGMENTS.map(j => j[0]),
  'حكم استئناف', 'حكم تمييز', 'صيغة تنفيذية', 'صيغة تنفيذية + شهادة بعدم حصول استئناف', 'صورة طبق الاصل للاعلان', 'شهادة بقرار جلسة', 'شهادة بعدم حصول استئناف',
  'شهادة منطوق حكم', 'تقرير ادارة الخبراء', 'اخطار بورود تقرير خبير', 'ايصال سداد امانة خبير', 'سداد الكتروني', 'مرفقات أمر أداء', 'معلومات مدنية', 'طلب تجديد من الوقف',
  'طلب', 'ملف جنحة'];

const digits = (s: string) => s.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));

/** What a scan is, from its first page's text (its heading first, then the whole page). */
export function scanKind(text: string) {
  const t = normalizeSearch(text), head = t.slice(0, 400);
  // The heading: of the kinds found near the top, the one written first.
  // A memo's own heading wins over what it answers (the experts' department named above «مذكرة بدفاع»).
  const memo = head.search(/مذ[كص]ره\s*(ب|ب?دفاع|ختامي|تعقيب)/), note = head.search(KINDS.find(k => k[0] === 'نوتة حضور جلسة')![1]);
  if (memo >= 0 && (note < 0 || memo < note)) return 'مذكرة';
  let best = '', at = Infinity;
  for (const [name, re] of KINDS) { const m = head.match(re); if (m && m.index! < at) { at = m.index!; best = name; } }
  if (best) return best;
  for (const [name, re] of KINDS) if (re.test(t)) return name;
  return '';
}

/** The session the scan is for («عن يوم 2026/11/16», «جلسة 2026/11/16»), as «16 11 2026»; empty when none is written. */
export function scanDate(text: string, anyDate = false) {
  const t = digits(text), date = '(\\d{4}[/-]\\d{1,2}[/-]\\d{1,2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4})';
  // A session note's heading is its date even when the word before it is misread («عن ايهم 2026/11/16»).
  const m = t.match(new RegExp('(?:يوم|جلس[ةه])\\s*:?\\s*' + date)) || (anyDate ? t.match(new RegExp('(?<!\\d)' + date + '(?!\\d)')) : null);
  if (!m) return '';
  const p = m[1].split(/[/-]/), [y, mo, d] = p[0].length === 4 ? p : [p[2], p[1], p[0]];
  const year = Number(y), month = Number(mo), day = Number(d);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${day} ${month} ${year}`;
}

type CaseLike = { code?: unknown; insurance?: unknown; autoNumber?: unknown; opponent?: unknown; client?: unknown; clientEntityName?: unknown; archived?: boolean };
const wordsOf = (s: unknown) => normalizeSearch(String(s ?? '')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(w => w.length > 1);
// Parts of a name that tell nobody apart.
const COMMON = new Set(['بن', 'بنت', 'ابن', 'عبد', 'ال', 'شركه', 'شركة', 'مؤسسه', 'للتجاره', 'العامه', 'والمقاولات', 'ذ.م.م', 'ذمم']);
const bare = (w: string) => w.length > 4 && w.startsWith('ال') ? w.slice(2) : w;
/** Whether two words differ by at most one letter (the reader's usual slip: a letter missed, added or misread). */
function near(a: string, b: string) {
  if (a === b) return true;
  // Short names are told apart by one letter (محمد, احمد): only longer words are forgiven a slip.
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0, j = 0, slips = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++slips > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return slips + (a.length - i) + (b.length - j) <= 1;
}
/**
 * The case a scan is about (owner, 16 November 2026: «link the names to an actual existing case, if there is not actual
 * existing case that has these names then leave the code empty»): the automated number written on the page; else the
 * other party's name, nearly every part of it on the page (a letter misread forgiven), the client's name on the page
 * deciding between cases that fit equally. Only one answer counts: two cases that fit as well, with different codes, give
 * none.
 */
export function scanCase<C extends CaseLike>(text: string, cases: C[]): C | undefined {
  const withCode = cases.filter(c => !c.archived && caseCode(c));
  const numbers = new Set(digits(text).match(/(?<!\d)\d{9,10}(?!\d)/g) || []);
  const one = (list: C[]) => new Set(list.map(caseCode)).size === 1 ? list[0] : undefined;
  if (numbers.size) {
    const hit = withCode.filter(c => { const n = digits(String(c.autoNumber ?? '')).replace(/\D/g, ''); return n.length >= 9 && numbers.has(n); });
    if (hit.length) return one(hit);
  }
  const page = wordsOf(text), seen = new Map<string, number[]>();
  // Where a word of a name stands on the page (the places of the words it nearly is).
  const at = (w: string) => {
    let hit = seen.get(w);
    if (!hit) { const b = bare(w); hit = page.flatMap((p, i) => near(bare(p), b) ? [i] : []); seen.set(w, hit); }
    return hit;
  };
  const onPage = (w: string) => at(w).length > 0;
  // The parts found together, as a name is written (not a first name here and a family name there).
  const together = (name: string[], need: number) => {
    const span = name.length + 2;
    for (const start of name.flatMap(at)) {
      // Each part on a word of its own.
      const used = new Set<number>();
      for (const w of name) { const i = at(w).find(i => i >= start && i < start + span && !used.has(i)); if (i !== undefined) used.add(i); }
      if (used.size >= need) return true;
    }
    return false;
  };
  let best: { c: C; score: number; client: boolean }[] = [];
  for (const c of withCode) {
    const name = [...new Set(wordsOf(c.opponent).filter(w => !COMMON.has(w)))];
    if (name.length < 2) continue;
    const found = name.filter(onPage).length;
    // Three parts of the name at least (both when it has only two), and no more than one missing.
    if (found < Math.min(3, name.length) || name.length - found > 1 || !together(name, found)) continue;
    const score = found / name.length, who = [...new Set([...wordsOf(c.client), ...wordsOf(c.clientEntityName)].filter(w => !COMMON.has(w) && w.length > 2))];
    const client = who.length > 0 && who.filter(onPage).length >= Math.min(2, who.length);
    best.push({ c, score, client });
  }
  if (!best.length) return undefined;
  const top = Math.max(...best.map(b => b.score));
  best = best.filter(b => b.score === top);
  if (best.some(b => b.client)) best = best.filter(b => b.client);
  return one(best.map(b => b.c));
}

/**
 * A session note's date checked against the day it was scanned (owner's batch of 18 November 2026: «2026/11/18» with the
 * month gone over in pen read as «2026/4/18»): the same day of the month but months away from the scan is the scan's own
 * day; anything else is kept as written. Both as yyyy-mm-dd; `scanned` is when the scanner saved the file.
 */
export function sessionNearScan(session: string, scanned: number) {
  const m = session.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m || !scanned) return session;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(new Date(scanned));
  const gap = Math.abs(Date.parse(session) - Date.parse(day)) / 864e5;
  return gap > 62 && m[3] === day.slice(8, 10) ? day : session;
}

/**
 * What the court's blue stamps on a judgment say (lib/stamp-ink.ts), as the reader gives them, misreadings kept: the
 * executory form («الصيغة التنفيذية: يجب على الجهة التي يناط بها التنفيذ أن تبادر إليه متى طلب منها، وعلى كل سلطة أن
 * تعين على إجرائه ولو باستعمال القوة الجبرية متى طلب منها ذلك طبقاً للقانون») or a copy for service («صورة طبق الأصل
 * سلمت … للإعلان بتاريخ … التوقيع»). Several of its phrases are needed, since a stamp reads badly; '' when neither.
 */
const EXEC_STAMP = [/الص[يرل]\S{1,3}\s/, /الت\S{2,4}[دذ]ي[هة]/, /[سم]لط[هة]/, /[طص]ل\S\s*\S?[مس]\S?[نم]?ها|م[نت]ي\s+طلب/, /الجبري|العبري|الجدري|الحسبري|الصبري|القو[هي]\s/,
  /علي\s+ال?[جح]ه/, /[يب][نب]اط|ينا[مط]?\s+بها|يرام\s+بي/, /[تيبنف]ب?ادر/, /[يب][جح]ب\s+علي|جح\s+علي/];
const COPY_STAMP = [/صور[هت]\s/, /طبق\s+ال|طابق\s|[لط]\S?بق\s+الا|الا\S?صل|الاصل/, /س\S?لم[تهة]/, /لل[اإ]\S{0,2}لان|\sعلان|للاعلان/];
export function stampKind(stamps: string): '' | 'صيغة تنفيذية' | 'صورة طبق الاصل للاعلان' {
  const t = ' ' + normalizeSearch(stamps).replace(/\s+/g, ' ') + ' ';
  const exec = EXEC_STAMP.filter(re => re.test(t)).length, copy = COPY_STAMP.filter(re => re.test(t)).length;
  if (exec >= 2 && exec > copy) return 'صيغة تنفيذية';
  if (copy >= 2 && copy > exec || copy >= 1 && !exec) return 'صورة طبق الاصل للاعلان';
  return '';
}

/**
 * What a scan is, as the office names it (owner, 23 November 2026), from its first page and, when read, how many pages it
 * has and its last page (a judgment's ruling and the stamps of its copies are there). Its date and code are added after.
 */
export function scanTitle(text: string, scan: { pages?: number; last?: string; stamps?: string } = {}) {
  const kind = scanKind(text), t = normalizeSearch(text), last = normalizeSearch(scan.last || ''), both = t + ' ' + last, ours = OURS.test(text);
  if (kind === 'شهادة') return /م?[نت]طوق/.test(t.slice(0, 200)) || /شهاده\s*م?[نت]طوق|يوجد\s*بسجلاتها[\s\S]{0,400}صدر\s*الحكم/.test(t) ? 'شهادة منطوق حكم' : /لم\s*يطعن|عدم\s*حص\S{0,2}ول|سجلات\s*محكمه\s*الاست/.test(t) ? 'شهادة بعدم حصول استئناف' : 'شهادة بقرار جلسة';
  if (kind === 'قيد دعوى') return /تظلم/.test(t) ? 'صحيفة تظلم منا' : /محكمه\s*التمييز|التمييز/.test(t) ? 'مذكرة تمييز' : (scan.pages || 1) > 6 ? 'ملف الدعوى' : 'صحيفة دعوى منا';
  if (kind === 'صحيفة اعلان جلسة' || (kind === 'صحيفة دعوى منا' && /مندوب\s*(ال)?اعلان|منسدوب|بناء\s*(علي\s*)?طلب|انه\s*في\s*ي\s*و?م|ادخال\s*خصم|دعوي\s*[فق]رعيه/.test(t))) return /دعوي\s*[فق]رعيه|صحيفه\s*\S*\s*[فقش]رعيه/.test(t) ? 'صحيفة دعوى فرعية منا' : /ادخال\s*خصم/.test(t) || !ours ? 'صحيفة الخصم' : 'صحيفة اعلان جلسة';
  // A receipt from the experts' department is still a receipt.
  if (kind === 'تقرير ادارة الخبراء' && /ايصال\s*(سداد|تحصيل)/.test(t.slice(0, 400))) return 'ايصال سداد امانة خبير';
  if (kind === 'ايصال تحصيل') return /اما[نت]ه|خبي?ر|ضير/.test(t) ? 'ايصال سداد امانة خبير' : 'مرفقات أمر أداء';
  if (kind === 'حافظة') return ours ? 'حافظة منا' : 'وجه حافظة الخصم';
  if (kind === 'مذكرة') return /نيابه\s*التم|(^|\s)(را)?ي\s*نيابه|في\s*الطعن\s*رقم|الطعن\s*بالتمييز/.test(t) ? 'مذكرة تمييز' : ours ? 'مذكرة منا' : 'مذكرة الخصم';
  if (kind === 'طلب') return /تجديد[\s\S]{0,60}الوقف/.test(t) ? 'طلب تجديد من الوقف' : kind;
  if (kind === 'حكم') {
    if (/التمييز|دائره\s*الطعون|court of cassation/.test(t.slice(0, 600))) return 'حكم تمييز';
    if (/court of appeal|محكمه\s*الاستئناف/.test(t.slice(0, 600))) return 'حكم استئناف';
    // A copy of a judgment: its stamps on the last page tell what it was taken for.
    // What the judgment itself decided, on its first page, before the papers filed after it.
    const own = JUDGMENTS.find(([name, re]) => name !== 'حكم احالة لادارة الخبراء' && re.test(t));
    if (own) return own[0];
    // Its last page a certificate that nobody appealed: the executory copy with it, as the office files them together.
    if (/لم\s*يطعن|عدم\s*حص\S{0,2}ول|سجلات\s*محكمه\s*الاست/.test(last)) return 'صيغة تنفيذية + شهادة بعدم حصول استئناف';
    // Its blue stamps, read on their own: an executory copy or a copy for service.
    const stamp = stampKind(scan.stamps || '');
    if (stamp) return stamp;
    if (/الصيغه\s*التنفيذيه|يناط\s*بها\s*التنفيذ/.test(both)) return 'صيغة تنفيذية';
    if (/صوره\s*طبق\s*الاصل|طبق\s*الاصل|للاعلان/.test(last)) return 'صورة طبق الاصل للاعلان';
    // A referral sets the expert to work and keeps the case open («يودع الخبير تقريره», «أبقت الفصل»); a final judgment
    // only quotes his task.
    const referral = /يودع\s*الخبير|يقدم\s*الخبير|امام\s*الخبير|ابقت\s*الفصل/.test(both);
    return JUDGMENTS.find(([name, re]) => re.test(both) && (name !== 'حكم احالة لادارة الخبراء' || referral))?.[0] || 'حكم أول درجة';
  }
  return kind;
}

/**
 * The name the office gives a scan (owner, 23 November 2026, from the names typed by hand in its daily-scan folder): «م»
 * for a case and «ت» for an insurance case, what the paper is, the session's date (d-m-yyyy) for the papers of a session,
 * then «كود» and the case's code in Mawatheeq: «م حافظة منا 18-11-2026 كود 913», «ت حكم أول درجة كود 845». Without a
 * code, what the paper is alone.
 */
export function officeName(title: string, code: string): string {
  const what = title.trim().replace(/^[مت]\.?\s+/, '').replace(/\s*كود\s*\S*\s*$/, '').replace(/\s+/g, ' ').trim();
  const c = code.trim();
  if (!c) return what;
  const insurance = c.startsWith(INSURANCE_CODE_PREFIX);
  return `${insurance ? 'ت' : 'م'} ${what} كود ${insurance ? c.slice(INSURANCE_CODE_PREFIX.length) : c}`;
}
/** A name in the office's way read back into what the paper is and its code; null when it is not one. */
export function splitOfficeName(name: string): { title: string; code: string } | null {
  const stem = name.replace(/(\s*\(\d+\))?\.[a-z0-9]{2,5}$/i, '').trim();
  const m = stem.match(/^([مت])\.?\s+\.?\s*(.*?)\s*كود\s*([^\s.]+)\s*$/);
  return m ? { title: m[2].trim(), code: m[1] === 'ت' && !m[3].startsWith(INSURANCE_CODE_PREFIX) ? INSURANCE_CODE_PREFIX + m[3] : m[3] } : null;
}
/** A date as the office writes it in a name: «18-11-2026» (no leading zeros), from «18 11 2026» or 2026-11-18. */
export function officeDate(d: string): string {
  const p = d.trim().split(/[\s/-]+/).map(Number);
  if (p.length !== 3 || p.some(n => !n)) return '';
  const [day, month, year] = p[0] > 31 ? [p[2], p[1], p[0]] : p;
  return `${day}-${month}-${year}`;
}
