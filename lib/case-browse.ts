import { type CaseRecord, type Rules, caseCode, caseState, todayISO, arNumericCompare, DEFAULT_RULES } from './domain.ts';
import { nextSitting, shiftDays } from './case-desk.ts';
import type { ClientEntity } from './clients';

export type CaseFilters = { search: string; year: string; month: string; code: string; client: string; opponent: string; numberStatus: string; category: string; clientEntityId: string; analysisField:string;analysisValue:string;
  /** «none»: cases with no lawyer named; «set»: cases with one. */ lawyerSet?: string; /** The file's recorded status (منتهي، تنفيذ، متداول…), «-» for none. */ fileStatus?: string;
  /** Its next session (owner, 24 November 2026): «upcoming» today or later, «week» within seven days, «month» within thirty, «none» none ahead. */ sessions?: string;
  /** The finer filters (`EXTRA_FIELDS`): a value each, «-» for none. */ appeal?: string; experts?: string; judgmentType?: string; result?: string; deadline?: string; court?: string; lawyerName?: string; role?: string; execution?: string; caseNumberSet?: string;
  /** The judgment's dates from and to (ISO), and words of its subject or ruling. */ from?: string; to?: string; subject?: string;
  /** Its administrative works: a status, and the dates they fall between (owner, 8 December 2026). */ adminStatus?: string; adminFrom?: string; adminTo?: string };
export const EMPTY_CASE_FILTERS: CaseFilters = { search: '', year: '', month: '', code: '', client: '', opponent: '', numberStatus: '', category: '', clientEntityId: '', analysisField:'',analysisValue:'', lawyerSet: '', fileStatus: '', sessions: '',
  appeal: '', experts: '', judgmentType: '', result: '', deadline: '', court: '', lawyerName: '', role: '', execution: '', caseNumberSet: '', from: '', to: '', subject: '', adminStatus: '', adminFrom: '', adminTo: '' };
/** The finer filters' keys, blank: what the counts of those choices start from. */
export const NO_EXTRA_FILTERS: Partial<CaseFilters> = { appeal: '', experts: '', judgmentType: '', result: '', deadline: '', court: '', lawyerName: '', role: '', execution: '', caseNumberSet: '', from: '', to: '', subject: '' };
/** A case's recorded file status as shown and filtered: the text as stored, trimmed. */
export const fileStatusOf = (record: CaseRecord) => String(record.legacyStatus ?? '').trim();
/**
 * The file's status, chosen by hand on each case (owner, 7 December 2026: «the file status let me change it manually for
 * each case and add to the filter تمييز متداول - تمييز تنفيذ - مسحوب»). The office's own words from its old register,
 * spelt as it spells them, so the cases already carrying them stay found.
 */
/**
 * What kind of case it is (owner's boss, 7 December 2026: «وهل القضية مدني ولا تجاري ولا جزئي»): chosen on the case, else
 * read from its circuit («المحكمة الكلية - تجاري / 3» is تجاري).
 */
