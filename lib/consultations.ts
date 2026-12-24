// «الاستشارات»: the register of legal consultations and what its report counts (owner, 24 December 2026). Loaded by
// plain node in tests, so its imports are relative.
import { addDays, daysBetween, normalize } from './domain.ts';

export type Consultation = {
  id: string; number: number | null; client_name: string; received_on: string | null; subject: string; kind: Kind; received_via: string;
  assignee: string; second_assignee: string; assignee_replied_on: string | null; assignee_replied_via: string;
  client_replied_on: string | null; client_replied_via: string; minutes: number | null; second_minutes: number | null;
  follow_on: string | null; closed: boolean; notes: string; box: string; revision: number;
};
export type Kind = '' | 'contracts' | 'drafting' | 'labour' | 'opinion';
export const KINDS: Record<Exclude<Kind, ''>, string> = { contracts: 'مراجعة العقود والاتفاقيات', drafting: 'إعداد وصياغة المستندات', labour: 'شؤون عمالية', opinion: 'آراء واستفسارات قانونية' };
export type State = 'new' | 'prog' | 'done';
export const STATES: Record<State, [string, 'blue' | 'amber' | 'green']> = { new: ['جديدة', 'blue'], prog: ['قيد المتابعة', 'amber'], done: ['منتهية', 'green'] };
/** Ways a consultation comes in, and is answered, as the office writes them. */
export const VIA = ['email info', 'email corporate', 'واتس اب', 'مكالمة هاتفية', 'اجتماع', 'مغلف للمكتب'];
export const REPLY_VIA = ['email info', 'email corporate', 'بالجاهز', 'مكتوبة', 'شفهيا', 'واتس اب'];
/** The target: the client is answered within two days, for seven of every ten. */
export const TARGET_DAYS = 2, TARGET_RATE = 70;

/** The kind the subject speaks of, offered in the form; the person's own choice stands. */
export function guessKind(subject: string): Kind {
  const s = normalize(subject).toLowerCase();
  if (!s) return '';
  if (/عمالي|نهايه الخدمه|فصل موظف|مستحقات الموظف|مستحقات العامل|اجازات|قانون العمل|استقاله|labou?r|employee/.test(s)) return 'labour';
  if (/^(ال)?(اعداد|صياغه|تحرير|كتابه|draft)|(اعداد|صياغه) (مسوده|عقد|اتفاقيه|مذكره|انذار|اقرار)/.test(s)) return 'drafting';
  if (/عقد|اتفاقي|مذكره تفاهم|contract|agreement/.test(s)) return 'contracts';
  return 'opinion';
}

