// The day as it is held in court, on a phone (owner, 30 December 2026: «Fix, then build both»): the person's sittings by
// courthouse, floor and office, what each is for, and what was decided. Drawn by components/court-day.tsx.
import { formatDate, caseCode, type CaseRecord } from './domain.ts';
import { clientName } from './clients.ts';
import { bySeat, type Seat } from './court-place.ts';
import { sittingSeat } from './sessions-roll.ts';
import { EXPERTS, hearingCourt, hearingVenue, isSessionEntry, isWeekend, lastSitting, purposeOf, requiredAction, shiftDays, sittingBefore, sittingVenue, type CalendarHearing } from './case-desk.ts';
import { DECISIONS, EXPERT_DECISIONS, type Decision } from './sessions.ts';
import { sittingsWord } from './work-time.ts';
import type { Mission } from './daily-report.ts';

export type CourtCard = { key: string; m: Mission; code: string; client: string; opponent: string; seat: Seat; /** The court, or the experts' office. */ venue: string;
  /** «الدور 1 · مكتب 12»; the circuit when neither is written. */ place: string; time: string; /** What it is for. */ purpose: string;
  /** What was decided and when the next one is, of a sitting already recorded. */ result: string };
export type CourtGroup = { courthouse: string; cards: CourtCard[] };

const hour = (t: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); if (!m) return ''; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'ص' : 'م'}`; };
/** «13/1»: a day of this year or the next, short. */
export const shortDay = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${+iso.slice(8)}/${+iso.slice(5, 7)}` : '';
const shorten = (s: string) => s.replace(/(\d{2})\/(\d{2})\/\d{4}/g, (_, d, m) => `${+d}/${+m}`);
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const dayName = (iso: string) => WEEKDAYS[new Date(iso + 'T12:00:00Z').getUTCDay()];

const OFFICES = /^(ال)?([إا]دار[ةه]|مخفر|نياب[ةه]|هيئ[ةه]|وزار[ةه]|لجن[ةه]|مركز|قسم|محافظ[ةه]|بلدي[ةه]|سفار[ةه])(\s|$)/;
/** The calendar's own row of a sitting, when it has one: the same case and day, at the same place, the court or the experts. */
function rowOf(m: Mission, venue: string, booked?: CalendarHearing[]) {
  return m.work || booked?.find(w => w.dueDate === m.date && (hearingVenue(w) === EXPERTS) === (venue === EXPERTS));
}

/** A sitting of the day's list as a card: `booked` are the calendar's hearings of its case. */
export function courtCard(m: Mission, booked?: CalendarHearing[]): CourtCard {
  const c = m.c || ({} as CaseRecord), done = m.state === 'done', last = m.c && (m.booked ? sittingBefore(m.c, m.date) : done ? (m.c.procedures || []).filter(p => isSessionEntry(p) && p.date === m.date).at(-1) : lastSitting(m.c));
  // A sitting already recorded says itself where it was; one to come is where the last one sent the case.
  const venue = m.work ? hearingVenue(m.work) : sittingVenue(last, done), w = rowOf(m, venue, booked);
  const seat = sittingSeat({ c, court: m.work ? hearingCourt(m.work) : m.place, venue, last, location: w?.location });
  // A sitting outside the courts, «إدارة علاقات العمل» or a police station, is headed by the name of that office.
  if (!seat.courthouse && !seat.number && OFFICES.test(seat.kind)) { seat.courthouse = seat.kind; seat.kind = ''; }
  const at = [seat.floor && 'الدور ' + seat.floor, seat.office && 'مكتب ' + seat.office].filter(Boolean).join(' · ');
  const circuit = [seat.kind, seat.number].filter(Boolean).join(' / ');
  // Named on a sitting of a case that is not theirs to open: the list has its parties in one line.
  const [client, ...rest] = m.sub.split(' ضد ');
  return { key: m.key, m, seat, venue, code: m.c ? caseCode(m.c) || String(m.c.autoNumber || '') : m.title, client: m.c ? clientName(m.c) || '' : client, opponent: m.c ? String(m.c.opponent || '') : rest.join(' ضد '),
    place: at || circuit, time: hour(m.time || w?.dueTime || ''), purpose: purposeOf(w?.notes) || (m.c && !done ? requiredAction(last) : ''),
    result: !done ? '' : shorten([m.decision || m.result, m.decision && m.next ? m.next.replace('الجلسة القادمة', 'القادمة') : ''].filter(Boolean).join(' · ')) };
}

