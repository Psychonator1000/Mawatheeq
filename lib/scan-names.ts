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
  ['سداد الكتروني', /تمت\s*عمليه\s*الدفع|نظام\s*الدفع\s*ال/],
  // The court's certificates («تشهد المحكمة …»): told apart in scanTitle.
  ['شهادة', /تشه[دت]\s*(ال)?محكمه|[مت]ن?طوق\s*(ال)?حكم|^\W*\S*\s*[مت]ن?طوق|سجلات\s*محكمه\s*الاستئناف/],
  ['اخطار بورود تقرير خبير', /اخطار\s*[بتن]ورود/],
  // Its heading often misread («نوقة هضور», «حضور عن يوم» alone); «قرار آخر جلسة» is on no other document.
  ['نوتة حضور جلسة', /نو[تق]ه\s*[حه]ضور|نو[تق]ه\s*جلسه|[حه]ضور\s+(\S+\s+)?يوم|قرار\s*اخر\s*جلسه/],
  // The court's site page of a case: its sessions, the last decision first.
  ['قرار جلسة', /معلومات\s*القضيه|e[sc]?[sc]rvices|viewresults/],
  // The court's slip of a case entered in its schedule («بيانات القضية في جدول المحكمة … اسم السكرتير»): a claim of ours,
  // a grievance, a cassation appeal or a whole case file (scanTitle).
  ['قيد دعوى', /بيا\S*\s*(ال)?قض|جد\s*ول\s*(ال)?محكمه|اسم\s*(ال)?سكرتير|تاريخ\s*تسجيلها|ا?ريخ\s*تسجيلها|jdp[a-z0-9]{3,}|pci40/],
  // A claim as served on the other side («إنه في يوم … بناء على طلب … مندوب الإعلان»).
  ['صحيفة اعلان جلسة', /مندوب\s*(ال)?اعلان|منسدوب|بناء\s*(علي\s*)?طلب|انه\s*في\s*ي\s*و?م/],
  ['ملف جنحة', /صحيفه\s*ا[تن]هام|الادعاء\s*العام|المتهم\s*:/],
  ['ايصال تحصيل', /ايصال\s*تحصيل|الرسوم\s*القضائي|رقم\s*الايصال|امين\s*الصندوق/],
  // The bundle's heading is set in a decorated font the reader often garbles after «حافظة» (owner, 16 November 2026).
  ['حافظة', /حافظ\S*\s*مست|حافظه/],
  ['مذكرة', /مذ[كص]ره|بدفاع|(المحدد|والمحدد|والممدد)\s*لنظر(ها|ه)|لنظره\s*جلسه/],
  ['تقرير ادارة الخبراء', /الاداره\s*العامه\s*للخبراء|تقرير\s*الخبير|department\s*of\s*[er]xperts/],
  ['طلب', /الموضوع\s*:?-?\s*طلب|المستشار\S*\s*\/?\s*رئيس\s*(ال)?دائره/],
  ['صحيفة دعوى منا', /صحيفه/],
  ['مرفقات أمر أداء', /استصدار|امر\s*اداء/],
  ['معلومات مدنية', /المعلومات\s*المدنيه|civil information|بيانات\s*فرد/],
  // The office's own case sheet without its heading («اسم الخصم … موضوع الدعوى … تاريخ الورود»).
  ['ملف الدعوى', /اسم\s*الخصم[\s\S]{0,200}موضوع\s*الدعوي/],
  // A judgment, its heading often misread («باسم حضرة صاحب pad)», «المتعقدة علنا», «مدر الحكم»): the Amir's name under it
  // still tells. Which judgment, in scanTitle.
  ['حكم', /صدر\s*الحكم|بالجلسه\s*المنعقده|باسم\s*(حضره\s*)?صاحب\s*السمو|امير\s*دوله\s*الكوي|الشي[خح]\s*\/?\s*مشعل\s*الاحمد|المت?[نت]عقده\s*علنا|court of appeal/],
  ['صورة طبق الاصل للاعلان', /اعلان/],
  // Its heading lost altogether: the bundle's table columns still tell it.
  ['حافظة', /موضوع\s*المستند|تاريخ\s*المستند|عدد\s*الاوراق|بيان\s*المستند/],
];
/** What a judgment is, as the office names it: by its court, then by what its last page (its ruling and stamps) says. */
const JUDGMENTS: [string, RegExp][] = [
  ['تصحيح الخطأ المادي في الحكم', /تصحيح\s*(ال)?خطا\s*(ال)?مادي/],
  ['حكم استجواب', /باستجواب|استجواب/],
  ['حكم كأن لم يكن', /كان\s*لم\s*[يت]كن/],
  ['حكم احالة لادارة الخبراء', /(ندب|احاله|احالت|باحاله)[\s\S]{0,80}الخبراء/],
  ['حكم عدم اختصاص واحالة', /بعدم\s*اختصاص/],
];
/** Whether a paper is the office's own: its letterhead, address or lawyer. */
const OURS = /mawathe|مواثيق|موائيق|الشطي|qibla|القبله\s*سكوير/i;
/** The papers of a session, named with its date (d-m-yyyy); nothing else is («م حكم أول درجة كود 26»). */
export const DATED = ['نوتة حضور جلسة', 'نوتة حضور + قرار جلسة', 'قرار جلسة', 'حافظة منا', 'حافظة الخصم', 'وجه حافظة الخصم', 'مذكرة منا', 'مذكرة الخصم', 'صحيفة دعوى منا', 'صحيفة دعوى فرعية منا', 'صحيفة تظلم منا', 'صحيفة اعلان جلسة'];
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
 * What a scan is, as the office names it (owner, 23 November 2026), from its first page and, when read, how many pages it
 * has and its last page (a judgment's ruling and the stamps of its copies are there). Its date and code are added after.
 */
export function scanTitle(text: string, scan: { pages?: number; last?: string } = {}) {
  const kind = scanKind(text), t = normalizeSearch(text), last = normalizeSearch(scan.last || ''), both = t + ' ' + last, ours = OURS.test(text);
  if (kind === 'شهادة') return /[مت]ن?طوق/.test(t.slice(0, 200)) || /شهاده\s*[مت]نطوق/.test(t) ? 'شهادة منطوق حكم' : /لم\s*يطعن|عدم\s*حصول|سجلات\s*محكمه\s*الاستئناف/.test(t) ? 'شهادة بعدم حصول استئناف' : 'شهادة بقرار جلسة';
  if (kind === 'قيد دعوى') return /تظلم/.test(t) ? 'صحيفة تظلم منا' : /محكمه\s*التمييز|التمييز/.test(t) ? 'مذكرة تمييز' : (scan.pages || 1) > 6 ? 'ملف الدعوى' : 'صحيفة دعوى منا';
  if (kind === 'صحيفة اعلان جلسة') return /دعوي\s*فرعيه/.test(t) ? 'صحيفة دعوى فرعية منا' : /ادخال\s*خصم/.test(t) || !ours ? 'صحيفة الخصم' : kind;
  if (kind === 'ايصال تحصيل') return /اما[نت]ه|امانةه/.test(t) ? 'ايصال سداد امانة خبير' : 'مرفقات أمر أداء';
  if (kind === 'حافظة') return ours ? 'حافظة منا' : 'وجه حافظة الخصم';
  if (kind === 'مذكرة') return /نيابه\s*التم|راي\s*نيابه|في\s*الطعن\s*رقم|التمييز/.test(t) ? 'مذكرة تمييز' : ours ? 'مذكرة منا' : 'مذكرة الخصم';
  if (kind === 'طلب') return /تجديد[\s\S]{0,60}الوقف/.test(t) ? 'طلب تجديد من الوقف' : kind;
  if (kind === 'حكم') {
    if (/التمييز|دائره\s*الطعون|court of cassation/.test(t.slice(0, 600))) return 'حكم تمييز';
    if (/court of appeal|محكمه\s*الاستئناف/.test(t.slice(0, 600))) return 'حكم استئناف';
    // A copy of a judgment: its stamps on the last page tell what it was taken for.
    const formula = /الصيغه\s*التنفيذيه|يناط\s*بها\s*التنفيذ|تنفيذ\s*هذا\s*الحكم/.test(last), none = /لم\s*يطعن|عدم\s*حصول\s*استئناف/.test(both);
    if (formula) return none ? 'صيغة تنفيذية + شهادة بعدم حصول استئناف' : 'صيغة تنفيذية';
    if (/صوره\s*طبق\s*الاصل|طبق\s*الاصل|للاعلان/.test(last)) return 'صورة طبق الاصل للاعلان';
    return JUDGMENTS.find(([, re]) => re.test(both))?.[0] || 'حكم أول درجة';
  }
  return kind;
}

/**
 * Whose bundle or memo a scan is (the office's «حافظة منا» and «حافظة الخصم», «مذكرة منا» and «مذكرة الخصم»): the other
 * side's when the case's opponent is named as presenting it («مقدمة من …», «بدفاع …») and the office is not on it.
 */
export function scanSide(text: string, c?: CaseLike): 'منا' | 'الخصم' {
  const t = normalizeSearch(text);
  if (!c || /مواثيق|الشطي/.test(t)) return 'منا';
  const by = t.match(/(مقدمه?|بدفاع)\s*(من)?\s*:?\s*(ال?سيد[ه]?\s*\/?\s*)?([\s\S]{0,80})/);
  if (!by) return 'منا';
  // Only who presents it: the line stops at «ضد», at «مدعي…» or at «في الدعوى».
  const said = wordsOf(by[4].split(/\s(?:ضد|مدعي\S*|في\s+الدعوي)(?:\s|$)/)[0]), name = wordsOf(c.opponent).filter(w => !COMMON.has(w));
  return name.length && name.filter(w => said.some(s => near(bare(s), bare(w)))).length >= Math.min(2, name.length) ? 'الخصم' : 'منا';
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
