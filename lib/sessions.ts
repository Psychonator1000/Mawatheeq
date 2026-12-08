// Court and expert sessions (الجلسات). Each session is kept in the case's procedure log for its court level,
// so closing a level keeps its sessions with it. The decision says what happens next: an adjournment brings
// the next session date, a reserved judgment the pronouncement date, a judgment closes the level's sessions.
import type { CaseRecord, Procedure } from './domain';

/** Where a session is held. «جلسة تحقيق» and «شئون» are recorded as court sessions, with their own name as the venue. */
export const VENUES = ['المحكمة', 'إدارة الخبراء', 'جلسة تحقيق', 'شئون'] as const;
export type Venue = typeof VENUES[number];
export type Decision = { label: string; next: 'session' | 'judgment' | 'none'; experts?: boolean; judgment?: boolean };
export const DECISIONS: Decision[] = [
  { label: 'أول جلسة', next: 'session' },
  { label: 'أول جلسة استئناف', next: 'session' },
  { label: 'أول جلسة تمييز', next: 'session' },
  { label: 'تأجيل للإعلان', next: 'session' },
  { label: 'تأجيل للاطلاع والرد', next: 'session' },
  { label: 'تأجيل لتقديم مستندات', next: 'session' },
  { label: 'تأجيل لسماع الشهود', next: 'session' },
  { label: 'تأجيل إداري', next: 'session' },
  { label: 'حجز للحكم', next: 'judgment' },
  { label: 'مد أجل النطق بالحكم', next: 'judgment' },
  { label: 'صدور الحكم', next: 'none', judgment: true },
  { label: 'إحالة إلى إدارة الخبراء', next: 'session', experts: true },
  { label: 'إعادة الدعوى من الخبراء', next: 'session' },
  { label: 'عدم الاختصاص والإحالة', next: 'session' },
  { label: 'إلغاء الحكم وإعادة الدعوى لأول درجة', next: 'none' },
  { label: 'شطب الدعوى', next: 'none' },
  { label: 'وقف الدعوى', next: 'none' },
  { label: 'أخرى', next: 'session' },
];
export const EXPERT_DECISIONS: Decision[] = [
  { label: 'تأجيل لحضور الأطراف', next: 'session' },
  { label: 'تأجيل لتقديم مستندات', next: 'session' },
  { label: 'معاينة', next: 'session' },
  { label: 'حجزت للتقرير', next: 'none' },
  { label: 'أخرى', next: 'session' },
];
/** Sessions saved before 8 December 2026 say «إيداع التقرير» for what is now «حجزت للتقرير». */
export const REPORT_DECISION = 'حجزت للتقرير', OLD_REPORT_DECISION = 'إيداع التقرير';
const current = (label: string) => label === OLD_REPORT_DECISION ? REPORT_DECISION : label;
export const decisionOf = (venue: string, label: string) => (venue === 'إدارة الخبراء' ? EXPERT_DECISIONS : DECISIONS).find(d => d.label === current(label));
export const isSession = (p: Procedure) => p.kind === 'جلسة' || p.kind === 'جلسة خبراء';

export type SessionInput = { date: string; venue: Venue; court: string; decision: string; details: string; nextDate: string; nextTime: string; recordedBy: string;
  /** At the experts: the expert's name, the floor and the office number. */
  expert?: string; expertFloor?: string; expertOffice?: string;
  /** «لجنة ثلاثية»: three experts sit together, so two more names. */
  committee?: boolean; expert2?: string; expert3?: string };
/** The procedure-log entry for a session. */
export function sessionProcedure(s: SessionInput, id: string = crypto.randomUUID()): Procedure {
  const d = decisionOf(s.venue, s.decision), next = d?.next === 'none' ? '' : s.nextDate;
  return {
    id, date: s.date, kind: s.venue === 'إدارة الخبراء' ? 'جلسة خبراء' : 'جلسة', venue: s.venue, court: s.court.trim(), decision: s.decision,
    text: [s.decision, s.details.trim()].filter(Boolean).join(' — '), followup: next, nextTime: next ? s.nextTime : '', recordedBy: s.recordedBy, source: 'إدخال يدوي',
    ...(s.venue === 'إدارة الخبراء' ? { expert: (s.expert || '').trim(), expertFloor: (s.expertFloor || '').trim(), expertOffice: (s.expertOffice || '').trim(),
      ...(s.committee ? { committee: true, expert2: (s.expert2 || '').trim(), expert3: (s.expert3 || '').trim() } : {}) } : {}),
  };
}
/** The form values of a recorded session, for editing it. */
export function sessionInput(p: Procedure): SessionInput {
  const raw = p.decision || '', decision = current(raw), text = p.text || '';
  const details = raw && text.startsWith(raw) ? text.slice(raw.length).replace(/^\s*—\s*/, '') : raw ? '' : text;
  return { date: p.date, venue: p.kind === 'جلسة خبراء' || p.venue === 'إدارة الخبراء' ? 'إدارة الخبراء' : (VENUES as readonly string[]).includes(p.venue || '') ? p.venue as Venue : 'المحكمة', court: p.court || '', decision, details, nextDate: p.followup || '', nextTime: p.nextTime || '', recordedBy: p.recordedBy || '', expert: p.expert || '', expertFloor: p.expertFloor || '', expertOffice: p.expertOffice || '', committee: !!p.committee, expert2: p.expert2 || '', expert3: p.expert3 || '' };
}
/** Title of the hearing created for the next session. */
export function nextSessionTitle(s: SessionInput, level: string, c: Pick<CaseRecord, 'code' | 'autoNumber'>) {
  const ref = c.code || c.autoNumber || '';
  const what = decisionOf(s.venue, s.decision)?.next === 'judgment' ? 'النطق بالحكم' : s.venue === 'إدارة الخبراء' || decisionOf(s.venue, s.decision)?.experts ? 'جلسة خبراء' : 'جلسة';
  return `${what} · ${level}${ref ? ' · ' + ref : ''}`;
}
/** Where the next session is held: a referral moves the case to the experts, a return brings it back to court. */
export function nextVenue(s: SessionInput): Venue {
  if (decisionOf(s.venue, s.decision)?.experts) return 'إدارة الخبراء';
  if (s.venue === 'إدارة الخبراء' && current(s.decision) === REPORT_DECISION) return 'المحكمة';
  return s.venue;
}
