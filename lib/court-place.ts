// Where a sitting is held, read the same way however it was written: «الأحمدى · ت جزئى / 7 · الدور 1 · غرفة 8» from the
// court's roll and «محكمة الأحمدي - تجاري مدني جزئي / 7» from the case are one court. The sessions roll is ordered by it:
// the courts, then the floors, then the offices (owner, 28 December 2026).
import { courtPart, fullCourtName } from './court-names.ts';
import { arCompare, normalize } from './domain.ts';

export type Seat = { courthouse: string; kind: string; number: string; floor: string; office: string; experts?: boolean };
const west = (s: string) => s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const PALACE = /^قصر\s+العدل\s*[·\-–،]?\s*/;

/** One written place in its parts; a part that is not written stays empty. */
export function seatOf(text: string): Seat {
  let rest = String(text || '').trim();
  const take = (re: RegExp) => { const m = re.exec(rest); if (!m) return ''; rest = rest.replace(m[0], ' ').trim(); return west(m[1]); };
  const floor = take(/(?:^|[\s·])الدور\s+([^\s·]+)/), office = take(/(?:^|[\s·])(?:ال)?(?:غرفة|قاعة)\s+([^\s·]+)/) || take(/(?:^|[\s·])(?:ال)?مكتب\s+([0-9٠-٩]+)/);
  rest = rest.replace(/\s*·\s*(?=·|$)/g, '').trim();
  let courthouse = '';
  if (PALACE.test(rest)) { courthouse = 'قصر العدل'; rest = rest.replace(PALACE, ''); }
  const full = fullCourtName(rest.replace(/·/g, ' '));
  let kind = '', number = '';
  // A name with a word that is not certain keeps its own words; only the courthouse at its head is told apart.
  const read = (s: string) => { const m = /^(.*?)\s*\/\s*([^/]*)$/.exec(s); kind = (m ? m[1] : s).trim(); number = (m ? m[2] : '').trim(); if (number && !/[0-9٠-٩]/.test(number)) { kind = [kind, number].filter(Boolean).join(' '); number = ''; } };
  read(full.unsure ? rest : full.value);
  const cut = courtPart(kind);
  if (cut.place) { courthouse ||= cut.place; kind = cut.type; }
  else if (full.unsure) { const [head, ...more] = kind.split(/\s*·\s*|\s+/), place = courtPart(fullCourtName(head).value).place; if (place) { courthouse ||= place; kind = more.join(' '); } }
  if (!number && /^[0-9٠-٩]+$/.test(kind)) { number = kind; kind = ''; }
  return { courthouse: courthouse.replace(/^محكمة\s+/, ''), kind, number: west(number), floor, office };
}

/** The place of a sitting from everything that names it, the surest first; a floor or an office is taken only from a place that names no other circuit. */
export function joinSeats(...seats: Seat[]): Seat {
  const circuit = seats.find(s => s.number) || seats.find(s => s.kind) || seats[0], same = seats.filter(s => !s.number || !circuit.number || s.number === circuit.number);
  const first = (part: 'floor' | 'office' | 'kind') => same.find(s => s[part])?.[part] || '';
  return { courthouse: circuit.courthouse || seats.find(s => s.courthouse)?.courthouse || '', kind: circuit.kind || first('kind'), number: circuit.number, floor: first('floor'), office: first('office') };
}

// The floors that are said and not counted; a floor or an office that is not written goes last.
const FLOORS: [RegExp, number][] = [[/سرداب/, -1], [/ارضي/, 0], [/ميزانين/, .5]];
const rank = (s: string) => { const m = /[0-9]+/.exec(west(s)); return m ? Number(m[0]) : FLOORS.find(([re]) => re.test(normalize(s)))?.[1] ?? Infinity; };
const step = (a: number, b: number) => a === b ? 0 : a - b;
const courtKey = (s: string) => normalize(s).replace(/^ال/, '');
/** The courts in order of their names, the experts' offices after them; in each the floors go up, and on each floor the offices. */
export const bySeat = (a: Seat, b: Seat) => Number(!!a.experts) - Number(!!b.experts) || Number(!a.courthouse) - Number(!b.courthouse) || arCompare(courtKey(a.courthouse), courtKey(b.courthouse))
  || step(rank(a.floor), rank(b.floor)) || step(rank(a.office), rank(b.office)) || step(rank(a.number), rank(b.number)) || arCompare(a.kind, b.kind);
