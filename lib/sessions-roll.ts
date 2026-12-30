// «رول الجلسات» on paper (owner, 28 December 2026: «by default, make it compact … ascension by courts then floors, then
// room … it should be called "office"», «make it gradient rather than colors»): one line of a table for each sitting, with
// everything the roll has always carried, and one beige that deepens down the day.
import { printFooter, printPage, rollHead } from './print.ts';
import { caseCode, caseState, formatDate, normalize, type CaseRecord } from './domain.ts';
import { clientName } from './clients.ts';
import { currentLevel, LEVEL_LABEL } from './case-stages.ts';
import { bySeat, joinSeats, seatOf, type Seat } from './court-place.ts';
import { EXPERTS, forJudgment, type Sitting } from './case-desk.ts';

export type SessionRow = { code: string; client: string; role?: string; opponent: string; subject?: string; seat: Seat; courtNote?: string; autoNumber?: string; caseNumber?: string; level?: string; status?: string; previous?: string; previousDecision?: string; required: string; said?: string; notes?: string; time?: string; lawyer?: string; staff?: string; judgment?: boolean };

/** Where a sitting of a case is held: its place in the calendar for that day, the circuit of its log, and the case's own court. */
export function sittingSeat(s: Pick<Sitting, 'c' | 'court' | 'venue' | 'last'> & { location?: string }): Seat {
  const court = String(s.c.court || '');
  if (s.venue !== EXPERTS) return joinSeats(...[s.location, s.court, court].filter(Boolean).map(x => seatOf(String(x))), seatOf(''));
  // Before an expert: the experts' office, the expert, the floor and the office; the court's own circuit is not the place.
  const said = s.location ? s.location.replace(/^إدارة الخبراء\s*·\s*/, '') : s.court === court ? '' : s.court, seat = seatOf(said), parts = said.split('·').map(p => p.trim()).filter(p => p && !/^(ال)?(غرفة|قاعة|مكتب|دور)\s/.test(p)), last = s.last;
  const house = parts.find(p => /خبراء/.test(p)) || '', circuit = !!seat.number || !!seat.courthouse;
  return { courthouse: house || EXPERTS, kind: String(last?.expert || '') || (circuit ? '' : parts.filter(p => p !== house).join(' · ')), number: '', floor: seat.floor || String(last?.expertFloor || ''), office: seat.office || String(last?.expertOffice || ''), experts: true };
}

// The case's kind: the court's own (from its roll) when kept, else read from the circuit, abbreviations spelled out
// (owner: the roll printed «ت» for «ت م جزئي»).
const KIND_WORDS: [RegExp, string][] = [[/^(ت|تجاري|تجارى)(\s|$)/, 'تجاري'], [/^(م|مدني|مدنى)(\s|$)/, 'مدني'], [/^(ع|عمالي|عمالى)(\s|$)/, 'عمالي'], [/^(اداري|إداري)/, 'إداري'], [/^(احوال|أحوال|اسره|أسرة)/, 'أحوال شخصية'], [/^(ج|جزائي|جنائي|جنح)/, 'جزائي'], [/^(مستعجل)/, 'مستعجل']];
export function caseTypeOf(c: CaseRecord, kind: string) { const own = String(c.caseType || '').trim(); if (own) return own; const k = kind.trim(); return KIND_WORDS.find(([re]) => re.test(k))?.[1] || k.split(' ')[0] || ''; }
/** One sitting as a line of the roll, with every detail the office's printed roll has always carried. */
export function sessionRow(s: Pick<Sitting, 'c' | 'court' | 'venue' | 'last' | 'time' | 'required' | 'said'> & { location?: string; staff?: string }): SessionRow {
  const c = s.c, seat = sittingSeat(s), kind = seat.experts ? seatOf(String(c.court || '')).kind : seat.kind;
  return { code: caseCode(c), client: clientName(c) || '', role: String(c.role || ''), opponent: String(c.opponent || ''), subject: String(c.subject || ''), seat,
    courtNote: seat.experts ? String(c.court || '') : s.venue && s.venue !== 'المحكمة' ? s.venue : '', autoNumber: String(c.autoNumber || ''), caseNumber: String(c.caseNumber || ''),
    level: [LEVEL_LABEL[currentLevel(c)], caseTypeOf(c, kind)].filter(Boolean).join(' · '), status: caseState(c).status, previous: s.last?.date ? formatDate(String(s.last.date)) : '', previousDecision: String(s.last?.decision || s.last?.text || ''),
    required: s.required, said: s.said, time: s.time, lawyer: String(c.lawyer || ''), staff: s.staff, judgment: forJudgment(s.required) };
}