/** New until the assignee answers, in progress until the client is answered; «closed» ends one that needs no answer. */
export const stateOf = (c: Consultation): State => c.closed || c.client_replied_on ? 'done' : c.assignee_replied_on ? 'prog' : 'new';
/** Working days after the day it came (Friday and Saturday are off). */
export function workingDays(from: string, to: string): number {
  let n = 0;
  for (let d = addDays(from, 1); d && d <= to && n < 400; d = addDays(d, 1)) if (![5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) n++;
  return n;
}
/** Late: open past its follow-up day, or, when it has none, open more than two working days. */
export const isLate = (c: Consultation, today: string) => stateOf(c) !== 'done' && (c.follow_on ? c.follow_on < today : !!c.received_on && workingDays(c.received_on, today) > TARGET_DAYS);
/** Days from the day it came to the client's answer. */
export const replyDays = (c: Consultation) => c.received_on && c.client_replied_on ? daysBetween(c.received_on, c.client_replied_on) : null;
/** «أ. رجاء» and «رجاء» are one person: names are counted without their title. */
export const bareName = (name: string) => name.replace(/^\s*(أ|ا|د|م)\s*[./]\s*/, '').replace(/\s+/g, ' ').trim();
/** Hours as the office says them. */
export function hoursLabel(minutes: number | null): string {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const hours = !h ? '' : h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : h <= 10 ? h + ' ساعات' : h + ' ساعة';
  const rest = !m ? '' : m === 30 ? (h ? 'نصف' : 'نصف ساعة') : m === 15 ? (h ? 'ربع' : 'ربع ساعة') : m === 45 && !h ? '45 دقيقة' : m + ' دقيقة';
  return [hours, rest].filter(Boolean).join(' و');
}
export function timeLabel(c: Consultation): string {
  if (!c.second_minutes) return hoursLabel(c.minutes);
  return [[c.minutes, c.assignee], [c.second_minutes, c.second_assignee]].filter(([m]) => m).map(([m, n]) => `${hoursLabel(m as number)} (${n})`).join(' + ');
}

/** «يوم», «يومين», «4 أيام», «12 يوماً». */
export const daysWord = (n: number) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? n + ' أيام' : n + ' يوماً';

export type Count = [string, number];
export type Period = { count: number; clients: number; median: number | null; within: number | null; answered: number; open: number; late: number; minutes: number };
const median = (list: number[]) => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function periodOf(rows: Consultation[], today: string): Period {
  const days = rows.map(replyDays).filter((d): d is number => d !== null && d >= 0);
  return { count: rows.length, clients: new Set(rows.map(r => normalize(r.client_name))).size, median: median(days), answered: days.length,
    within: days.length ? Math.round(days.filter(d => d <= TARGET_DAYS).length / days.length * 100) : null,
    open: rows.filter(r => stateOf(r) !== 'done').length, late: rows.filter(r => isLate(r, today)).length, minutes: rows.reduce((n, r) => n + (r.minutes || 0) + (r.second_minutes || 0), 0) };
}
/** How often each name comes, the most first; the same name written differently counts as one, under its commonest writing. */
export function countBy(names: string[]): Count[] {
  const all = new Map<string, Map<string, number>>();
  for (const n of names) { const key = normalize(n).toLowerCase(); if (!key) continue; const m = all.get(key) || new Map<string, number>(); m.set(n, (m.get(n) || 0) + 1); all.set(key, m); }
  return [...all.values()].map(m => [[...m].sort((a, b) => b[1] - a[1])[0][0], [...m.values()].reduce((a, b) => a + b, 0)] as Count).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'));
}
export const quarterOf = (iso: string) => Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;
export const QUARTERS = [['الربع الأول', 'يناير – مارس'], ['الربع الثاني', 'أبريل – يونيو'], ['الربع الثالث', 'يوليو – سبتمبر'], ['الربع الرابع', 'أكتوبر – ديسمبر']] as const;
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** The year's report: each quarter beside the one before it and the same one last year, and what the chosen part (a quarter, or the year) is made of. */
export function consultationReport(rows: Consultation[], year: number, quarter: number, today: string) {
  const of = (y: number, q = 0) => rows.filter(r => r.received_on?.startsWith(y + '-') && (!q || quarterOf(r.received_on) === q));
  const quarters = [1, 2, 3, 4].map(q => {
    const before = (q === 1 ? of(year - 1, 4) : of(year, q - 1)).length, p = periodOf(of(year, q), today);
    return { ...p, change: before && p.count ? Math.round((p.count - before) / before * 100) : null, lastYear: of(year - 1, q).length, ahead: `${year}-${String(q * 3 - 2).padStart(2, '0')}-01` > today };
  });
  const part = of(year, quarter);
  return { quarters, total: periodOf(part, today),
    months: MONTHS.map((label, i) => ({ label, value: of(year).filter(r => Number(r.received_on!.slice(5, 7)) === i + 1).length })),
    kinds: (Object.keys(KINDS) as Exclude<Kind, ''>[]).map(k => [KINDS[k], part.filter(r => (r.kind || guessKind(r.subject)) === k).length] as Count).sort((a, b) => b[1] - a[1]),
    clients: countBy(part.map(r => r.client_name)), via: countBy(part.map(r => r.received_via)),
    people: countBy(part.flatMap(r => [bareName(r.assignee), bareName(r.second_assignee)])).map(([name, n]) => [name, n, part.filter(r => normalize(bareName(r.second_assignee)) === normalize(name)).length] as [string, number, number]) };
}
export type Report = ReturnType<typeof consultationReport>;
