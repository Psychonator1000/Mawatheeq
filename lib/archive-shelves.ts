// Shelves held by the dates of their sittings, and the sittings each paper file is wanted for (owner, 23 December 2026).
import type { ArchiveFile, LocationData } from './archive.ts';
import type { CaseSummary } from './departments.ts';

/** A sitting of a case, as the archive sees it. */
export type Sitting = { caseId: string; date: string; time: string; court: string; lawyer: string; assigneeId: string };
/** Which kind of shelf a file was taken from. */
export type ShelfSource = '' | 'cases' | 'sittings';
export const SHELF_SOURCES: Record<Exclude<ShelfSource, ''>, string> = { cases: 'رف القضايا', sittings: 'رف الجلسات' };

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const dmy = (d: string) => d.split('-').reverse().join('/');
/** The first and last day of a month written «2027-01». */
export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number);
  return [`${ym}-01`, `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`];
}
export function shiftMonth(ym: string, n: number) {
  const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
/** The month a period covers exactly, or '' for any other period. */
export function wholeMonth(from: string, to: string) {
  const ym = from.slice(0, 7); if (!/^\d{4}-\d{2}$/.test(ym)) return '';
  const [a, b] = monthRange(ym); return a === from && b === to ? ym : '';
}
type Dated = Pick<LocationData, 'shelfKind' | 'dateFrom' | 'dateTo'>;
export const isSittingShelf = (l?: Dated) => l?.shelfKind === 'sittings' && !!l.dateFrom && !!l.dateTo;
/** What a sittings shelf is called: «جلسات يناير 2027», or its days. An ordinary shelf has no such name. */
export function shelfPeriod(l?: Dated) {
  if (!l || !isSittingShelf(l)) return '';
  const from = l.dateFrom!, to = l.dateTo!, ym = wholeMonth(from, to);
  if (ym) return 'جلسات ' + monthName(ym);
  return 'جلسات ' + (from === to ? dmy(from) : from.slice(0, 4) === to.slice(0, 4) ? `${dmy(from).slice(0, 5)} – ${dmy(to)}` : `${dmy(from)} – ${dmy(to)}`);
}
export const covers = (l: Dated, day: string) => isSittingShelf(l) && l.dateFrom! <= day && day <= l.dateTo!;
export const shelfEnded = (l: Dated, today: string) => isSittingShelf(l) && l.dateTo! < today;

/** One paper file serves every judgment of its case, so a sitting of any of them wants that file. */
export const paperKey = (c: Pick<CaseSummary, 'id' | 'code' | 'insurance'>) => c.code ? (c.insurance ? 'T' : '') + c.code : 'id:' + c.id;
/** Each file's sittings, soonest first. */
export function sittingsByFile(files: ArchiveFile[], cases: CaseSummary[], sittings: Sitting[]) {
  const key = new Map(cases.map(c => [c.id, paperKey(c)])), byKey = new Map<string, Sitting[]>();
  for (const s of sittings) { const k = key.get(s.caseId); if (k) byKey.set(k, [...(byKey.get(k) || []), s]); }
  const out = new Map<string, Sitting[]>();
  for (const f of files) {
    const list = f.caseId ? byKey.get(key.get(f.caseId) || '') : undefined;
    if (list) out.set(f.id, [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)));
  }
  return out;
}
/** A file's next sitting from a day on. */
export const sittingFrom = (list: Sitting[] | undefined, day: string) => list?.find(s => s.date >= day);
/**
 * Where a file was most likely taken from: the kind of the shelf it is kept on; with no shelf recorded, the sittings
 * shelf when its sitting is within a month. Shown on the sheet and changed there when it is otherwise.
 */
export function likelySource(shelf: Dated | undefined, next: Sitting | undefined, today: string): Exclude<ShelfSource, ''> {
  if (shelf) return isSittingShelf(shelf) ? 'sittings' : 'cases';
  return next && Date.parse(next.date) - Date.parse(today) <= 31 * 864e5 ? 'sittings' : 'cases';
}