export const CASE_KINDS = ['مدني', 'تجاري', 'جزئي', 'عمالي', 'جزائي', 'أحوال شخصية', 'إداري', 'إيجارات'];
const KIND_WORDS: [RegExp, string][] = [[/مدن[يى]/, 'مدني'], [/تجار[يى]/, 'تجاري'], [/عمال[يى]/, 'عمالي'], [/جزائ[يى]|جنح|جنايات/, 'جزائي'], [/أحوال|احوال/, 'أحوال شخصية'], [/[إا]دار[يى]/, 'إداري'], [/إيجار|ايجار/, 'إيجارات'], [/جزئ[يى]/, 'جزئي']];
export function caseKindOf(record: Pick<CaseRecord, 'court'> & { caseKind?: unknown }): string {
  const chosen = String(record.caseKind ?? '').trim();
  if (chosen) return chosen;
  const court = String(record.court ?? '');
  return KIND_WORDS.find(([re]) => re.test(court))?.[1] || '';
}
export const CASE_FILE_STATUSES = ['متداول', 'تحت الرفع', 'متابعه', 'تنفيذ', 'تمييز متداول', 'تمييز تنفيذ', 'وقف موكل', 'مضمومه', 'مشطوب', 'مسحوب', 'منتهي', 'أخرى'];
const analysisFields=['type','outcome','status','appeal','appealRecorded'];
export const MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// Search normalization is independent of the legal-rule normalization in domain.ts.
// The same short words (a search term, a client's name) are normalized over and over across thousands of cases.
const normalized = new Map<string, string>();
export function normalizeSearch(value: unknown) {
  if (typeof value === 'string' && value.length < 120) {
    const hit = normalized.get(value);
    if (hit !== undefined) return hit;
    if (normalized.size > 20000) normalized.clear();
    const out = normalizeSearchText(value); normalized.set(value, out); return out;
  }
  return normalizeSearchText(value);
}
function normalizeSearchText(value: unknown) {
  return String(value ?? '').normalize('NFKC')
    .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0))
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065Fـ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export const validMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const validYear = (value: string) => /^\d{4}$/.test(value);
const validMonthNumber = (value: string) => /^(0[1-9]|1[0-2])$/.test(value);
export function caseMonth(date: string) {
  const month = String(date || '').slice(0, 7);
  return validMonth(month) ? month : '';
}
export function monthLabel(month: string) {
  return validMonth(month) ? `${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}` : '';
}
export function caseMonthHash(month: string) {
  return caseFiltersHash(caseMonthFilters(month));
}
export function monthFromHash(hash: string) {
  const { year, month } = caseLinkFilters(hash);
  return year && month ? `${year}-${month}` : '';
}
export function caseMonthFilters(month: string): Pick<CaseFilters, 'year' | 'month'> {
  return validMonth(month) ? { year: month.slice(0, 4), month: month.slice(5) } : { year: '', month: '' };
}
/** Filters a link to the register may carry besides the year, month and section. */
const LINK_KEYS = ['search', 'code', 'opponent', 'sessions', 'appeal', 'experts', 'judgmentType', 'result', 'deadline', 'court', 'lawyerName', 'role', 'execution', 'caseNumberSet', 'from', 'to', 'subject'] as const;
export function caseFiltersHash(filters: Partial<CaseFilters>) {
  const query = new URLSearchParams();
  if (filters.year && validYear(filters.year)) query.set('year', filters.year);
  if (filters.month && validMonthNumber(filters.month)) query.set('month', filters.month);
  if (['execution','insurance','telecom'].includes(filters.category || '')) query.set('category', filters.category!);
  if (filters.clientEntityId) query.set('clientId', filters.clientEntityId);
  if (filters.numberStatus === 'missing') query.set('autoNumber', 'missing');
  if(analysisFields.includes(filters.analysisField||'')&&filters.analysisValue){query.set('analysisField',filters.analysisField!);query.set('analysisValue',filters.analysisValue);}
  // The words typed, a code, an opponent and the finer filters too (owner, 30 November 2026: a page opened by «المساعد» with its filters).
  for (const k of LINK_KEYS) { const v = String(filters[k] ?? '').trim(); if (v) query.set(k, v.slice(0, 120)); }
  return query.size ? `#cases?${query}` : '#cases';
}
export function caseLinkFilters(hash: string): Pick<CaseFilters, 'year' | 'month' | 'numberStatus' | 'category' | 'clientEntityId'> & Partial<CaseFilters> {
  const [view, query = ''] = hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const year = params.get('year') || '';
  const month = params.get('month') || '';
  // Preserve links created before year and month had separate controls.
  const legacy = caseMonthFilters(month);
  const category = ['execution','insurance','telecom'].includes(view) ? view : params.get('category') || '';
  return {
    ...(view==='cases'&&analysisFields.includes(params.get('analysisField')||'')?{analysisField:params.get('analysisField')!,analysisValue:params.get('analysisValue')||''}:{}),
    category: (view === 'cases' || ['execution','insurance','telecom'].includes(view)) && ['execution','insurance','telecom'].includes(category) ? category : '',
    clientEntityId: view === 'cases' ? params.get('clientId') || '' : '',
    year: view === 'cases' ? (validYear(year) ? year : legacy.year) : '',
    month: view === 'cases' ? (validMonthNumber(month) ? month : legacy.month) : '',
    numberStatus: view === 'cases' && params.get('autoNumber') === 'missing' ? 'missing' : '',
    ...(view === 'cases' ? Object.fromEntries(LINK_KEYS.map(k => [k, (params.get(k) || '').slice(0, 120)]).filter(([, v]) => v)) : {}),
  };
}
export function needsAutoNumber(record: CaseRecord) {
  return !String(record.autoNumber ?? '').trim();
}

