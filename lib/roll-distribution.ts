// «توزيع الرول» (the office's boss, 30 December 2026): for every sitting of a day, the lawyer who attends it, the adviser
// who attends it (before experts, «الشئون» and «التحقيقات») and the administrator who follows its decision. The page shows a
// name suggested for each; nothing is kept until «اعتماد التوزيع». A lead gives the sittings to the people under them only:
// their own columns, and a place that somebody else has is `FAR`, whose name the server does not send.
import { EXPERTS, hearingVenue, rollSittings } from './case-desk.ts';
import { caseCode, normalize, type CaseRecord } from './domain.ts';
import { currentLevel, LEVEL_LABEL } from './case-stages.ts';
import { bySeat, seatOf, type Seat } from './court-place.ts';
import { lawyerKey } from './lawyer-match.ts';
import { sittingSeat } from './sessions-roll.ts';
import { plainName } from './staff-accounts.ts';
import type { WorkItem } from './office.ts';
import type { JobRole } from './permissions.ts';

export type Slot = 'lawyer' | 'counsel' | 'clerk';
export const SLOTS: [Slot, string][] = [['lawyer', 'المحامي'], ['counsel', 'المستشار'], ['clerk', 'الإداري']];
export type Names = Record<Slot, string>;
export const NOBODY: Names = { lawyer: '', counsel: '', clerk: '' };
const ALL_SLOTS: Slot[] = ['lawyer', 'counsel', 'clerk'];
/** A place held by somebody who is not of the lead's people; an attendant is followed by the place of their job («*lawyer»). */
export const FAR = '*';
export const isFar = (id: string) => id.startsWith(FAR);
export type RollPerson = { id: string; name: string; owner?: boolean; jobs: JobRole[]; lawyerNames: string[] };
export type RollHearing = Pick<WorkItem, 'id' | 'revision' | 'caseId' | 'kind' | 'title' | 'dueDate' | 'dueTime' | 'status' | 'location' | 'notes' | 'assigneeId' | 'lawyerId' | 'counselId' | 'clerkId'>;
type RollSitting = ReturnType<typeof rollSittings>[number];
export type DistRow = {
  id: string; s: RollSitting; seat: Seat; hearing?: RollHearing;
  /** The courthouse, «الخبراء» or «الشئون والتحقيقات»: a sitting is given to people by its group. */
  group: string; kind: 'court' | 'experts' | 'inquiry';
  /** Who has to be there: the lawyer at a court, the adviser anywhere else. */
  lead: 'lawyer' | 'counsel';
  /** The names approved before, a place nobody gave yet left out; none when the sitting was never distributed. */
  stored: Partial<Names> | null; names: Names;
};

const CLERK_JOBS: JobRole[] = ['sessionsClerk', 'representative', 'officeAdmin', 'courier', 'executionClerk', 'secretary', 'dataEntry'];
/** What a person's jobs make them on the roll, the main job first; an account that follows a lawyer's name is a lawyer's. */
export function slotsOf(p: Pick<RollPerson, 'jobs' | 'lawyerNames'>): Slot[] {
  const of = (j: JobRole): Slot | '' => j === 'lawyer' || j === 'traineeLawyer' ? 'lawyer' : j === 'counsel' ? 'counsel' : CLERK_JOBS.includes(j) ? 'clerk' : '';
  const found = [...new Set(p.jobs.map(of).filter(Boolean) as Slot[])];
  return found.length || p.jobs.length || !p.lawyerNames.length ? found : ['lawyer'];
}
/** The people offered for a place: whoever does that job first, then anyone else it can be given to; to a lead (`ownOnly`) only the first. */
export function offered(people: RollPerson[], slot: Slot, ownOnly = false): RollPerson[] {
  const own = people.filter(p => slotsOf(p).includes(slot)); if (ownOnly) return own;
  const rest = people.filter(p => !own.includes(p));
  return [...own, ...(slot === 'clerk' ? rest.filter(p => !slotsOf(p).length) : rest.filter(p => slotsOf(p).some(s => s !== 'clerk')))];
}

const nameKey = (s: string) => lawyerKey(plainName(s));
/** The one person a case's lawyer name stands for: the same name, or the only one it shortens. */
export function personNamed<P extends Pick<RollPerson, 'name' | 'lawyerNames'>>(label: string, people: P[]): P | undefined {
  const k = nameKey(label || ''); if (!k) return undefined;
  const keys = (p: P) => [p.name, ...p.lawyerNames].map(nameKey).filter(Boolean), exact = people.filter(p => keys(p).includes(k));
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const near = people.filter(p => keys(p).some(x => x.startsWith(k + ' ') || k.startsWith(x + ' ')));
  return near.length === 1 ? near[0] : undefined;
}

