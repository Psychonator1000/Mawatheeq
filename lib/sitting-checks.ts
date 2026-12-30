// «مطابقة الجلسات» (the office's boss, 30 December 2026: «يتم المطابقة والمراجعة بعد 3 أيام عمل … وفي حالة وجود خلل يتم
// التنبيه على محدث الخلل بعدم تكراره»): what the case says of a sitting beside what the court gave next, what that suggests,
// and the words sent to whoever entered it. A suggestion is only shown; nothing is kept or sent before it is pressed.
import { EXPERTS, shiftDays } from './case-desk.ts';
import { workingDays } from './consultations.ts';
import { bySeat, seatOf, type Seat } from './court-place.ts';
import { formatDate, validDate } from './domain.ts';
import { personNamed } from './roll-distribution.ts';

export type Kind = 'date' | 'decision' | 'missing' | 'other';
export type CheckEntry = { id: string; decision: string; text: string; next: string; by: string; source: string;
  /** `in` the case; `waiting` for whoever confirms it; `judged`: only its judgment is in the case; `closed`: only the calendar says what came of it. */ state: 'in' | 'waiting' | 'judged' | 'closed' };
export type CheckDone = { id: string; state: 'ok' | 'wrong'; kind: Kind | ''; note: string; userId: string; fixed: boolean; at: string; seen: string | null; by: string };
export type CheckRow = { caseId: string; day: string; venue: 'court' | 'experts'; code: string; client: string; opponent: string; court: string; time: string; entry: CheckEntry | null;
  attend: string; clerk: string; lawyer: string; /** The next date the court's own roll gave after this sitting, and what for. */ next: { date: string; said: string } | null; check: CheckDone | null };
export type CheckPerson = { id: string; name: string; login: string; lawyerNames: string[] };
export type Mistake = { id: string; caseId: string; day: string; kind: Kind; note: string; fixed: boolean; at: string; seen: string | null; userId: string; code: string; client: string; opponent: string };

/** Working days that pass before a sitting is checked. */
export const CHECK_AFTER = 3;
export const ROLL_SOURCE = 'رول الجلسات';
export const KIND_LABEL: Record<Kind, string> = { date: 'خلل في الموعد', decision: 'خلل في القرار', missing: 'لم يُرحَّل', other: 'خلل' };

/** The latest day whose sittings may be checked: three working days have passed since. */
export function lastCheckable(today: string): string {
  let d = shiftDays(today, -1);
  for (let i = 0; i < 14 && workingDays(d, today) < CHECK_AFTER; i++) d = shiftDays(d, -1);
  return d;
}

export const rowId = (r: Pick<CheckRow, 'caseId' | 'day' | 'venue'>) => `${r.day}|${r.caseId}|${r.venue}`;
export const seatOfRow = (r: Pick<CheckRow, 'court' | 'venue'>): Seat => ({ ...seatOf(r.court), experts: r.venue === 'experts' });
/** The courthouse, or which experts: «الرقعي», «خبراء الرقعي»; an investigation keeps the name of its place. */
export function placeOf(r: Pick<CheckRow, 'court' | 'venue'>): string {
  const parts = r.court.split('·').map(p => p.trim()).filter(p => p && !/^(ال)?(غرفة|قاعة|مكتب|دور)(\s|$)/.test(p));
  if (r.venue !== 'experts') return seatOf(r.court).courthouse || parts[0] || '—';
  const office = parts.find(p => p !== EXPERTS) || EXPERTS;
  return /^خبراء/.test(office) ? office.replace(/ى(?=\s|$)/g, 'ي') : office;
}
/** A day's sittings in the order of the roll: the courts, their floors and offices, the experts after them. */
export const ofDay = (rows: CheckRow[], day: string) => rows.filter(r => r.day === day).map(r => ({ r, s: seatOfRow(r) })).sort((a, b) => bySeat(a.s, b.s) || a.r.time.localeCompare(b.r.time) || a.r.code.localeCompare(b.r.code)).map(x => x.r);

