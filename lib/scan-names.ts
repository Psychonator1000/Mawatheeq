// Naming the day's scans (owner, 16 November 2026: «we name files based on what they are and give them the code that is
// most of the time written on the scan»). The scanner names them DOC001, DOC002…; the first page, read on this computer,
// tells what each one is (a session note, a judgment, a memo…) and usually which case: the court's automated number or
// the other party's name, found in the case register, gives the code. The code written by hand on the paper is not read;
// what is suggested is only filled in, and the person checks it before saving.
import { normalizeSearch } from './case-browse.ts';
import { caseCode } from './domain.ts';

/** The kinds of document the office files, in the order they are recognised (a session note mentions memos and bundles). */
const KINDS: [string, RegExp][] = [
  // Its heading often misread («نوقة هضور», «حضور عن يوم» alone); «قرار آخر جلسة» is on no other document.
  ['نوته جلسه', /نو[تق]ه\s*[حه]ضور|نو[تق]ه\s*جلسه|[حه]ضور\s+(\S+\s+)?يوم|قرار\s*اخر\s*جلسه/],
  // The bundle's heading is set in a decorated font the reader often garbles after «حافظة» (owner, 16 November 2026).
  ['حافظة مستندات', /حافظه/],
  ['مذكرة دفاع', /مذ[كص]ره/],
  ['تقرير خبير', /الاداره\s*العامه\s*للخبراء|تقرير\s*الخبير/],
  ['طلب', /الموضوع\s*:?-?\s*طلب|المستشار\S*\s*\/?\s*رئيس\s*(ال)?دائره/],
  ['صحيفة دعوى', /صحيفه/],
  ['طلب أمر أداء', /استصدار|امر\s*اداء/],
  ['بيانات مدنية', /المعلومات\s*المدنيه|civil information|بيانات\s*فرد/],
  // The court's case page; its print from the court's schedule («جدول المحكمة الكلية … اسم السكرتير»); and the office's
  // own case sheet (its heading lost: «اسم الخصم … موضوع الدعوى … تاريخ الورود»).
  ['بيانات القضية', /e[sc]?[sc]rvices|معلومات\s*القضيه|بيانات\s*القضيه|بيا\S*\s*القضيه|جد\s*ول\s*المحكمه\s*الكليه|اسم\s*السكرتير|اسم\s*الخصم[\s\S]{0,200}موضوع\s*الدعوي/],
  ['حكم استئناف', /court of appeal|محكمه\s*الاستئناف/],
  // A judgment's heading misread («باسم حضرة صاحب pad)», «المتعقدة علنا», «مدر الحكم»): the Amir's name under it still tells.
  ['حكم', /صدر\s*الحكم|بالجلسه\s*المنعقده|باسم\s*حضره\s*صاحب\s*السمو|امير\s*دوله\s*الكوي|الشي[خح]\s*\/?\s*مشعل\s*الاحمد|المت?[نت]عقده\s*علنا/],
  ['إعلان', /اعلان/],
  // Its heading lost altogether: the bundle's table columns still tell it.
  ['حافظة مستندات', /موضوع\s*المستند|تاريخ\s*المستند|عدد\s*الاوراق|بيان\s*المستند/],
];
/** The names offered while typing, so the same kind is always spelled the same way. */
export const SCAN_KINDS = [...new Set(KINDS.map(k => k[0]))];

const digits = (s: string) => s.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));

/** What a scan is, from its first page's text (its heading first, then the whole page). */
export function scanKind(text: string) {
  const t = normalizeSearch(text);
  for (const part of [t.slice(0, 300), t]) for (const [name, re] of KINDS) if (re.test(part)) return name;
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

/** The name suggested for a scan: what it is, no date (owner, 16 November 2026: «ditch the dates»); the code has its own field. */
export const scanTitle = (text: string) => scanKind(text);