/**
 * Whether a search is the civil ID of the case's client or opponent (owner, 23 December 2026: «if I search via ID
 * number, results should show up as well»). From six figures on, since a short code sits inside many civil IDs;
 * spaces and dashes between the figures are ignored.
 */
export function matchesCivilId(record: Partial<CaseRecord>, search: string) {
  const term = normalizeSearch(search);
  if (!/^\d[\d\s-]*$/.test(term)) return false;
  const digits = term.replace(/\D/g, '');
  return digits.length >= 6 && [record.opponentCivilId, record.clientCivilId].some(id => !!id && normalizeSearch(id).replace(/\D/g, '').includes(digits));
}

// Normalizing is the costly part: it runs again only when a record's searchable text changes.
const haystacks = new WeakMap<CaseRecord, { raw: string; text: string }>();
// A case's text is fixed for that case object (a changed case is a new object), so it is looked up before being built.
function searchText(record: CaseRecord) {
  const known = haystacks.get(record);
  if (known) return known.text;
  const raw = [record.code, caseCode(record), record.autoNumber, record.client, record.clientGroup, record.opponent,
    record.caseNumber, record.lawyer, record.lawyer2, record.code2, `${record.code2Letter || ''}${record.code2 || ''}`, ...(Array.isArray(record.otherAutoNumbers) ? record.otherAutoNumbers as string[] : []), record.ruling, record.clientEntityName, record.clientContactName, record.casePerson,
    ...(Array.isArray(record.stages) ? (record.stages as { caseNumber?: string; autoNumber?: string }[]).flatMap(st => [st.caseNumber, st.autoNumber]) : [])].join(' ');
  const hit = haystacks.get(record);
  if (hit && hit.raw === raw) return hit.text;
  const text = normalizeSearch(raw);
  haystacks.set(record, { raw, text });
  return text;
}
/**
 * Whether a case has an administrative work (an entry of «أعمال إدارية», not a session) with the status chosen, dated
 * between the two dates chosen; every case when none of the three is chosen.
 */
export function adminWorkMatch(record: CaseRecord, f: Partial<CaseFilters>) {
  if (!f.adminStatus && !f.adminFrom && !f.adminTo) return true;
  return (record.procedures || []).some(p => {
    const kind = String(p.kind || ''); if (kind === 'جلسة' || kind === 'جلسة خبراء') return false;
    const d = String(p.date || '');
    return (!f.adminStatus || (f.adminStatus === '-' ? !p.status : p.status === f.adminStatus))
      && (!f.adminFrom || (!!d && d >= f.adminFrom)) && (!f.adminTo || (!!d && d <= f.adminTo));
  });
}
export function matchesCaseFilters(record: CaseRecord, filters: CaseFilters, booked?: Map<string, string>, rules: Rules = DEFAULT_RULES) {
  const includes = (value: unknown, term: string) => !term || normalizeSearch(value).includes(normalizeSearch(term));
  const month = caseMonth(record.date);
  return (!filters.year || month.slice(0, 4) === filters.year)
    && (!filters.month || month.slice(5) === filters.month)
    && (filters.numberStatus !== 'missing' || needsAutoNumber(record))
    && (!filters.clientEntityId || record.clientEntityId === filters.clientEntityId)
    && includes(record.code, filters.code)
    && includes(`${record.clientEntityName || ''} ${record.client || ''} ${record.clientGroup || ''}`, filters.client)
    && includes(record.opponent, filters.opponent)
    && (!filters.lawyerSet || (filters.lawyerSet === 'none') === !String(record.lawyer ?? '').trim())
    && (!filters.fileStatus || (filters.fileStatus === '-' ? !fileStatusOf(record) : fileStatusOf(record) === filters.fileStatus))
    && (!filters.sessions || sessionsMatch(record, filters.sessions, todayISO(), booked))
    && adminWorkMatch(record, filters)
    && matchesExtraFilters(record, filters, rules)
    && (!filters.search || searchText(record).includes(normalizeSearch(filters.search)) || matchesCivilId(record, filters.search));
}
/**
 * A case's next session from today: what its latest sitting was adjourned to, or a hearing of the court's roll in the
 * office calendar (`booked`: each case's earliest one ahead), whichever comes first (owner, 24 November 2026: the
 * sessions were no longer posted on the cases once the rolls came in, and «الجلسات القادمة» came out too low).
 */
