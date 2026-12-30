// The cases desk: sessions posting (ترحيل الجلسات) and its errors, the sessions roll and follow-up, case statements,
// consultations, the judgments register, cases without a fee agreement, cases under study and stayed cases.
// Everything is computed from the case records the account may see; nothing here grants access.
import type { CaseRecord, Procedure } from './domain';
import { stagesOf } from './case-stages.ts';

/** Where a matter stands before it is a filed case: a consultation, or a case being studied before filing. */
export type Workflow = '' | 'consultation' | 'study';
export const workflowOf = (c: Pick<CaseRecord, 'workflow'> | Record<string, unknown>): Workflow =>
  c.workflow === 'consultation' || c.workflow === 'study' ? c.workflow : '';
/** Filed cases: everything that is neither a consultation nor a case under study. */
export const isFiled = (c: CaseRecord) => !workflowOf(c);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
// Checked once per distinct date: the same dates come up again and again across thousands of cases.
const validSeen = new Map<string, boolean>();
const valid = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  let v = validSeen.get(s);
  if (v === undefined) { v = ISO.test(s) && !Number.isNaN(Date.parse(s + 'T12:00:00Z')); if (validSeen.size > 50000) validSeen.clear(); validSeen.set(s, v); }
  return v;
};
export function shiftDays(s: string, n: number) { if (!valid(s)) return ''; const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
/** Friday and Saturday, the weekend in Kuwait, when courts do not sit. */
export const isWeekend = (s: string) => valid(s) && [5, 6].includes(new Date(s + 'T12:00:00Z').getUTCDay());

export const isSessionEntry = (p: Procedure) => p.kind === 'جلسة' || p.kind === 'جلسة خبراء';
/** Entries that set the next sitting: sessions, and the filing of a case with its first hearing date. */
const setsNext = (p: Procedure) => isSessionEntry(p) || p.kind === 'قيد الدعوى';
const byDate = (a: Procedure, b: Procedure) => (a.date || '').localeCompare(b.date || '');

/** The latest session (or filing) of the current court level. */
export function lastSitting(c: CaseRecord): Procedure | undefined {
  return (c.procedures || []).filter(setsNext).sort(byDate).at(-1);
}
/** What was held before a day: the sitting of that day itself, once posted, is not its own previous one. */
export const sittingBefore = (c: CaseRecord, date: string) => (c.procedures || []).filter(p => setsNext(p) && (p.date || '') < date).sort(byDate).at(-1);
/** The date the case is next expected in court: what the latest sitting adjourned it to. */
export const nextSitting = (c: CaseRecord) => { const p = lastSitting(c); return valid(p?.followup) ? p!.followup! : ''; };

/** Decisions that end the sittings of a level, so no next date is expected after them. */
const ENDS = ['صدور الحكم', 'شطب الدعوى', 'وقف الدعوى', 'إيداع التقرير', 'حجزت للتقرير', 'ترك الخصومة', 'انقطاع سير الخصومة', 'إلغاء الحكم وإعادة الدعوى لأول درجة'];
const decisionOf = (p: Procedure) => String(p.decision || p.text?.split(' — ')[0] || '').trim();
const live = (c: CaseRecord) => isFiled(c) && !c.archived;

/** Cases whose sitting falls on `date` and still need its result posted (ترحيل الجلسات). */
export function dueForPosting(records: CaseRecord[], date: string) {
  return records.filter(c => live(c) && nextSitting(c) === date).sort((a, b) => String(lastSitting(a)?.court || a.court).localeCompare(String(lastSitting(b)?.court || b.court)));
}

export type PostingError = { kind: 'notPosted' | 'noNextDate' | 'weekend' | 'backwards' | 'judgmentPending'; label: string; date: string; /** The sitting is in the office calendar alone. */ booked?: CalendarHearing };
export const POSTING_ERRORS: Record<PostingError['kind'], string> = {
  notPosted: 'جلسة مضت دون ترحيل', noNextDate: 'تأجيل دون موعد الجلسة التالية', weekend: 'الجلسة التالية في عطلة نهاية الأسبوع',
  backwards: 'الجلسة التالية قبل تاريخ الجلسة', judgmentPending: 'موعد النطق بالحكم مضى دون تسجيل الحكم',
};
/**
 * Mistakes and gaps in the sessions posting (أخطاء الترحيل): a sitting date passed without its result, an adjournment
 * without the next date, a next date on a Friday or Saturday or before the sitting itself, and a reserved judgment
 * whose date passed with no judgment recorded.
 */
export function postingErrors(c: CaseRecord, today: string, booked?: CalendarHearing[]): PostingError[] {
  if (!live(c)) return [];
  const missed = calendarOnly(c, booked).filter(w => w.dueDate < today && !['done', 'not_done'].includes(w.status)).map((w): PostingError => ({ kind: 'notPosted', label: POSTING_ERRORS.notPosted, date: w.dueDate, booked: w }));
  const p = lastSitting(c); if (!p) return missed;
  const decision = decisionOf(p), next = valid(p.followup) ? p.followup : '', out = missed;
  const add = (kind: PostingError['kind'], date: string) => out.push({ kind, label: POSTING_ERRORS[kind], date });
  const reserved = /^(حجز للحكم|مد أجل النطق)/.test(decision);
  // A sitting written in a daily report is in the reporter's own words: without a next date it is asked about, unless
  // the words say the sittings ended, so no case leaves the roll unnoticed.
  const reported = p.source === 'التقرير اليومي' && !/^(صدر|صدور|شطب|وقف|ترك|انقطاع|إيداع|ايداع|حجزت للتقرير|إلغاء الحكم)/.test(decision);
  if (!next && !ENDS.includes(decision) && (reported || /^(تأجيل|حجز|مد أجل|إحالة|إعادة|معاينة)/.test(decision) || p.kind === 'قيد الدعوى')) add('noNextDate', p.date);
  if (next && next < today) add(reserved && !c.date ? 'judgmentPending' : 'notPosted', next);
  if (next && isWeekend(next)) add('weekend', next);
  if (next && valid(p.date) && next < p.date) add('backwards', next);
  return out;
}

export type Sitting = { c: CaseRecord; date: string; time: string; court: string; venue: string; last?: Procedure; required: string; /** What the court's own roll says it is for. */ said?: string };
/** What the court asked for at the last sitting, for preparing the next one. */
// Said as what to do (owner, 16 November 2026: «he says it should be already clear what to do»): the court's own words
// from its roll («لورود التقرير», «للاطلاع منا», «اول جلسه (تم الاعلان)»…) and the app's own decisions alike, checked
// against the decisions actually in the register; anything else is shown as the decision itself.
const plain = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u065Fـ]/g, '').replace(/\s+/g, ' ').trim();
const ACTIONS: [RegExp, string | ((d: string) => string)][] = [
  [/للشطب/, 'تُترك للشطب (لا حضور)'],
  [/صدور الحكم/, 'راجع: صدر الحكم ولا تزال للقضية جلسة'],
  [/حجز للحكم|للحكم|النطق|مد اجل/, 'حضور النطق بالحكم وتدوين المنطوق'],
  [/مذكرات الختاميه|المذكرات الختاميه|مذكرات ختاميه/, 'تقديم المذكرة الختامية'],
  [/تعقيب.*شهود|اقوال الشهود/, 'التعقيب على أقوال الشهود'],
  [/شهود/, 'إحضار الشهود'],
  [/ادخال خصم/, 'إدخال الخصم الجديد وإعلانه'],
  [/الامانه|امانه الخبير/, 'سداد أمانة الخبير'],
  [/ورود التقرير|للتقرير|بورود التقرير/, 'متابعة ورود تقرير الخبير، والاطلاع عليه والتعقيب'],
  [/ورود الملف/, 'متابعة ورود الملف'],
  [/اطلاع/, d => /منهم/.test(d) && !/منا/.test(d) ? 'حضور واستلام رد الخصم (الأجل لهم)' : 'إعداد مذكرة الرد (الأجل لنا)'],
  [/مستندات/, 'تقديم المستندات المطلوبة'],
  [/اعلان|اخطار/, d => /منا/.test(d) && !/تم الاعلان/.test(d) ? 'إعلان الخصم (الإعلان علينا)' : /اول جلسه/.test(d) ? '' : 'متابعة إعلان الخصم'],
  [/خبراء|معاينه|حضور الاطراف|احاله/, 'حضور جلسة الخبراء'],
  [/اداري/, 'حضور (تأجيل إداري)'],
  [/اول جلسه/, d => /تم الاعلان/.test(d) ? 'الخصم معلن: حضور أول جلسة وتقديم المستندات' : 'حضور أول جلسة وتقديم الصحيفة والمستندات'],
];
export function requiredAction(p?: Procedure) {
  if (!p) return 'حضور أول جلسة وتقديم الصحيفة والمستندات';
  const d = decisionOf(p), t = plain(d);
  for (const [re, what] of ACTIONS) if (re.test(t)) { const a = typeof what === 'string' ? what : what(t); if (a) return a; }
  return d ? 'حسب القرار: ' + d : 'متابعة';
}
/** Whether a sitting is for pronouncing judgment (its roll line is then for the judgment's words). */
export const forJudgment = (required: string) => required.startsWith('حضور النطق');
// The old register wrote «الخبراء» for the experts' office: one place under one name, or the experts' roll misses it.
const venueName = (p?: Procedure) => p?.kind === 'جلسة خبراء' || /خبراء/.test(String(p?.venue || '')) ? EXPERTS : String(p?.venue || 'المحكمة');
/** Where a sitting that is being recorded is held: at the experts when the one before it was, or sent the case there; `held`: `p` is that sitting itself. */
export const sittingVenue = (p?: Procedure, held = false) => !held && /^إحالة إلى إدارة الخبراء/.test(String(p?.decision || '')) ? EXPERTS : venueName(p);
/** Sittings from `from` to `to` (inclusive), by date then court: the sessions roll and its follow-up. */
export function sittingsBetween(records: CaseRecord[], from: string, to: string): Sitting[] {
  return records.filter(live).flatMap(c => {
    const last = lastSitting(c), date = nextSitting(c);
    if (!date || date < from || date > to) return [];
    return [{ c, date, time: String(last?.nextTime || ''), court: String(last?.court || c.court || ''), venue: venueName(last), last, required: requiredAction(last) }];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.court.localeCompare(b.court) || a.time.localeCompare(b.time));
}

/**
 * Where a hearing in the office calendar sits, from its place as the court roll gives it («الأحمدى · ت جزئى / 7 ·
 * الدور 1 · غرفة 8»): the courthouse, the circuit's kind and number, the floor and the room (owner, 18 November 2026:
 * the roll should say the floor, the room and the circuit).
 */
export function placeParts(location: string) {
  const parts = (location || '').split('·').map(p => p.trim()).filter(Boolean);
  const floor = /الدور\s*([^\s·]+)/.exec(location || '')?.[1] || '', room = /(?:غرفة|قاعة|الغرفة|القاعة)\s*([^\s·]+)/.exec(location || '')?.[1] || '';
  const circuit = parts.find(p => p.includes('/') && !/الدور|غرفة|قاعة/.test(p)) || '';
  const m = /^(.*?)\s*\/\s*([^/]+)$/.exec(circuit);
  const courthouse = parts.find(p => p !== circuit && !/الدور|غرفة|قاعة/.test(p)) || '';
  return { courthouse, kind: m ? m[1].trim() : '', number: m ? m[2].trim() : '', floor, room };
}
export type CalendarHearing = { caseId: string; kind: string; dueDate: string; dueTime: string; status: string; location: string; notes?: string; title?: string };
export const EXPERTS = 'إدارة الخبراء';
/** Where a calendar hearing sits: the experts' office when its title or place says so, the court otherwise. */
export const hearingVenue = (w: { title?: string; location?: string }) => /خبراء/.test((w.title || '') + ' ' + (w.location || '')) ? EXPERTS : 'المحكمة';
/** Court sittings or expert sittings only, as the court's own roll can be printed (owner, 7 December 2026). */
export type SittingVenue = '' | 'court' | 'experts';
export const venueMatches = (venue: string, only: SittingVenue) => !only || (only === 'experts') === (venue === EXPERTS);
// What the court's roll says the hearing is for, kept in the calendar entry's note («الغرض: لورود التقرير»).
export const purposeOf = (notes = '') => /الغرض:\s*([^·]+)/.exec(notes)?.[1].trim() || '';
/** The court or the experts' office of a calendar hearing, as a session keeps it («ت جزئى / 7»). */
export const hearingCourt = (w: { title?: string; location?: string }) => {
  if (hearingVenue(w) === EXPERTS) return (w.location || '').replace(/^إدارة الخبراء\s*·\s*/, '');
  const at = placeParts(w.location || '');
  return [at.kind, at.number].filter(Boolean).join(' / ');
};
/** Its place as it is read, the room called «مكتب» as everywhere in the office. */
export const placeText = (location = '') => location.replace(/(?:الغرفة|غرفة|القاعة|قاعة)(?=\s*[^\s·])/g, 'مكتب');
/** The calendar's hearings of each case. The list is worked out once for as long as the calendar is the same. */
const byCase = new WeakMap<object, Map<string, CalendarHearing[]>>();
export function hearingsByCase<W extends CalendarHearing>(work: W[]): Map<string, W[]> {
  let m = byCase.get(work) as Map<string, W[]> | undefined;
  if (!m) {
    m = new Map();
    for (const w of work) if (w.kind === 'hearing' && w.caseId && w.status !== 'cancelled' && valid(w.dueDate)) { const l = m.get(w.caseId); if (l) l.push(w); else m.set(w.caseId, [w]); }
    byCase.set(work, m);
  }
  return m;
}
/**
 * The hearings of a case that only the office calendar has: brought from the court's roll, with no word of that day in the
 * case's log. They are sittings like any other (30 December 2026: the day's list told only those the log expected, so
 * whoever could open the case never saw them). A day the log has, as the next sitting, as one held or as the day of the
 * judgment, is that sitting; only a second one at the other place, the court or the experts, stands by itself.
 */
export function calendarOnly<W extends CalendarHearing>(c: CaseRecord, booked?: W[]): W[] {
  if (!booked?.length || !live(c)) return [];
  const last = lastSitting(c), next = nextSitting(c), stages = stagesOf(c), out: W[] = [];
  const held = [...(c.procedures || []), ...stages.flatMap(x => x.procedures || [])].filter(isSessionEntry), judged = new Set([c.date, ...stages.map(x => String((x as { date?: string }).date || ''))]);
  for (const day of new Set(booked.map(w => w.dueDate))) {
    const places = new Map<string, W>();
    for (const w of booked) if (w.dueDate === day && !places.has(hearingVenue(w))) places.set(hearingVenue(w), w);
    const known = [...(next === day ? [venueName(last)] : []), ...held.filter(p => p.date === day).map(venueName), ...(judged.has(day) ? ['المحكمة'] : [])];
    if (!known.length) out.push(...places.values());
    else if (places.size > 1) { if (!known.includes(EXPERTS)) out.push(places.get(EXPERTS)!); else if (known.every(v => v === EXPERTS)) out.push(places.get('المحكمة')!); }
  }
  return out;
}

/**
 * The hearings roll: each case's next sitting from its session log, and the hearings in the office calendar that the log
 * does not have (those brought in from the court's roll), each with its calendar place when there is one.
 */
export function rollSittings(records: CaseRecord[], work: CalendarHearing[], from: string, to: string): (Sitting & { place?: ReturnType<typeof placeParts>; location?: string })[] {
  const own = sittingsBetween(records, from, to), byId = new Map(records.map(c => [c.id, c]));
  const booked = work.filter(w => w.kind === 'hearing' && w.status !== 'cancelled' && w.dueDate >= from && w.dueDate <= to && byId.has(w.caseId));
  // A case can sit before the court and before an expert on the same day: each is its own sitting.
  const key = (id: string, date: string, venue: string) => id + '|' + date + '|' + (venue === EXPERTS ? EXPERTS : 'المحكمة');
  const at = new Map(booked.map(w => [key(w.caseId, w.dueDate, hearingVenue(w)), w]));
  const seen = new Set(own.map(s => key(s.c.id, s.date, s.venue)));
  const extra = booked.filter(w => !seen.has(key(w.caseId, w.dueDate, hearingVenue(w))) && live(byId.get(w.caseId)!)).map(w => {
    const c = byId.get(w.caseId)!, last = sittingBefore(c, w.dueDate), place = placeParts(w.location), venue = hearingVenue(w);
    seen.add(key(w.caseId, w.dueDate, venue));
    return { c, date: w.dueDate, time: w.dueTime || '', court: hearingCourt(w) || (venue === EXPERTS ? '' : String(last?.court || c.court || '')), venue, last, required: purposeOf(w.notes) || requiredAction(last), said: purposeOf(w.notes), place: venue === EXPERTS ? undefined : place, location: w.location };
  });
  return [...own.map(s => { const w = at.get(key(s.c.id, s.date, s.venue)); const said = purposeOf(w?.notes); return !w?.location ? { ...s, said } : hearingVenue(w) !== EXPERTS ? { ...s, said, place: placeParts(w.location), location: w.location } : { ...s, said, location: w.location }; }), ...extra]
    .sort((a, b) => a.date.localeCompare(b.date) || a.court.localeCompare(b.court) || a.time.localeCompare(b.time));
}

export type Judgment = { c: CaseRecord; level: string; date: string; outcome: string; ruling: string; caseNumber: string; court: string; current: boolean };
/** Every judgment issued, at every court level, between two dates (empty bounds are open). */
export function judgmentsBetween(records: CaseRecord[], from = '', to = ''): Judgment[] {
  const within = (d: string) => valid(d) && (!from || d >= from) && (!to || d <= to);
  return records.filter(isFiled).flatMap(c => {
    const stages = Array.isArray(c.stages) ? c.stages as Record<string, unknown>[] : [];
    const past = stages.filter(s => within(String(s.date || ''))).map(s => ({ c, level: String(s.level || ''), date: String(s.date), outcome: String(s.outcome || ''), ruling: String(s.ruling || ''), caseNumber: String(s.caseNumber || ''), court: String(s.court || ''), current: false }));
    const now = within(c.date) ? [{ c, level: String(c.stage || ''), date: c.date, outcome: c.outcome, ruling: c.ruling, caseNumber: c.caseNumber, court: c.court, current: true }] : [];
    return [...past, ...now];
  }).sort((a, b) => b.date.localeCompare(a.date));
}

/** A case stayed or struck off by the court, or marked stayed by hand, with why and since when. */
export function stayOf(c: CaseRecord): { reason: string; since: string; manual: boolean } | null {
  if (!live(c)) return null;
  if (c.stayed) return { reason: String(c.stayReason || 'موقوفة'), since: String(c.stayDate || ''), manual: true };
  const p = lastSitting(c), d = p ? decisionOf(p) : '';
  if (p && /^(وقف الدعوى|شطب الدعوى|انقطاع سير الخصومة)/.test(d)) return { reason: d, since: p.date, manual: false };
  return null;
}
/**
 * A struck-off case must be renewed within sixty days of the striking off or it lapses; a stayed case is renewed once
 * the stay ends. Returns the renewal reminder date for struck-off cases (a reminder only: the lawyer confirms it).
 */
export const renewalDeadline = (s: { reason: string; since: string }) => s.reason.startsWith('شطب') && valid(s.since) ? shiftDays(s.since, 60) : '';

/** Filed, open cases with no fee agreement recorded (القضايا بدون عقود). */
export const withoutContract = (records: CaseRecord[]) => records.filter(c => live(c) && !String(c.contractNumber || '').trim() && !c.contractWaived);

export type ConsultationStatus = 'new' | 'study' | 'answered' | 'closed';
export const CONSULTATION_STATUSES: [ConsultationStatus, string][] = [['new', 'جديدة'], ['study', 'قيد الدراسة'], ['answered', 'تم الرد'], ['closed', 'مغلقة']];
export const CONSULTATION_TYPES = ['شفهية', 'مكتوبة', 'مراجعة عقد', 'صياغة عقد', 'رأي قانوني', 'أخرى'];

/** The pages of the cases desk, with their sidebar label and a one-line description. */
export type DeskPage='adminWork'|'posting'|'postingErrors'|'look'|'roll'|'followup'|'statements'|'summary'|'consultations'|'judgments'|'noContract'|'study'|'stayed';
export const DESK_PAGES:[DeskPage,string,string][]=[
 ['posting','ترحيل الجلسات','سجّل قرار كل جلسة وموعد الجلسة التالية.'],
 ['postingErrors','أخطاء الترحيل','جلسات لم تُرحَّل، أو رُحّلت بموعد ناقص أو غير صحيح.'],
 ['look','يستحق نظرة','أحكام لا توافق نتيجتها المسجلة، وتواريخ تبدو غير صحيحة.'],
 ['roll','سجل الجلسات','جلسات الفترة مرتبة بالتاريخ، ثم المحكمة والدور والمكتب، جاهزة للطباعة.'],
 ['followup','متابعة الجلسات','الجلسات القادمة وما طلبته المحكمة، والمكلف بحضورها.'],
 ['statements','كشوف القضايا','كشف قضايا موكل أو محامٍ أو محكمة، للطباعة أو الإرسال.'],
 ['summary','ملخص الموكلين','قضايا كل موكل حسب حالة الملف ودرجة التقاضي، مجمعة تحت الأشخاص المرتبطين بأكثر من ملف.'],
 ['consultations','الاستشارات','طلبات الرأي القانوني ومواعيد الرد عليها.'],
 ['adminWork','سجل الأعمال الإدارية','الأعمال الإدارية في فترة بكل القضايا وحالتها: منجز أو مؤجل أو غير منجز، للطباعة.'],
 ['judgments','الأحكام الصادرة','الأحكام الصادرة في فترة بكل درجات التقاضي، بما فيها الدرجات السابقة، للطباعة.'],
 ['noContract','القضايا بدون عقود','قضايا مفتوحة لم يُسجل لها عقد أتعاب.'],
 ['study','قضايا تحت الدراسة','قضايا قبل رفعها: الدراسة ثم القيد.'],
 ['stayed','القضايا الموقوفة','قضايا موقوفة أو مشطوبة، ومواعيد تجديدها.'],
];