/** The degree on the short line: the circuit's own when it sits on appeal, whatever degree the case is still recorded at. */
function degreeWords(kind: string, level = '') {
  const above = /^(استئناف|تمييز)/.exec(kind)?.[1], [at, type] = level.split(' · ');
  return [above || at, type !== (above || at) && type].filter(Boolean).join(' · ');
}

const escape = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
/**
 * How deep the beige is at each line of a day, from 0 to 1: once down a day of a page or so. A longer day goes down and up
 * again, so that a line and the next never look alike and nothing jumps.
 */
export function shades(count: number, page = 16): number[] {
  if (count < 2) return Array.from({ length: count }, () => 0);
  const turns = Math.max(1, Math.round(count / page));
  return Array.from({ length: count }, (_, i) => { const at = i / (count - 1) * turns, whole = Math.floor(at), part = at - whole; return whole % 2 ? 1 - part : part; });
}
const COLUMNS: [string, number][] = [['م', 24], ['الكود', 44], ['الموكل / الخصم', 198], ['المحكمة / الدائرة', 104], ['الدور', 32], ['المكتب', 42], ['الرقم الآلي / القضية', 80], ['الدرجة', 84], ['الجلسة السابقة', 78], ['الجلسة القادمة', 106], ['مسؤول الملف', 88], ['قرار الجلسة', 116], ['تاريخ التأجيل', 62]];
const STYLE = `<style>
.cr{table-layout:fixed;font-size:9.5px;line-height:1.35;margin-top:2px}.cr+.cr{margin-top:10px}.list.cr thead .day{padding:3px 7px;background:none;color:#6e1f33;font-size:12.5px;font-weight:700;border-inline-start:3px solid #c9a24a}.cr th,.cr td{padding:3px 5px;border:0;border-bottom:1px solid #e3d8ca;vertical-align:middle}
.list.cr thead th{white-space:normal;font-size:9px}.list.cr .names th:is(:nth-child(5),:nth-child(6)){padding-inline:1px;text-align:center}.list.cr tbody tr td{background-color:var(--row)}.cr tbody td+td{border-inline-start:1px solid #eadfd1}
.cr b{font-size:10.5px}.cr small{color:#6b5a50;font-size:8.5px}
.list.cr tbody tr .n{background-color:var(--no);text-align:center;font-weight:700;font-size:13px;color:#6e1f33;padding:3px 0}.cr .c{text-align:center;font-weight:700;font-size:12px;overflow-wrap:normal}.cr .c.long{font-size:9.5px}.cr .m{text-align:center;font-weight:700;font-size:12.5px;padding-inline:2px}
.list.cr tbody tr .w{background-image:linear-gradient(#b9ab9f,#b9ab9f);background-size:86% 1px;background-position:50% 78%;background-repeat:no-repeat;vertical-align:top}
@media screen{.cr{min-width:960px}}
</style>`;
const lawyerName = (s: string) => 'أ/ ' + s.replace(/^\s*[اأإ]\s*[/.]\s*/, '');
const lines = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join('<br>');
const small = (s?: string) => s ? `<small>${escape(s)}</small>` : '';
// The office took out what it does not read on the paper (30 December 2026: «محتاجين نشيل اللي مالهوش لازمه»): the case's
// calculated status, the app's own words for what is wanted (the court's own stay), and the attendant when it is the
// lawyer again. The place for the decision is left empty, a judgment's too, to be written by hand («just let it empty»).
// The longer shape still carries them.
function line(r: SessionRow, n: number, t: number): string {
  const seat = r.seat, circuit = [seat.kind, seat.number].filter(Boolean).join('\u00a0/\u00a0'), code = caseCode(r) || '—', same = !!r.staff && !!r.lawyer && normalize(r.staff) === normalize(r.lawyer);
  return `<tr style="--row:${mix('#fffdfa', '#f0dcc2', t)};--no:${mix('#f8ecdb', '#d9b48c', t)}"><td class="n">${n}</td><td class="c${code.length > 6 ? ' long' : ''}">${escape(code)}</td>`
    + `<td>${lines(`<b>${escape(r.client || '—')}</b>${r.role ? ` <small>(${escape(r.role)})</small>` : ''}`, 'ضد ' + escape(r.opponent || '—'), small(r.subject))}</td>`
    + `<td>${lines(`<b>${escape(seat.courthouse || '—')}</b>`, seat.experts ? circuit && 'الخبير: ' + escape(circuit) : escape(circuit), small(r.courtNote))}</td><td class="m">${escape(seat.floor || '—')}</td><td class="m">${escape(seat.office || '—')}</td>`
    + `<td>${lines(escape(r.autoNumber || '—'), small(r.caseNumber))}</td><td>${escape(degreeWords(seat.experts ? '' : seat.kind, r.level) || '—')}</td><td>${lines(escape(r.previous || '—'), small(r.previousDecision))}</td>`
    + `<td>${lines(r.said && `<b>${escape(r.said)}</b>`, small(r.time && 'الساعة ' + r.time), small(r.notes))}</td><td>${lines(r.lawyer ? escape(lawyerName(r.lawyer)) : r.staff ? '' : '—', small(!same && r.staff ? 'يحضر: ' + r.staff : ''))}</td>`
    + '<td class="w"></td><td class="w"></td></tr>';
}
// The day (or the person) stands over the columns, so a page that a long day runs on to says it as well.
const WIDTH = COLUMNS.reduce((n, [, w]) => n + w, 0);
const columns = (over: string, count: number) => `<colgroup>${COLUMNS.map(([, w]) => `<col style="width:${(w / WIDTH * 100).toFixed(2)}%">`).join('')}</colgroup><thead>${over ? `<tr><th class="day" colspan="${COLUMNS.length}">${escape(over)} (${count})</th></tr>` : ''}<tr class="names">${COLUMNS.map(([c]) => `<th>${c}</th>`).join('')}</tr></thead>`;
/** The compact roll: a table for each day, numbered through. */
export function sessionsRollHtml(title: string, scope: string, days: [string, SessionRow[]][], printedAt: string): string {
  const total = days.reduce((n, [, l]) => n + l.length, 0);
  let n = 0;
  const body = days.map(([day, list]) => { const deep = shades(list.length); return `<table class="list cr">${columns(day, list.length)}<tbody>${list.map((r, i) => line(r, ++n, deep[i])).join('')}</tbody></table>`; }).join('');
  return printPage(title, `${STYLE}${total ? body : '<p>لا توجد سجلات.</p>'}${printFooter(printedAt)}`, true, rollHead(title, [scope, `${total} جلسة`].filter(Boolean).join(' · ')));
}