export function nextSessionDate(record: CaseRecord, today = todayISO(), booked?: Map<string, string>) {
  const own = nextSitting(record), roll = booked?.get(record.id) || '';
  return [own, roll].filter(d => d && d >= today).sort()[0] || '';
}
/** Each case's earliest hearing ahead in the office calendar (not cancelled). */
export function bookedHearings(work: { kind?: string; caseId?: string; dueDate?: string; status?: string }[], today = todayISO()) {
  const out = new Map<string, string>();
  for (const w of work) if (w.kind === 'hearing' && w.caseId && w.status !== 'cancelled' && w.dueDate && w.dueDate >= today && (!out.has(w.caseId) || w.dueDate < out.get(w.caseId)!)) out.set(w.caseId, w.dueDate);
  return out;
}
/** Whether a case's next session is as asked, from today. */
export function sessionsMatch(record: CaseRecord, sessions: string, today = todayISO(), booked?: Map<string, string>) {
  const next = nextSessionDate(record, today, booked), ahead = !!next;
  if (sessions === 'none') return !ahead;
  if (!ahead) return false;
  return sessions === 'week' ? next <= shiftDays(today, 7) : sessions === 'month' ? next <= shiftDays(today, 30) : true;
}

/** Each judgment counts in the month it was given, so a case judged in April and again on appeal in July counts in both.
 *  `active` is how many cases have their latest judgment in that month: the ones the month opens in the register. */
export function monthlyCaseCounts(records: CaseRecord[], year: string) {
  const counts = new Map<string, number>(), active = new Map<string, number>();
  for (const record of records) {
    if (record.archived) continue;
    const latest = caseMonth(record.date);
    if (latest) active.set(latest, (active.get(latest) || 0) + 1);
    const months = new Set<string>(latest ? [latest] : []);
    for (const step of record.procedures || []) if (String(step.kind || '').startsWith('حكم')) { const m = caseMonth(String(step.date || '')); if (m) months.add(m); }
    for (const m of months) counts.set(m, (counts.get(m) || 0) + 1);
  }
  return MONTH_NAMES.map((month, index) => {
    const key = `${year}-${String(index + 1).padStart(2, '0')}`;
    return { key, month, count: counts.get(key) || 0, active: active.get(key) || 0 };
  });
}

