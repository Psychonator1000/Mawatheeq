// «وقت العمل» (owner, 30 December 2026: «shows how much time a person worked», «for everyone, not just lawyers»): how long
// each person of the office used the app, day by day. The open app counts the seconds it is in front of the person and in
// use (`usageMeter`) and says them with its once-a-minute «ping»; the page reads them by the week. Pure functions.
import { addDays } from './domain.ts';

/** `spells`: stretches of use as minutes from midnight, in the office's time. */
export type WorkDay = { userId: string; day: string; seconds: number; spells: [number, number][] };
export type Sitting = { day: string; time: string; assigneeId: string; lawyerId: string; counselId: string };
export type WorkTime = {
  now: string; /** The first day anything was counted. */ since: string | null; /** Whose time is counted. */ staff: string[];
  seen: Record<string, { at: string; away: boolean }>; /** When each person's time last ran. */ last: Record<string, string>; days: WorkDay[]; sittings: Sitting[];
};

/**
 * Counts the time the app is in front of the person and in use. Looked at often; a gap of more than a minute and a half
 * between two looks is a computer that slept, and is not counted.
 */
export function usageMeter(active: () => boolean, clock: () => number = Date.now) {
  let at = clock(), was = active(), ms = 0;
  return {
    look() { const n = clock(), gap = n - at; if (was && gap > 0 && gap <= 90_000) ms += gap; at = n; was = active(); },
    /** The whole seconds since the last time; what is left of a second stays for the next. */
    take() { const s = Math.floor(ms / 1000); ms -= s * 1000; return s; },
    /** They could not be sent: kept for the next time, two minutes at most. */
    back(s: number) { ms = Math.min(ms + s * 1000, 120_000); },
  };
}

const dayOfWeek = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
/** The Sunday a day's week starts on. */
export const weekStart = (d: string) => addDays(d, -dayOfWeek(d));
/** 6:52. Under a minute of use is no time. */
export const hoursMinutes = (seconds: number) => { const m = Math.round(seconds / 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
export const sittingsWord = (n: number) => n === 1 ? 'جلسة' : n === 2 ? 'جلستان' : n <= 10 ? `${n} جلسات` : `${n} جلسة`;
/** «8:15 ص» from minutes after midnight. */
export const clockOf = (minutes: number) => { const m = Math.min(1439, Math.max(0, Math.round(minutes))), h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
const minutesOf = (time: string) => { const m = time.match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };

/** `sittings`: the times of the person's sittings that day (null: no hour written). */
export type DayCell = { day: string; seconds: number; spells: [number, number][]; sittings: (number | null)[] };
export type PersonTime = { id: string; cells: DayCell[]; seconds: number; sittings: number };

/** The week's days to show: Sunday to Thursday, and Friday or Saturday only when someone worked or had a sitting then. */
export function weekDays(start: string, data: WorkTime | null, today: string): string[] {
  const busy = new Set([...(data?.days || []).filter(d => d.seconds >= 30).map(d => d.day), ...(data?.sittings || []).filter(s => s.day <= today).map(s => s.day)]);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d, i) => i < 5 || busy.has(d));
}

/**
 * Everyone's week. `attends`: whether a sitting given to this account is one the person goes to (it stays with whoever
 * recorded it when its lawyer has no account); being named on it always counts. Sittings still ahead are not work yet.
 */
export function peopleTime(ids: string[], days: string[], data: WorkTime, today: string, attends: (id: string) => boolean): PersonTime[] {
  const time = new Map(data.days.map(d => [d.userId + d.day, d]));
  return ids.map(id => {
    const cells = days.map(day => {
      const d = time.get(id + day);
      const sittings = day > today ? [] : data.sittings.filter(s => s.day === day && (s.lawyerId === id || s.counselId === id || (s.assigneeId === id && attends(id))))
        .map(s => minutesOf(s.time)).sort((a, b) => (a ?? 1440) - (b ?? 1440));
      return { day, seconds: d && d.seconds >= 30 ? d.seconds : 0, spells: d && d.seconds >= 30 ? d.spells : [], sittings };
    });
    return { id, cells, seconds: cells.reduce((n, c) => n + c.seconds, 0), sittings: cells.reduce((n, c) => n + c.sittings.length, 0) };
  });
}

/** The hours the bars run between: 8 to 6, wider only when someone worked earlier or later, with a mark every two hours. */
export function hoursShown(cells: DayCell[]): { from: number; to: number; marks: number[] } {
  const at = cells.flatMap(c => [...c.spells.flat(), ...c.sittings.filter((s): s is number => s !== null)]);
  const from = Math.min(8, ...at.map(m => Math.floor(m / 60))), to = Math.min(24, Math.max(18, ...at.map(m => Math.ceil(m / 60))));
  const step = to - from > 14 ? 3 : 2, marks: number[] = [];
  for (let h = from; h <= to; h += step) marks.push(h);
  return { from: from * 60, to: to * 60, marks: marks.map(h => h * 60) };
}
/** «8 ص», «12 م», for the marks. */
export const hourLabel = (minutes: number) => { const h = minutes / 60; return `${h % 12 || 12} ${h % 24 < 12 ? 'ص' : 'م'}`; };

export type Now = { state: 'on' | 'idle' | 'off' | 'never'; words: string };
const ago = (ms: number) => { const m = Math.max(1, Math.floor(ms / 60000)); return m < 60 ? `منذ ${m} د` : `منذ ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} س`; };
/** Where a person is now. The app says it is open once a minute; three and a half minutes without a word is closed. */
export function nowOf(id: string, data: WorkTime): Now {
  const seen = data.seen[id], last = data.last[id], now = Date.parse(data.now);
  const local = (iso: string) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)), v = (t: string) => p.find(x => x.type === t)!.value; return { day: `${v('year')}-${v('month')}-${v('day')}`, minutes: +v('hour') * 60 + +v('minute') }; };
  const today = local(data.now).day;
  if (seen && now - Date.parse(seen.at) < 210_000) return !seen.away ? { state: 'on', words: 'على التطبيق الآن' } : { state: 'idle', words: 'دون استخدام' + (last && local(last).day === today ? ' ' + ago(now - Date.parse(last)) : '') };
  const at = last || seen?.at; if (!at) return { state: 'never', words: 'لا دخول بعد' };
  const l = local(at); return { state: 'off', words: 'آخر استخدام ' + (l.day === today ? clockOf(l.minutes) : `${l.day.slice(8, 10)}/${l.day.slice(5, 7)}`) };
}