const INQUIRY = /تحقيق|(^|\s)(ال)?(شئون|شؤون)(\s|$)/;
const kindOf = (venue: string, text: string): DistRow['kind'] => venue === EXPERTS ? 'experts' : venue === 'جلسة تحقيق' || venue === 'شئون' || INQUIRY.test(text) ? 'inquiry' : 'court';
export const GROUP_TITLES = { experts: 'الخبراء', inquiry: 'الشئون والتحقيقات' };
const groupOf = (kind: DistRow['kind'], courthouse: string) => kind === 'court' ? courthouse || 'محكمة غير محددة' : GROUP_TITLES[kind];
const groupKey = (kind: DistRow['kind'], courthouse: string) => kind === 'court' ? 'c:' + normalize(courthouse).replace(/^ال/, '') : kind;
function storedOf(h?: RollHearing): Partial<Names> | null {
  const said = h ? (Object.entries({ lawyer: h.lawyerId, counsel: h.counselId, clerk: h.clerkId }) as [Slot, string | undefined][]).filter(([, v]) => v !== undefined) : [];
  return said.length ? Object.fromEntries(said) : null;
}

/** Who had each court the last time before `date`: suggested again for it. */
function lastTime(hearings: RollHearing[], date: string, known: Set<string>) {
  const last = new Map<string, Names>();
  for (const h of hearings.filter(h => h.dueDate < date).sort((a, b) => b.dueDate.localeCompare(a.dueDate))) {
    const names = storedOf(h); if (!names) continue;
    const kind = kindOf(hearingVenue(h), (h.title || '') + ' ' + (h.location || '')), key = groupKey(kind, seatOf(h.location).courthouse), had = last.get(key) || { ...NOBODY };
    for (const [slot] of SLOTS) { const id = names[slot] || ''; if (!had[slot] && known.has(id)) had[slot] = id; }
    last.set(key, had);
  }
  return last;
}

/** The sittings of a day in the order of the roll, each with the names approved for it or the ones suggested. */
export function distribution(records: CaseRecord[], hearings: RollHearing[], date: string, people: RollPerson[]): DistRow[] {
  const known = new Set(people.map(p => p.id)), byId = new Map(people.map(p => [p.id, p])), before = lastTime(hearings, date, known), day = hearings.filter(h => h.dueDate === date);
  return rollSittings(records, day, date, date).map((s): DistRow => {
    const seat = sittingSeat(s), experts = s.venue === EXPERTS;
    const hearing = day.filter(h => h.caseId === s.c.id && (hearingVenue(h) === EXPERTS) === experts).sort((a, b) => Number(!!storedOf(b)) - Number(!!storedOf(a)))[0];
    const kind = kindOf(s.venue, hearing ? (hearing.title || '') + ' ' + (hearing.location || '') : ''), lead = kind === 'court' ? 'lawyer' : 'counsel', stored = storedOf(hearing), names: Names = { ...NOBODY, ...stored };
    // A place somebody gave stays as they gave it, even empty; the others are suggested.
    const open = (slot: Slot) => stored?.[slot] === undefined;
    if (ALL_SLOTS.some(open)) {
      // Whoever it is on already, in the place of their own job; the adviser a court's file belongs to does not go to court for it.
      const on = hearing?.assigneeId || '', who = byId.get(on), slot = isFar(on) ? ALL_SLOTS.find(s => s === on.slice(FAR.length)) : who && slotsOf(who)[0];
      if (slot && open(slot) && !(kind === 'court' && slot === 'counsel')) names[slot] = isFar(on) ? FAR : on;
      if (open(lead) && !names[lead]) names[lead] = [s.c.lawyer, s.c.lawyer2].map(l => personNamed(String(l || ''), people)).find(p => p && slotsOf(p).includes(lead))?.id || '';
      const again = before.get(groupKey(kind, seat.courthouse));
      if (again) { if (open(lead) && !names[lead]) names[lead] = again[lead]; if (open('clerk') && !names.clerk) names.clerk = again.clerk; }
    }
    return { id: s.c.id + '|' + (experts ? 'x' : 'c'), s, seat, hearing, group: groupOf(kind, seat.courthouse), kind, lead, stored, names };
  }).sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.kind === 'court' ? bySeat(a.seat, b.seat) : a.s.time.localeCompare(b.s.time) || bySeat(a.seat, b.seat)));
}
const ORDER = { court: 0, experts: 1, inquiry: 2 };
/** The rows under their courts, in the order of the roll. */
export function groupsOf(rows: DistRow[]): [string, DistRow[]][] {
  const groups = new Map<string, DistRow[]>();
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) || []), r]);
  return [...groups];
}

/** Where a sitting is, beside its floor and office: the circuit at a court, the experts' office, the place anywhere else. */
export function whereOf(r: DistRow): string {
  const { seat, s, kind } = r, circuit = [seat.kind, seat.number].filter(Boolean).join(' / '), place = String(s.location || '').split('·').map(p => p.trim()).filter(p => p && !/^(ال)?(غرفة|قاعة|مكتب|دور)\s/.test(p)).join(' · ');
  return (kind === 'court' ? circuit : kind === 'experts' ? [seat.courthouse === EXPERTS ? '' : seat.courthouse, seat.kind].filter(Boolean).join(' · ') || EXPERTS : place) || String(s.court || s.c.court || '');
}

