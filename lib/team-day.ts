// The team's day as one table (owner, 26 December 2026, choosing between drawings: «Build E with G»): a line a person with
// every sitting as a small tile, so nothing is told twice. Read from the day's missions, the reports and what waits.
import { carriesHeld, cleanReport, daySummary, passesFilter, readReport, REPORT_PARTS, teamStatus, toBeWritten, type Mission, type MissionFilter, type ReportLine, type ReportPart, type StoredReport, type WaitingReport } from './daily-report.ts';
import { titled } from './staff-accounts.ts';
import type { HeldSitting } from './report-waiting.ts';

export const clock = (iso?: string | null) => iso ? new Intl.DateTimeFormat('ar-KW-u-nu-latn', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '';
export const weekday = (d: string) => new Intl.DateTimeFormat('ar-KW', { weekday: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));

/** The short name of each part of the report, for a person's line. */
export const PART_SHORT: Record<ReportPart, string> = { hearings: 'جلسات', tasks: 'مهام', admin: 'إداري', external: 'خارجي', other: 'أخرى', pending: 'متابعة' };

/** open: not posted yet; late: its day has passed; waiting: sent, and in no case until confirmed; done: in its case. */
export type TileState = 'open' | 'late' | 'waiting' | 'done';
export const TILE_STATES: Record<TileState, string> = { open: 'لم تُرحّل', waiting: 'بانتظار الاعتماد', done: 'في القضية', late: 'متأخرة' };
/** One sitting on the table, by its case's code. `held`: entered straight into the case, for this person to confirm. */
export type Tile = { key: string; code: string; state: TileState; about: string; mission?: Mission; held?: HeldSitting };
export type TeamLine = {
  /** The account; '' for the sittings and tasks nobody has; the name for a lawyer without an account here. */
  id: string; name: string; member: boolean; status?: 'sent' | 'draft' | 'none'; report?: StoredReport;
  /** What of his waits for the person reading. */ mine: boolean;
  tiles: Tile[]; late: Tile[]; work: Mission[]; lateCount: number; /** What the report holds besides its sittings. */ said: string;
};

/** The case a report's sitting is about: picked by its code, or carried in the key of a posted one («h:case:day»). */
export const lineCaseId = (l: ReportLine) => l.caseId || l.key?.match(/^h:(.+):\d{4}-\d{2}-\d{2}$/)?.[1] || '';

export function teamLines({ expected, reports, missions, held, waiting, date, only = 'all', entered }: {
  expected: { userId: string; username: string; displayName: string }[]; reports: StoredReport[]; missions: Mission[]; held: HeldSitting[]; waiting: WaitingReport[]; date: string; /** Sittings alone, tasks alone, or what is late: what each line shows, not who is on the table. */ only?: MissionFilter;
  /** «case|day» of what was confirmed a moment ago: in its case already, though the copy of the cases here is not read again yet. */ entered?: ReadonlySet<string>;
}): TeamLine[] {
  const team = teamStatus(expected, reports, date), onTeam = new Set(team.map(t => t.userId)), byLine = new Map<string, Mission[]>();
  for (const m of missions) { const id = m.whoId && onTeam.has(m.whoId) ? m.whoId : m.whoId || m.who; const l = byLine.get(id); if (l) l.push(m); else byLine.set(id, [m]); }
  // The cases a waiting report names, whoever wrote it: their sittings are posted, only not confirmed.
  const sent = new Set(team.flatMap(t => t.report?.confirm === 'waiting' ? [...readReport(t.report.payload).hearings.filter(l => !l.logged).map(lineCaseId), ...(t.report.heldCases || [])] : []));
  const heldOf = (caseId: string, day: string) => held.find(h => h.caseId === caseId && h.date === day);
  const tile = (m: Mission): Tile => {
    const h = m.c && heldOf(m.c.id, m.date), inCase = m.state === 'done' || !!m.c && !!entered?.has(m.c.id + '|' + m.date), waits = !inCase && (!!h || (!!m.c && sent.has(m.c.id)));
    return { key: m.key, code: m.title, state: waits ? 'waiting' : inCase ? 'done' : m.state, about: [m.sub, m.place, m.time, m.result].filter(Boolean).join(' · '), mission: m, held: h || undefined };
  };
  const shown = new Set(missions.filter(m => m.kind === 'hearing' && m.date === date && m.c).map(m => m.c!.id));
  const line = (id: string, name: string, member: boolean, own: Mission[], t?: (typeof team)[number]): TeamLine => {
    const all = own.filter(m => m.kind === 'hearing').map(tile), work = own.filter(m => m.kind !== 'hearing'), has = new Set(own.map(m => m.c?.id)), extra: Tile[] = [];
    const payload = t?.report ? cleanReport(readReport(t.report.payload)) : null;
    // A sitting he attended for someone else, or of a case this account does not list: told by his report.
    for (const l of payload?.hearings || []) {
      const c = lineCaseId(l); if (!c || has.has(c)) continue; has.add(c);
      const waits = t!.report!.confirm === 'waiting' && (carriesHeld(l, t!.report!.heldCases) || toBeWritten(l, 'hearings'));
      if (waits || l.logged || l.key) extra.push({ key: 'r:' + c, code: l.text || 'قضية', state: waits ? 'waiting' : 'done', about: [l.court, l.result].filter(Boolean).join(' · ') });
    }
    for (const h of held) if (t && h.userId === t.userId && h.date === date && !has.has(h.caseId) && !shown.has(h.caseId))
      extra.push({ key: 's:' + h.id, code: h.code || h.client || 'قضية', state: 'waiting', about: [[h.client, h.opponent].filter(Boolean).join(' ضد '), h.court, h.text].filter(Boolean).join(' · '), held: h });
    const order: Record<TileState, number> = { late: 0, waiting: 1, open: 2, done: 3 }, time = (x: Tile) => x.mission?.time || '99';
    const inOrder = (l: Tile[]) => l.sort((a, b) => order[a.state] - order[b.state] || time(a).localeCompare(time(b)) || a.code.localeCompare(b.code, 'en', { numeric: true }));
    const sum = payload && daySummary(payload), late = all.filter(x => x.state === 'late');
    const said = sum ? [...REPORT_PARTS.filter(({ key }) => key !== 'hearings' && sum[key]).map(({ key }) => `${PART_SHORT[key]} ${sum[key]}`), ...(payload!.notes ? ['ملاحظات'] : [])].join(' · ') : '';
    const sittings = only === 'all' || only === 'hearing';
    return { id, name, member, status: t?.status, report: t?.report, mine: !!t && (waiting.some(w => w.userId === t.userId && w.date === date) || held.some(h => h.userId === t.userId)),
      tiles: sittings ? inOrder([...all.filter(x => x.state !== 'late'), ...extra]) : [], late: sittings || only === 'late' ? inOrder(late) : [], work: work.filter(m => passesFilter(m, only)), lateCount: late.length + work.filter(m => m.state === 'late').length, said };
  };
  const lines = team.map(t => line(t.userId, t.displayName ? titled(t.displayName) : t.username, true, byLine.get(t.userId) || [], t));
  for (const [id, own] of byLine) if (!onTeam.has(id)) lines.push(line(id, own[0].who, !!own[0].whoId, own));
  // First what waits for the reader, then who has not written or not finished; those who write no report, and at the foot what nobody has.
  const rank = (l: TeamLine) => !l.id ? 9 : l.mine ? 0 : !l.status ? 5 : l.status === 'none' ? 1 : l.status === 'draft' || l.report?.confirm === 'returned' ? 2 : l.report?.confirm === 'waiting' ? 3 : 4;
  return lines.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ar'));
}

export type LineFilter = 'all' | 'none' | 'draft' | 'sent' | 'late';
export const LINE_FILTERS: [LineFilter, string][] = [['all', 'الكل'], ['none', 'لم يكتب'], ['draft', 'مسودة'], ['sent', 'أُرسل'], ['late', 'متأخر عليه']];
export const passesLine = (l: TeamLine, f: LineFilter) => f === 'all' || (f === 'late' ? l.lateCount > 0 : l.status === f);
