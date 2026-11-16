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
  ['بيانات القضية', /e[sc]?[sc]rvices|معلومات\s*القضيه|بيانات\s*القضيه|بيا\S*\s*القضيه/],
  ['حكم استئناف', /court of appeal|محكمه\s*الاستئناف/],
  ['حكم', /صدر\s*الحكم|بالجلسه\s*المنعقده|باسم\s*حضره\s*صاحب\s*السمو/],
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

type CaseLike = { code?: unknown; insurance?: unknown; autoNumber?: unknown; opponent?: unknown; archived?: boolean };
/**
 * The case a scan is about: its automated number written on the page, else the other party's full name (three names or
 * more, all of them on the page). Only one answer counts: two cases with that name and different codes give none.
 */
export function scanCase<C extends CaseLike>(text: string, cases: C[]): C | undefined {
  const withCode = cases.filter(c => !c.archived && caseCode(c));
  const numbers = new Set(digits(text).match(/(?<!\d)\d{9,10}(?!\d)/g) || []);
  const one = (list: C[]) => new Set(list.map(caseCode)).size === 1 ? list[0] : undefined;
  if (numbers.size) {
    const hit = withCode.filter(c => { const n = digits(String(c.autoNumber ?? '')).replace(/\D/g, ''); return n.length >= 9 && numbers.has(n); });
    if (hit.length) return one(hit);
  }
  const words = ` ${normalizeSearch(text).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const hit = withCode.filter(c => {
    const name = normalizeSearch(String(c.opponent ?? '')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(w => w.length > 1);
    return name.length >= 3 && words.includes(` ${name.join(' ')} `);
  });
  return hit.length ? one(hit) : undefined;
}

/** The name suggested for a scan: its kind and the session's date (the code goes in its own field). */
export function scanTitle(text: string) {
  const kind = scanKind(text), date = scanDate(text, kind === 'نوته جلسه');
  return kind ? (date && /جلسه|مذكرة|حافظة/.test(kind) ? `${kind} ${date}` : kind) : '';
}