/** Nobody is named to be there. */
export const missing = (names: Names) => !names.lawyer && !names.counsel;
/** Whether approving would change what is kept for a sitting, in the columns that are given here. */
export const unsaved = (r: DistRow, names: Names, slots = ALL_SLOTS) => slots.some(s => !isFar(names[s]) && names[s] !== (r.stored?.[s] || ''));

// A place that is only «إدارة الخبراء» or a court without its name says nothing about being in two places.
const placeOf = (r: DistRow) => r.kind === 'court' ? r.seat.courthouse && groupKey('court', r.seat.courthouse) : r.kind === 'experts' ? (r.seat.courthouse === EXPERTS ? '' : 'x:' + normalize(r.seat.courthouse)) : r.s.court ? 'i:' + normalize(r.s.court) : '';
/** Whoever is named to attend in two places on the day, with the sittings away from the first of them. */
export function twoPlaces(rows: DistRow[], names: Map<string, Names>): { people: Set<string>; at: Set<string> } {
  const first = new Map<string, string>(), people = new Set<string>(), at = new Set<string>();
  for (const r of rows) { const place = placeOf(r); if (!place) continue;
    for (const slot of ['lawyer', 'counsel'] as const) { const who = names.get(r.id)?.[slot]; if (!who || isFar(who)) continue;
      if (!first.has(who)) first.set(who, place); else if (first.get(who) !== place) { people.add(who); at.add(r.id + '|' + slot); } } }
  return { people, at };
}

/** The person behind a name on the distribution, with how many sittings of the day they hold in that place. */
export function tally(rows: DistRow[], names: Map<string, Names>, slot: Slot) {
  const n = new Map<string, number>();
  for (const r of rows) { const who = names.get(r.id)?.[slot]; if (who) n.set(who, (n.get(who) || 0) + 1); }
  return n;
}

export type SavedRow = { caseId: string; workId: string; revision: number; title: string; dueTime: string; location: string; lead: 'lawyer' | 'counsel'; lawyerId?: string; counselId?: string; clerkId?: string };
/** What approving sends: only the sittings whose names are not kept already, with the columns that are given here. */
export function toSave(rows: DistRow[], names: Map<string, Names>, slots = ALL_SLOTS): SavedRow[] {
  return rows.flatMap(r => { const n = names.get(r.id) || r.names; if (!unsaved(r, n, slots)) return [];
    const code = caseCode(r.s.c) || String(r.s.c.autoNumber || ''), what = r.kind === 'experts' ? 'جلسة خبراء' : r.kind === 'inquiry' ? 'جلسة تحقيق' : 'جلسة', court = String(r.s.court || r.s.c.court || '');
    return [{ caseId: r.s.c.id, workId: r.hearing?.id || '', revision: r.hearing?.revision || 0, title: [what, LEVEL_LABEL[currentLevel(r.s.c)], code].filter(Boolean).join(' · '), dueTime: r.s.time || '',
      location: r.kind === 'experts' && !/خبراء/.test(court) ? [EXPERTS, court].filter(Boolean).join(' · ') : court, lead: r.lead, ...Object.fromEntries(slots.map(s => [s + 'Id', n[s]])) }]; });
}

/** The day of each person named, for a roll of their own: attending first, then what they follow. */
export function byPerson(rows: DistRow[], names: Map<string, Names>, people: RollPerson[]): { person: RollPerson; rows: DistRow[] }[] {
  return people.map(person => ({ person, rows: rows.filter(r => SLOTS.some(([s]) => names.get(r.id)?.[s] === person.id)) })).filter(x => x.rows.length);
}

/** What each person is called on a button: the first name, with the second when two of them share it. */
export function shortNames(people: Pick<RollPerson, 'id' | 'name'>[]): Map<string, string> {
  const words = (p: { name: string }) => plainName(p.name).replace(/(^|\s)(عبد|أبو|ابو|بو)\s+/gu, '$1$2\u00a0').split(/[^\S\u00a0]+/).filter(Boolean);
  const count = new Map<string, number>(); for (const p of people) { const k = normalize(words(p)[0] || ''); count.set(k, (count.get(k) || 0) + 1); }
  return new Map(people.map(p => { const w = words(p); return [p.id, w.slice(0, (count.get(normalize(w[0] || '')) || 0) > 1 ? 2 : 1).join(' ') || p.name]; }));
}
/** The name the rows share in a place, `null` when they differ; a row with nobody, or with somebody else's, does not count. */
export function shared(rows: DistRow[], names: Map<string, Names>, slot: Slot): string | null {
  const all = new Set(rows.map(r => names.get(r.id)?.[slot] || '').filter(v => v && !isFar(v)));
  return all.size > 1 ? null : [...all][0] || '';
}
/** Whether a place has to be filled on a sitting: whoever attends it, and who follows its decision. */
export const wanted = (r: DistRow, slot: Slot) => slot === 'clerk' || slot === r.lead;