/** «طباعة رول كل شخص»: the day's sittings of each person on pages of their own, numbered from one. */
export function personRollsHtml(date: string, people: { name: string; job: string; rows: SessionRow[] }[], printedAt: string): string {
  const day = formatDate(date), table = ({ name, job, rows }: (typeof people)[number]) => { const deep = shades(rows.length);
    return `<table class="list cr own">${columns(`${lawyerName(name)} · ${job}`, rows.length)}<tbody>${rows.map((r, i) => line(r, i + 1, deep[i])).join('')}</tbody></table>`; };
  return printPage('رول الجلسات ' + day, `${STYLE}<style>.cr.own+.cr.own{break-before:page}</style>${people.length ? people.map(table).join('') : '<p>لا توجد سجلات.</p>'}${printFooter(printedAt)}`, true, rollHead('رول الجلسات', day));
}

/** The day's hearings roll («طباعة رول الجلسات» of the calendar), in the same shape and the same order. */
export function hearingRollHtml(date: string, rows: SessionRow[], printedAt: string): string {
  const day = formatDate(date), list = [...rows].sort((a, b) => bySeat(a.seat, b.seat) || (a.time || '').localeCompare(b.time || ''));
  return sessionsRollHtml('رول الجلسات ' + day, day, [['', list]], printedAt);
}
