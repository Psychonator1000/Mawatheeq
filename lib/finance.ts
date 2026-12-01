// The accountant's additions (owner, 1 December 2026): contracts and their payments, staff affairs, cheques, the trees
// of accounts and cost centres. Money is kept as text with three decimals («150.500») and counted in whole fils.

export type Side = 'income' | 'expense';
export type PartyKind = 'company' | 'individual';
export type Frequency = 'once' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';
export type InstalmentStatus = 'pending' | 'sent' | 'paid' | 'postponed';
export type FinFile = { path: string; name: string; size: number; mime: string };
export type Contract = {
  id: string; side: Side; partyKind: PartyKind; party: string; clientEntityId: string; partnerId: string; phone: string; email: string;
  title: string; number: string; category: string; scope: string; startDate: string; endDate: string | null; amount: string; frequency: Frequency;
  caseIds: string[]; lawyerId: string; lawyer: string; department: string; accountId: string; costCentreId: string; status: 'active' | 'ended' | 'cancelled';
  notes: string; revision: number; createdAt?: string; createdBy?: string; updatedAt?: string; updatedBy?: string; files: FinFile[];
};
export type Instalment = {
  id: string; contractId: string; seq: number; dueDate: string; originalDue: string | null; amount: string; status: InstalmentStatus;
  sentOn: string | null; paidOn: string | null; paidAmount: string; method: string; reference: string; note: string; revision: number;
  updatedAt?: string; updatedBy?: string; files: FinFile[];
};
export type Expense = { id: string; day: string; category: string; department: string; employeeId: string; employeeName: string; paidTo: string; amount: string; note: string; paperId: string; revision: number; createdBy?: string; files: FinFile[] };
export type Paper = { id: string; kind: string; holder: string; employeeId: string; number: string; issueDate: string | null; expiryDate: string | null; cost: string; warnDays: number; status: 'active' | 'cancelled'; notes: string; revision: number; files: FinFile[] };
export type StaffTerms = { leaveDaysYear: string; openingBalance: string; openingDate: string | null; endDate: string | null; endReason: '' | 'resign' | 'terminate'; revision: number };
export type StaffMember = { id: string; name: string; number: string; department: string; title: string; startDate: string; status: string; archived: boolean; salary: string; leaves: { type: string; from: string; to: string }[] };
export type ChequeBook = { id: string; bank: string; journalId: string; firstNo: number; lastNo: number; active: boolean; note: string; revision: number };
export type Cheque = { id: string; bookId: string; bank: string; number: string; day: string; payee: string; amount: string; memo: string; status: 'issued' | 'void' | 'cleared'; instalmentId: string; revision: number; createdBy?: string; createdAt?: string };
export type LayoutField = { x: number; y: number; w: number };
export type ChequeLayout = { id: string; bank: string; widthMm: number; heightMm: number; fontPt: number; fields: Partial<Record<ChequeFieldKey, LayoutField>>; revision: number };
export type ChequeFieldKey = 'date' | 'payee' | 'words' | 'figures' | 'memo';
export type TreeGroup = { id: string; code: string; name: string; parentId: string; revision: number };
export type CostCentre = { id: string; code: string; name: string; parentId: string; active: boolean; revision: number };
export type Person = { id: string; name: string; legal: boolean };
export type ClientRef = { id: string; name: string; kind: string; email: string; phones: string[] };
export type FinanceData = {
  canEdit: boolean; today: string; contracts: Contract[]; instalments: Instalment[]; expenses: Expense[]; papers: Paper[];
  staffTerms: Record<string, StaffTerms>; staff: StaffMember[]; chequeBooks: ChequeBook[]; cheques: Cheque[]; layouts: ChequeLayout[];
  groups: TreeGroup[]; links: Record<string, string>; costCentres: CostCentre[]; people: Person[]; clients: ClientRef[]; departments: string[];
};
export type Facts = {
  byClient: { entityId: string; year: string; cases: number; exec: number; lawyers: string[] }[];
  byLawyer: { lawyer: string; cases: number; exec: number; clients: number }[];
  execution: { id: string; code: string; client: string; entityId: string; opponent: string; lawyer: string; date: string; type: string; status: string; executionDue: string }[];
  moves: { id: string; name: string; type: string; paymentType: string; date: string; ref: string; partnerId: string; partner: string; caseId: string; amount: string; residual: string; method: string; chequeNumber: string; chequeBank: string }[];
};
export type SearchHit = { kind: 'contract' | 'instalment' | 'expense' | 'paper' | 'cheque' | 'move' | 'partner'; id: string; label: string; sub: string; date: string | null };