// Names only suggest possible overlaps. They never merge entities or clear a legal conflict.
export function partyMatches(records:CaseRecord[],clients:ClientEntity[],query:string) {
 const term=normalizeSearch(query); if(term.length<2)return [];
 const entities=new Map(clients.map(c=>[c.id,c]));
 return records.flatMap(record=>{
  const entity=entities.get(record.clientEntityId||'');
  const candidates:[string,string][]=[['خصم',record.opponent],['موكل',entity?.name||record.clientGroup||record.client],['صيغة أصلية للموكل',record.client],['صيغة أصلية للموكل',record.clientGroup],['شخص معني بالقضية',String(record.casePerson||'')],...(entity?.aliases||[]).map(x=>['صيغة أخرى للموكل',x] as [string,string]),...(entity?.contacts||[]).map(x=>['شخص مرتبط بالموكل',x.name] as [string,string])];
  const seen=new Set<string>(); const matches=candidates.filter(([,name])=>{const key=normalizeSearch(name);if(!key||!key.includes(term)||seen.has(key))return false;seen.add(key);return true}).map(([role,name])=>({role,name}));
  return matches.length?[{record,matches}]:[];
 });
}

export type CaseSortKey = 'date' | 'number' | 'code' | 'client' | 'remaining' | 'lawyer';
export type CaseSort = { key: CaseSortKey; dir: 1 | -1 };
export const DEFAULT_CASE_SORT: CaseSort = { key: 'date', dir: -1 };
/**
 * Sorts a case list by one column. Empty values always go last; numbers before words; words in the order of their
 * letters (as the server orders them, so a list read a page at a time from the server is in the same order as here);
 * ties keep the newest judgment first, then the case's id, so the order never depends on how the cases arrived.
 */
export type SortKey = null | { kind: 0; n: number } | { kind: 1; t: string };
const byUnits = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function caseSortKey(c: CaseRecord, key: CaseSortKey, remaining: (c: CaseRecord) => number | null = () => null): SortKey {
  const num = (raw: unknown, add = 0): SortKey => { const n = String(raw ?? '').trim(); return !n ? null : /^\d+$/.test(n) ? { kind: 0, n: Number(n) + add } : { kind: 1, t: normalizeSearch(n) }; };
  const text = (raw: unknown): SortKey => { const t = normalizeSearch(raw); return t ? { kind: 1, t } : null; };
  switch (key) {
    case 'number': return num(c.autoNumber);
    case 'code': return num(c.code, c.insurance ? 1e9 : 0); // insurance («ت-») after the base cases
    case 'client': return text(c.client || c.clientGroup);
    case 'remaining': { const r = remaining(c); return r === null || r === undefined ? null : { kind: 0, n: r }; }
    case 'lawyer': return text(c.lawyer);
    default: return c.date ? { kind: 1, t: String(c.date) } : null;
  }
}
export function compareSortKeys(a: SortKey, b: SortKey, dir: 1 | -1) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (a.kind !== b.kind) return (a.kind - b.kind) * dir;
  return (a.kind === 0 ? a.n - (b as { n: number }).n : byUnits(a.t, (b as { t: string }).t)) * dir;
}
export function sortCases(records: CaseRecord[], sort: CaseSort, remaining: (c: CaseRecord) => number | null = () => null) {
  return records.map(c => ({ c, k: caseSortKey(c, sort.key, remaining) }))
    .sort((a, b) => compareSortKeys(a.k, b.k, sort.dir) || byUnits(b.c.date || '', a.c.date || '') || byUnits(a.c.id, b.c.id)).map(x => x.c);
}

/**
 * The next office code: one after the highest numeric code. Every new case takes it, insurance cases included, so the
 * office has one sequence; the «قضية تأمين» mark still sets insurance cases apart. (The old insurance registers kept
 * their own lower numbers, which stay as they are.)
 */
export function nextCaseCode(records: Pick<CaseRecord, 'code'>[]) {
  let max = 0;
  for (const r of records) { const code = String(r.code || '').trim(); if (/^\d{1,9}$/.test(code)) max = Math.max(max, Number(code)); }
  return String(max + 1);
}

export type CaseDuplicate = { record: CaseRecord; reasons: string[] };
/**
 * Cases that look like the one about to be saved: the same automatic number, the same code (within the same register,
 * main or insurance), or the same client, opponent and subject. Records of the same case at another court level share
 * its number and code; `same` lists those so they are not reported.
 */