/** «خبراء الرقعى» as the court's roll writes it is «خبراء الرقعي» here, like the courts' own names. */
export const houseName = (seat: Seat) => (seat.courthouse || '').replace(/ى$/, 'ي');
/** The cards by courthouse, in the order of the printed roll: the courts, then the floors, then the offices. */
export function courtGroups(cards: CourtCard[]): CourtGroup[] {
  const out: CourtGroup[] = [];
  for (const card of [...cards].sort((a, b) => bySeat(a.seat, b.seat) || a.time.localeCompare(b.time) || a.code.localeCompare(b.code, 'en', { numeric: true }))) {
    const courthouse = houseName(card.seat) || 'المكان غير مسجل', at = out.at(-1);
    if (at?.courthouse === courthouse) at.cards.push(card); else out.push({ courthouse, cards: [card] });
  }
  return out;
}

/** «جلساتي اليوم», «جلساتي غداً», «جلساتي أمس», «جلساتي 13/1». */
export const courtTitle = (date: string, today: string) => 'جلساتي ' + (date === today ? 'اليوم' : date === shiftDays(today, 1) ? 'غداً' : date === shiftDays(today, -1) ? 'أمس' : 'يوم ' + shortDay(date));
/** «الأربعاء 30/12 · 5 جلسات، بقي 4». */
export function courtLine(date: string, cards: CourtCard[], today: string) {
  const left = cards.filter(x => x.m.state !== 'done').length, day = `${dayName(date)} ${shortDay(date)}`;
  return !cards.length ? day : `${day} · ${sittingsWord(cards.length)}${date > today ? '' : left === 0 ? '، سُجّلت نتائجها' : left === cards.length ? '' : `، بقي ${left}`}`;
}
/** «جلستان سابقتان بلا نتيجة». */
export const lateWords = (n: number) => n === 1 ? 'جلسة سابقة بلا نتيجة' : n === 2 ? 'جلستان سابقتان بلا نتيجة' : n <= 10 ? `${n} جلسات سابقة بلا نتيجة` : `${n} جلسة سابقة بلا نتيجة`;

// The five decisions recorded most since October, each a big button, and the rest behind «قرار آخر».
const FIRST = ['تأجيل إداري', 'حجز للحكم', 'تأجيل للإعلان', 'تأجيل للاطلاع والرد', 'صدور الحكم'];
export const OTHER = 'أخرى';
export function decisionButtons(venue: string): { first: Decision[]; more: Decision[] } {
  if (venue === EXPERTS) return { first: EXPERT_DECISIONS.filter(d => d.label !== OTHER), more: [] };
  return { first: FIRST.map(l => DECISIONS.find(d => d.label === l)!), more: DECISIONS.filter(d => d.label !== OTHER && !FIRST.includes(d.label)) };
}
/** Two, three and four weeks on, the same weekday: when most sittings come back. */
export const nextDays = (date: string) => [[14, 'بعد أسبوعين'], [21, 'بعد 3 أسابيع'], [28, 'بعد 4 أسابيع']].map(([n, words]) => ({ date: shiftDays(date, n as number), words: words as string }));

export type Result = { venue: string; decision: string; details: string; next: string };
/** What is still missing before a result can be saved, in words; nothing when it is whole. */
export function resultNeeds(r: Result, date: string): string {
  const d = (r.venue === EXPERTS ? EXPERT_DECISIONS : DECISIONS).find(x => x.label === r.decision);
  if (!d) return 'اختر قرار الجلسة';
  if (r.decision === OTHER && !r.details.trim()) return 'اكتب القرار';
  if (d.next === 'none') return '';
  if (!r.next) return d.next === 'judgment' ? 'اختر موعد النطق بالحكم' : 'اختر موعد الجلسة القادمة';
  return r.next <= date ? `الموعد القادم يجب أن يكون بعد ${formatDate(date)}` : '';
}
/** «يوم الجمعة عطلة»: said beside a date the courts do not sit on. */
export const offDay = (iso: string) => isWeekend(iso) ? `${dayName(iso)} عطلة، راجع التاريخ` : '';