export const SIDES: Record<Side, string> = { income: 'عقد موكل (أتعاب)', expense: 'التزام على المكتب' };
export const SIDE_SHORT: Record<Side, string> = { income: 'للمكتب', expense: 'على المكتب' };
export const PARTY_KINDS: Record<PartyKind, string> = { company: 'شركة', individual: 'فرد' };
export const FREQUENCIES: Record<Frequency, string> = { once: 'دفعة واحدة', monthly: 'شهرياً', quarterly: 'كل 3 أشهر', semiannual: 'كل 6 أشهر', annual: 'سنوياً' };
export const STATUSES: Record<InstalmentStatus, string> = { pending: 'بانتظار', sent: 'تم الإرسال', paid: 'تم السداد', postponed: 'مؤجل' };
export const STATUS_TONES: Record<InstalmentStatus, 'grey' | 'blue' | 'green' | 'amber'> = { pending: 'grey', sent: 'blue', paid: 'green', postponed: 'amber' };
export const CONTRACT_STATES = { active: 'ساري', ended: 'منتهٍ', cancelled: 'ملغى' };
/** What a contract is for: a fee contract, a debt acknowledgement with no case behind it, the office's rent and the like. */
export const CONTRACT_TITLES = ['عقد أتعاب سنوي', 'عقد أتعاب قضية', 'عقد استشارات', 'عقد تحصيل', 'إقرار دين', 'اتفاق تسوية', 'إيجار المكتب', 'اشتراك أو خدمة', 'ترخيص أو رسوم حكومية', 'تأمين'];
/** Staff affairs expenses, as the accountant listed them, and what an office of this kind usually adds. */
export const EXPENSE_KINDS = ['إقامة', 'تأمين صحي', 'بوفيه', 'مصروفات أقسام', 'تذاكر سفر', 'رسوم حكومية', 'بدلات', 'سلف', 'تدريب', 'أخرى'];
/** The papers followed: residencies, and the office's own (the accountant's list: license, signature, company license, extract, the owner's civil IDs). */
export const PAPER_KINDS = ['إقامة', 'رخصة مزاولة المهنة', 'اعتماد التوقيع', 'ترخيص الشركة', 'المستخرج (السجل التجاري)', 'البطاقة المدنية لصاحب المكتب', 'عقد إيجار المكتب', 'تأمين', 'أخرى'];
export const CHEQUE_STATES = { issued: 'صادر', cleared: 'صُرف', void: 'ملغى' };
export const CHEQUE_FIELDS: Record<ChequeFieldKey, string> = { date: 'التاريخ', payee: 'ادفعوا لأمر', words: 'المبلغ كتابة', figures: 'المبلغ رقماً', memo: 'البيان' };

/** Whole fils of an amount; anything unreadable is zero (forms check amounts before saving). */
export function fils(v: string | number | null | undefined): number {
  const m = /^(-)?(\d+)(?:\.(\d{1,3}))?$/.exec(String(v ?? '').trim().replace(/,/g, ''));
  if (!m) return 0;
  const f = Number(m[2]) * 1000 + Number((m[3] || '').padEnd(3, '0'));
  return m[1] ? -f : f;
}
export const isMoney = (v: string) => /^\d{1,13}(\.\d{1,3})?$/.test(String(v).trim());
/** Fils as «150.500». */
export const plain = (f: number) => (f < 0 ? '-' : '') + Math.floor(Math.abs(f) / 1000) + '.' + String(Math.abs(f) % 1000).padStart(3, '0');
/** Fils for reading: «12,500.000». */
export const kd = (f: number) => (f < 0 ? '-' : '') + Math.floor(Math.abs(f) / 1000).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + String(Math.abs(f) % 1000).padStart(3, '0');
/** A share as a whole percent, never NaN. */
export const percent = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : 0;