export function caseDuplicates(c: CaseRecord, records: CaseRecord[], same: (r: CaseRecord) => boolean = () => false): CaseDuplicate[] {
  const auto = String(c.autoNumber || '').trim(), code = String(c.code || '').trim();
  const key = (r: CaseRecord) => [r.client || r.clientGroup, r.opponent, r.subject].map(x => normalizeSearch(String(x || ''))).join('|');
  const mine = key(c), complete = [c.client || c.clientGroup, c.opponent, c.subject].every(x => normalizeSearch(String(x || '')));
  const out: CaseDuplicate[] = [];
  for (const r of records) {
    if (r.id === c.id || same(r)) continue;
    const reasons: string[] = [];
    if (auto && String(r.autoNumber || '').trim() === auto) reasons.push('الرقم الآلي نفسه');
    if (code && String(r.code || '').trim() === code && Boolean(r.insurance) === Boolean(c.insurance)) reasons.push('الكود نفسه');
    if (complete && key(r) === mine) reasons.push('الموكل والخصم والموضوع أنفسهم');
    if (reasons.length) out.push({ record: r, reasons });
  }
  return out;
}

/**
 * A number typed in the search puts the case with that code first, then codes that begin with it; a number also appears
 * inside many automatic and case numbers, so the code itself would otherwise be lost in the list. Order is kept otherwise.
 */
export function codeFirst<T extends Pick<CaseRecord, 'code'>>(records: T[], search: string): T[] {
  const q = normalizeSearch(search).replace(/\s+/g, '');
  // «ت-12» (or «ت12») looks for insurance case 12; a bare number for any case with that code.
  const ins = /^ت-?(\d+)$/.exec(q), num = ins ? ins[1] : q;
  if (!/^[a-z]?\d+$/i.test(num)) return records;
  const rank = (r: T) => { if (ins && !(r as { insurance?: unknown }).insurance) return 2; const code = normalizeSearch(r.code); return code === num ? 0 : code.startsWith(num) ? 1 : 2; };
  return records.map((r, i) => ({ r, i, k: rank(r) })).sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.r);
}

// The finer filters (owner, 25 November 2026: «add extreme filters here including cases with and without "طعن"»): a
// value per case for each, «-» when it has none. Shared by the cases register and «كشوف القضايا».
type ExtraKey = 'appeal' | 'experts' | 'judgmentType' | 'result' | 'deadline' | 'court' | 'lawyerName' | 'role' | 'execution' | 'caseNumberSet';
type ExtraField = { key: ExtraKey; label: string; none: string; valueOf: (c: CaseRecord, s: ReturnType<typeof caseState>) => string; names?: Record<string, string>;
  /** A second value the case is also found by (the second lawyer). */ alsoOf?: (c: CaseRecord) => string };
const text = (v: unknown) => String(v ?? '').trim();
/**
 * Whether a case has ever been with the experts: an expert session, the experts as the venue, or a decision naming the
 * experts or the expert. The same rule as the server's `expert_case` (the forced «قضايا الخبراء فقط» of an account). A
 * case read without its older sessions carries the answer as `withExperts` (1,075 of the office's cases).
 */