const west = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
/** The dates written in words after a sitting («حكم 24-1», «17/1/2027»), each the first such day after it. */
export function datesIn(text: string, day: string): string[] {
  const found: string[] = [];
  for (const m of west(text).matchAll(/(?<![\d/\-.])(\d{1,2})\s*[/\-.]\s*(\d{1,2})(?:\s*[/\-.]\s*(\d{4}|\d{2}))?(?![\d/])/g)) {
    const iso = (y: number) => `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, year = Number(day.slice(0, 4));
    const d = m[3] ? iso(Number(m[3]) + (m[3].length === 2 ? 2000 : 0)) : iso(year) > day ? iso(year) : iso(year + 1);
    if (validDate(d) && d > day) found.push(d);
  }
  return [...new Set(found)];
}

/**
 * How a sitting stands. Checked: `ok`, `wrong`. The court's own words: `roll`. Not yet the case's: `waiting`. For the one
 * who checks: `missing` (nothing entered), `differs` (another date than the court's), `same`, or `open` (nothing to tell by).
 */
export type Standing = 'ok' | 'wrong' | 'roll' | 'waiting' | 'missing' | 'differs' | 'same' | 'open';
export function standing(r: CheckRow, /** The date whoever checks typed, when the roll says nothing. */ typed = ''): Standing {
  if (r.check) return r.check.state;
  const e = r.entry;
  if (!e) return 'missing';
  if (e.state === 'waiting') return 'waiting';
  if (e.source === ROLL_SOURCE) return 'roll';
  const court = r.next?.date || typed;
  if (!court) return 'open';
  if (e.next) return e.next === court ? 'same' : 'differs';
  // Entered in words alone («نصمم / القرار آخر الجلسة»): no mistake by itself. A date typed for it is to be written down.
  return datesIn([e.decision, e.text].join(' '), r.day).includes(court) ? 'same' : typed ? 'differs' : 'open';
}
export const matched = (s: Standing) => s === 'ok' || s === 'roll';
/** Left for whoever checks to say. */
export const pending = (s: Standing) => s === 'missing' || s === 'differs' || s === 'same' || s === 'open';
export function counts(rows: CheckRow[], typed: Map<string, string> = new Map()) {
  const all = rows.map(r => standing(r, typed.get(rowId(r))));
  return { all: all.length, pending: all.filter(pending).length, ok: all.filter(matched).length, wrong: all.filter(s => s === 'wrong').length };
}

/** Who is told: whoever entered it; for one that was never entered, who follows its decision, then who attends it, then the file's lawyer. */
export function whoseMistake(r: CheckRow, people: CheckPerson[]): string {
  const known = (id: string) => people.some(p => p.id === id) ? id : '', by = r.entry?.by || '';
  if (by) return people.find(p => p.login === by || p.name === by)?.id || personNamed(by, people)?.id || '';
  return known(r.clerk) || known(r.attend) || personNamed(r.lawyer, people)?.id || '';
}

const short = (d: string, other = '') => formatDate(d).slice(0, d.slice(0, 4) === other.slice(0, 4) || !other ? 5 : 10);
export const NO_REPEAT = 'يُرجى عدم التكرار.';
/** The words sent for a mistake; none for one that has to be described. */
export function warningFor(kind: Kind, v: { recordedNext?: string; next?: string; recorded?: string; decision?: string; place?: string }): string {
  if (kind === 'date') return (v.recordedNext && v.next ? `سُجل الموعد ${short(v.recordedNext, v.next)} والصحيح ${short(v.next, v.recordedNext)}.` : v.next ? `لم يُسجل موعد الجلسة القادمة، وهو ${short(v.next)}.` : v.recordedNext ? `سُجل موعد ${short(v.recordedNext)} ولا جلسة قادمة.` : 'سُجل موعد الجلسة القادمة خطأً.') + ' ' + NO_REPEAT;
  if (kind === 'decision') return (v.recorded && v.decision ? `سُجل القرار «${v.recorded}» والصحيح «${v.decision}».` : v.decision ? `لم يُسجل القرار، وهو «${v.decision}».` : 'سُجل قرار الجلسة خطأً.') + ' ' + NO_REPEAT;
  if (kind === 'missing') return `جلسة ${v.place || 'هذا اليوم'} لم تُرحَّل. ${NO_REPEAT}`;
  return '';
}

/** This month's mistakes of each person, the most first. */
export function byPerson(mistakes: Mistake[], people: CheckPerson[]): { id: string; name: string; rows: Mistake[] }[] {
  const map = new Map<string, Mistake[]>();
  for (const m of mistakes) map.set(m.userId, [...(map.get(m.userId) || []), m]);
  return [...map].map(([id, rows]) => ({ id, name: people.find(p => p.id === id)?.name || 'حساب غير فعال', rows })).sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name, 'ar'));
}
/** The days before this one with sittings nobody has checked, the oldest first; from the day checking began. */
export function unfinished(rows: CheckRow[], since: string, day: string): { day: string; n: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) if (r.day >= since && r.day !== day && pending(standing(r))) map.set(r.day, (map.get(r.day) || 0) + 1);
  return [...map].map(([d, n]) => ({ day: d, n })).sort((a, b) => a.day.localeCompare(b.day));
}