const valid = (d: string | null | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const toDay = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
const fromDay = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
/** Days from one date to another (negative when the second is earlier). */
export const daysBetween = (from: string, to: string) => valid(from) && valid(to) ? toDay(to) - toDay(from) : 0;
export const addDays = (d: string, n: number) => fromDay(toDay(d) + n);
/** The same day some months later, kept inside a shorter month (31 January + 1 month = 28/29 February). */
export function addMonths(d: string, n: number): string {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, day = +d.slice(8, 10);
  const ty = y + Math.floor(m / 12), tm = ((m % 12) + 12) % 12, last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}
/** Whole months left until a date, and the days beyond them («3 أشهر و12 يوماً»). */
export function monthsLeft(from: string, to: string): { months: number; days: number } {
  if (!valid(from) || !valid(to) || to < from) return { months: 0, days: 0 };
  let months = 0;
  while (addMonths(from, months + 1) <= to) months++;
  return { months, days: daysBetween(addMonths(from, months), to) };
}
export const STEP: Record<Frequency, number> = { once: 0, monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };
/** A contract's end when none is written: a year after it starts (the accountant's «العقود السنوية»). */
export const defaultEnd = (start: string) => addDays(addMonths(start, 12), -1);
/**
 * The instalments of a contract: one on the start date, then one every period until the end; the value is shared
 * evenly in fils and what does not divide goes on the last one.
 */
export function buildSchedule(start: string, end: string | null, frequency: Frequency, total: string): { dueDate: string; amount: string }[] {
  if (!valid(start)) return [];
  const stop = valid(end) ? end : defaultEnd(start), step = STEP[frequency], dates: string[] = [start];
  if (step) for (let k = 1; k < 600; k++) { const d = addMonths(start, step * k); if (d > stop) break; dates.push(d); }
  const all = Math.max(0, fils(total)), each = Math.floor(all / dates.length);
  return dates.map((dueDate, i) => ({ dueDate, amount: plain(i === dates.length - 1 ? all - each * (dates.length - 1) : each) }));
}

/** Where a payment stands today: settled, late, due within the warning window, or later. */
export function dueState(i: Pick<Instalment, 'status' | 'dueDate'>, today: string, soon = 30): 'paid' | 'late' | 'soon' | 'later' {
  if (i.status === 'paid') return 'paid';
  const left = daysBetween(today, i.dueDate);
  return left < 0 ? 'late' : left <= soon ? 'soon' : 'later';
}
/** «بعد 12 يوماً», «اليوم», «متأخر 5 أيام». */
export function daysText(n: number): string {
  if (n === 0) return 'اليوم';
  const a = Math.abs(n), w = a === 1 ? 'يوم واحد' : a === 2 ? 'يومان' : a <= 10 ? `${a} أيام` : `${a} يوماً`;
  return n > 0 ? 'بعد ' + w : 'متأخر ' + w;
}
export function monthsText(m: { months: number; days: number }): string {
  const mm = m.months === 0 ? '' : m.months === 1 ? 'شهر' : m.months === 2 ? 'شهران' : m.months <= 10 ? `${m.months} أشهر` : `${m.months} شهراً`;
  const dd = m.days === 0 ? '' : m.days === 1 ? 'يوم' : m.days === 2 ? 'يومان' : m.days <= 10 ? `${m.days} أيام` : `${m.days} يوماً`;
  return [mm, dd].filter(Boolean).join(' و') || 'ينتهي اليوم';
}
export const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthLabel = (ym: string) => MONTHS_AR[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);

/** The period a date falls in, for the day / week / month / year views (weeks start on Sunday, as in Kuwait). */
export type Period = 'day' | 'week' | 'month' | 'year';
export const PERIODS: Record<Period, string> = { day: 'يومي', week: 'أسبوعي', month: 'شهري', year: 'سنوي' };
export function periodOf(d: string, p: Period): { key: string; from: string; to: string; label: string } {
  if (p === 'day') return { key: d, from: d, to: d, label: d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) };
  if (p === 'year') return { key: d.slice(0, 4), from: d.slice(0, 4) + '-01-01', to: d.slice(0, 4) + '-12-31', label: d.slice(0, 4) };
  if (p === 'month') { const k = d.slice(0, 7); return { key: k, from: k + '-01', to: addDays(addMonths(k + '-01', 1), -1), label: monthLabel(k) }; }
  const dow = new Date(toDay(d) * 864e5).getUTCDay(), from = addDays(d, -dow), to = addDays(from, 6);
  return { key: from, from, to, label: 'أسبوع ' + from.slice(8, 10) + '/' + from.slice(5, 7) + ' – ' + to.slice(8, 10) + '/' + to.slice(5, 7) };
}

/**
 * Leave and end of service under Kuwait's Labour Law (No. 6 of 2010, private sector), for a monthly salary:
 * - the day's wage is the month's salary ÷ 26;
 * - annual leave is 30 paid days a year (art. 70), accruing day by day; approved annual leave uses it; what is left at
 *   the end is paid in cash (بدل الإجازة);
 * - the end-of-service indemnity (art. 51) is 15 days' wage for each of the first five years and a month's wage for each
 *   year after, parts of a year counted pro rata, never more than a year and a half's wage;
 * - on resignation (art. 53) nothing under three years, half from three to five, two thirds from five to ten, all of
 *   it from ten years on.
 */