export const expertCase = (c: CaseRecord) => c.withExperts === true || (c.procedures || []).some(p => /خبر/.test(text(p.kind)) || /خبراء/.test(text(p.venue)) || /خبراء|الخبير/.test(text(p.decision)) || /خبراء|الخبير/.test(text(p.text)));
export const EXTRA_FIELDS: ExtraField[] = [
  { key: 'appeal', label: 'الطعن', none: '—', valueOf: (_c, s) => s.appeal === 'تم' ? 'yes' : s.appeal === 'لا يوجد' ? 'no' : 'unsure', names: { yes: 'مطعون فيه', no: 'لا طعن', unsure: 'الطعن غير مؤكد' } },
  // Owner, 30 November 2026: «where is "experts"?».
  { key: 'experts', label: 'الخبراء', none: '—', valueOf: c => expertCase(c) ? 'yes' : 'no', names: { yes: 'لدى الخبراء', no: 'لم تكن لدى الخبراء' } },
  { key: 'judgmentType', label: 'نوع الحكم', none: 'بلا نوع', valueOf: c => text(c.type) === 'حكم ابتدائي' ? 'حكم أول درجة' : text(c.type) },
  { key: 'result', label: 'نتيجة الحكم', none: 'غير محدد', valueOf: (_c, s) => s.outcome },
  { key: 'deadline', label: 'مهلة الطعن', none: '—', valueOf: (_c, s) => s.alert },
  { key: 'court', label: 'المحكمة', none: 'بلا محكمة', valueOf: c => text(c.court) },
  { key: 'lawyerName', label: 'اسم المحامي', none: 'بلا محامٍ', valueOf: c => text(c.lawyer), alsoOf: c => text(c.lawyer2) },
  { key: 'role', label: 'صفة الموكل', none: 'بلا صفة', valueOf: c => text(c.role) },
  { key: 'execution', label: 'التنفيذ', none: 'بلا بيان', valueOf: c => text(c.executionNote) },
  { key: 'caseNumberSet', label: 'رقم القضية', none: '—', valueOf: c => text(c.caseNumber) ? 'set' : 'none', names: { set: 'مسجل', none: 'غير مسجل' } },
];
/** Whether a case passes the finer filters (`skip`: one of them left out, for counting its own choices). */
export function matchesExtraFilters(c: CaseRecord, f: Partial<CaseFilters>, rules: Rules = DEFAULT_RULES, today = todayISO(), skip?: string) {
  let s: ReturnType<typeof caseState> | undefined;
  for (const field of EXTRA_FIELDS) {
    const want = f[field.key]; if (!want || field.key === skip) continue;
    s ??= caseState(c, rules, today);
    if ((field.valueOf(c, s) || '-') !== want && !(field.alsoOf && field.alsoOf(c) === want)) return false;
  }
  const date = text(c.date);
  if (f.from && !(date && date >= f.from)) return false;
  if (f.to && !(date && date <= f.to)) return false;
  if (f.subject && !normalizeSearch(`${c.subject || ''} ${c.ruling || ''}`).includes(normalizeSearch(f.subject))) return false;
  return true;
}
/** Each finer filter's values among the cases the other choices leave, with how many cases hold each, busiest first. */
export function extraFilterCounts(records: CaseRecord[], f: Partial<CaseFilters>, rules: Rules = DEFAULT_RULES, today = todayISO()) {
  const out = {} as Record<ExtraKey, [string, number][]>;
  for (const field of EXTRA_FIELDS) {
    const m = new Map<string, number>();
    for (const c of records) if (matchesExtraFilters(c, f, rules, today, field.key)) { const v = field.valueOf(c, caseState(c, rules, today)) || '-'; m.set(v, (m.get(v) || 0) + 1);
      const w = field.alsoOf?.(c); if (w && w !== v) m.set(w, (m.get(w) || 0) + 1); }
    const picked = f[field.key]; if (picked && !m.has(picked)) m.set(picked, 0);
    out[field.key] = [...m.entries()].sort((a, b) => field.names ? Object.keys(field.names).indexOf(a[0]) - Object.keys(field.names).indexOf(b[0]) : b[1] - a[1] || arNumericCompare(a[0], b[0]));
  }
  return out;
}
/** The finer filters chosen, in words, for a printed statement's heading. */
export function describeExtraFilters(f: Partial<CaseFilters>) {
  const parts = EXTRA_FIELDS.filter(field => f[field.key]).map(field => { const v = f[field.key]!; return `${field.label}: ${v === '-' ? field.none : field.names?.[v] || v}`; });
  if (f.from || f.to) parts.push(`تاريخ الحكم: ${f.from ? 'من ' + f.from.split('-').reverse().join('/') : ''}${f.from && f.to ? ' ' : ''}${f.to ? 'إلى ' + f.to.split('-').reverse().join('/') : ''}`);
  if (f.subject) parts.push(`الموضوع: ${f.subject}`);
  return parts.join(' · ');
}