export const DAY_DIVISOR = 26;
export function serviceYears(start: string, end: string): number { return valid(start) && valid(end) && end >= start ? (daysBetween(start, end) + 1) / 365 : 0; }
export function indemnity(salary: number, years: number, reason: '' | 'resign' | 'terminate' = 'terminate') {
  const day = salary / DAY_DIVISOR, first = Math.min(years, 5), rest = Math.max(0, years - 5);
  const full = Math.min(first * 15 * day + rest * salary, salary * 18);
  const share = reason !== 'resign' ? 1 : years < 3 ? 0 : years < 5 ? 1 / 2 : years < 10 ? 2 / 3 : 1;
  return { day, full, share, due: full * share };
}
const ANNUAL = /سنوي|اعتيادي|دورية/;
/** Annual-leave days used in a period (approved leaves of the annual kind, clipped to the period). */
export function annualUsed(leaves: StaffMember['leaves'], from: string, to: string): number {
  let n = 0;
  for (const l of leaves) {
    if (!ANNUAL.test(l.type || 'سنوية') || !valid(l.from) || !valid(l.to)) continue;
    const a = l.from < from ? from : l.from, b = l.to > to ? to : l.to;
    if (b >= a) n += daysBetween(a, b) + 1;
  }
  return n;
}
export function leaveBalance(member: Pick<StaffMember, 'startDate' | 'leaves'>, terms: Partial<StaffTerms> | undefined, asOf: string) {
  const perYear = Number(terms?.leaveDaysYear || 30) || 0, start = (valid(terms?.openingDate) ? terms!.openingDate : member.startDate) || '';
  const end = valid(terms?.endDate) && terms!.endDate! < asOf ? terms!.endDate! : asOf;
  if (!valid(start) || end < start) return { accrued: 0, used: 0, opening: Number(terms?.openingBalance || 0) || 0, balance: Number(terms?.openingBalance || 0) || 0, from: start };
  const accrued = Math.round(perYear * (daysBetween(start, end) + 1) / 365 * 100) / 100, used = annualUsed(member.leaves, start, end), opening = Number(terms?.openingBalance || 0) || 0;
  return { accrued, used, opening, balance: Math.round((opening + accrued - used) * 100) / 100, from: start };
}

/** Arabic text folded for searching: no diacritics or tatweel, one alef, ta marbuta as ha, alef maqsura as ya. */
export function fold(t: string): string {
  return String(t || '').replace(/[ً-ْـ]/g, '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim();
}
/** Every word typed is somewhere in the text, in any order. */
export function matchesAll(q: string, ...texts: unknown[]): boolean {
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const t = fold(texts.map(x => x == null ? '' : String(x)).join(' '));
  return words.every(w => t.includes(w));
}

/** A file name that says what it is: «سند صرف - شركة الهدى - 2026-12-01.pdf», without characters files may not hold. */
export function fileName(parts: (string | null | undefined)[], ext: string): string {
  const base = parts.filter(p => p && String(p).trim()).map(p => String(p).trim()).join(' - ').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').slice(0, 150);
  return (base || 'مرفق') + (ext.startsWith('.') ? ext : '.' + ext);
}

/** Possible repeats: the same party, amount and a date within ten days, or the same reference. */
export function similar<T extends { id: string }>(list: T[], item: T, key: (x: T) => { party: string; amount: string; date: string; ref?: string }): T[] {
  const k = key(item), party = fold(k.party), amount = fils(k.amount);
  return list.filter(x => {
    if (x.id === item.id) return false;
    const o = key(x);
    if (k.ref && o.ref && fold(k.ref) === fold(o.ref)) return true;
    return !!party && fold(o.party) === party && amount > 0 && fils(o.amount) === amount && Math.abs(daysBetween(o.date, k.date)) <= 10;
  });
}

/** The depth of each node in a tree given by parent ids (roots are level 1). */
export function levels<T extends { id: string; parentId: string }>(nodes: T[]): Map<string, number> {
  const byId = new Map(nodes.map(n => [n.id, n])), out = new Map<string, number>();
  const depth = (n: T, seen = new Set<string>()): number => {
    if (out.has(n.id)) return out.get(n.id)!;
    const p = n.parentId ? byId.get(n.parentId) : undefined;
    const d = p && !seen.has(p.id) ? depth(p, seen.add(n.id)) + 1 : 1;
    out.set(n.id, d); return d;
  };
  nodes.forEach(n => depth(n));
  return out;
}
/** Every node under one (itself included). */
export function branch<T extends { id: string; parentId: string }>(nodes: T[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const n of nodes) if (n.parentId && out.has(n.parentId) && !out.has(n.id)) { out.add(n.id); grew = true; } }
  return out;
}

const WORK_DATE = 'mawatheeq.finance-work-date';
/**
 * The accountant's working day: the date new contracts, payments, expenses and vouchers take, chosen once (to enter a
 * past day's papers) instead of on each. It lasts the day it was chosen; the next day starts on today again.
 */
export function workDate(today: string): string {
  try { const v = JSON.parse(localStorage.getItem(WORK_DATE) || 'null'); if (v && v.on === today && valid(v.date)) return v.date; } catch { /* today */ }
  return today;
}
export function setWorkDate(date: string, today: string) {
  try { if (!date || date === today) localStorage.removeItem(WORK_DATE); else localStorage.setItem(WORK_DATE, JSON.stringify({ date, on: today })); } catch { /* this visit only */ }
  dispatchEvent(new CustomEvent('mawatheeq:work-date'));
}
