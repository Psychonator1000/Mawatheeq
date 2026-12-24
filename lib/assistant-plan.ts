/**
 * One lookup for any question about the office's records (owner, 23 December 2026: «make it ready for literally any kind of
 * question I could ever ask about the app»). The assistant only fills in what to look for; this checks it, the server
 * searches and counts through the person's own access, and the app shows the result with what was searched for in words.
 */
import type { AnswerList } from './assistant-ask.ts';
import { LAW_TERMS } from './law-library.ts';

export type About = 'cases' | 'sessions' | 'tasks' | 'clients' | 'collections' | 'archive' | 'staff';
export type How = 'is' | 'has' | 'not' | 'from' | 'to' | 'empty' | 'filled';
export type Spec = { about: About; where: [string, How, string][]; groupBy?: string; sum?: string; sort?: [string, 'asc' | 'desc']; limit?: number };
export type Found = { about: About; total: number; sum?: number; groupCount?: number; groups?: { name: string; count: number; sum?: number }[]; rows?: Record<string, unknown>[] };

/** What each kind of record is called and the fields a question can use: [Arabic, English, a note for the assistant]. */
const SESSION_STATES = 'one of: قادمة (upcoming) | منعقدة (held) | لم تُسجل نتيجتها (its day passed and nothing was recorded)';
const CASE = { code: ['الكود', 'code'], autoNumber: ['الرقم الآلي', 'automated number'], client: ['الموكل', 'client'], opponent: ['الخصم', 'opponent'], lawyer: ['المحامي', 'lawyer'], stage: ['الدرجة', 'court level', 'one of: ابتدائي | استئناف | تمييز'], subject: ['الموضوع', 'subject'] };
const FIELDS: Record<About, Record<string, string[]>> = {
  cases: { ...CASE, caseNumber: ['رقم القضية', 'case number'], role: ['صفة الموكل', 'client role', 'for example مدعي, مدعى عليه, متهم, مستانف'], court: ['المحكمة', 'court', 'building, kind and circuit, for example الرقعي, حولي, الجهراء, الاحمدي, تجاري, عمالي, جنح'],
    ruling: ['منطوق الحكم', 'ruling'], outcome: ['النتيجة', 'outcome', 'one of: لصالحنا (won) | غير صالحنا (lost) | غير محدد (not recorded)'], judgmentDate: ['تاريخ الحكم', 'judgment date', 'date'], appeal: ['الطعن', 'appeal', 'one of: تم (appealed) | لا يوجد (none) | غير مؤكد (unknown)'],
    appealDue: ['آخر موعد للطعن', 'appeal due', 'date'], daysLeft: ['أيام الطعن الباقية', 'days left to appeal', 'number, negative once passed'], deadline: ['المهلة', 'deadline', 'one of: ضمن المهلة | خلال خمسة أيام | انتهت المهلة | تم اتخاذ الإجراء | نهائي | ملف منتهي | بيانات ناقصة'],
    status: ['الحالة', 'status', 'one of: متداول (ongoing) | منتهي (finished) | تنفيذ قائم | جاهز للتنفيذ | جنح | بانتظار تأكيد الطعن | بانتظار تأكيد الإجراءات | بيانات ناقصة'], execution: ['ملف تنفيذ', 'execution file', 'true/false'], insurance: ['تأمين', 'insurance', 'true/false'],
    telecom: ['اتصالات', 'telecom', 'true/false'], experts: ['لدى الخبراء', 'with experts', 'true/false'], nextSession: ['الجلسة القادمة', 'next session', 'date'], lastSession: ['آخر جلسة', 'last session', 'date'], added: ['تاريخ الإضافة', 'date added', 'date'] },
  sessions: { ...CASE, date: ['التاريخ', 'date', 'date'], time: ['الساعة', 'time'], state: ['حال الجلسة', 'state', SESSION_STATES], kind: ['النوع', 'kind', 'one of: جلسة | جلسة خبراء'], decision: ['القرار', 'decision', 'what was decided, for example للحكم, للاطلاع, للاعلان'], putOffTo: ['أُجلت إلى', 'put off to', 'date'],
    court: ['المحكمة', 'court'], venue: ['المكان', 'place'], assignee: ['من يحضرها', 'who attends'] },
  tasks: { title: ['المهمة', 'title'], kind: ['النوع', 'kind', 'one of: مهمة (task) | جلسة (hearing)'], status: ['الحالة', 'status', 'one of: مفتوحة | قيد العمل | منجزة | لم تنجز | ملغاة'], assignee: ['المكلف', 'assignee'], due: ['الموعد', 'due', 'date'], late: ['متأخرة', 'late', 'true/false'], place: ['المكان', 'place'], result: ['النتيجة', 'result'],
    created: ['أُنشئت', 'created', 'date'], completed: ['أُنجزت', 'completed', 'date'], code: ['الكود', 'code'], client: ['الموكل', 'client'], opponent: ['الخصم', 'opponent'] },
  clients: { name: ['الاسم', 'name'], kind: ['النوع', 'kind', 'one of: فرد | جهة | مجموعة | غير محدد'], sector: ['القطاع', 'sector', 'one of: insurance | telecom | other'], cases: ['عدد القضايا', 'number of cases', 'number'], lastJudgment: ['آخر حكم', 'last judgment', 'date'] },
  collections: { company: ['الشركة', 'company'], debtor: ['المدين', 'debtor'], amount: ['المبلغ', 'amount', 'number, in dinars'], account: ['رقم الحساب', 'account'], orderAuto: ['الرقم الآلي للأمر', 'order automated number'], orderNumber: ['رقم الأمر', 'order number'], fileAutoNumber: ['الرقم الآلي للملف', 'file automated number'], lawsuitNumber: ['رقم الدعوى', 'lawsuit number'],
    court: ['المحكمة', 'court'], fileStatus: ['حالة الملف', 'file status'], executionStatus: ['حالة التنفيذ', 'execution status'], hearingDate: ['تاريخ الجلسة', 'hearing date', 'date'], demandDate: ['تاريخ المطالبة', 'demand date', 'date'], rejectedDate: ['تاريخ رفض الأمر', 'order refused on', 'date'], closed: ['مغلق', 'closed', 'true/false'], nationality: ['الجنسية', 'nationality'], added: ['تاريخ الإضافة', 'date added', 'date'], delivery: ['التسليم', 'delivery'] },
  archive: { number: ['رقم الملف', 'file number'], title: ['العنوان', 'title'], type: ['النوع', 'type'], place: ['المكان', 'place'], out: ['خارج الأرشيف', 'out of the archive', 'true/false'], holder: ['لدى', 'held by'], since: ['منذ', 'since', 'date'], dueBack: ['موعد الإرجاع', 'due back', 'date'], code: ['الكود', 'code'], client: ['الموكل', 'client'], opponent: ['الخصم', 'opponent'] },
  staff: { name: ['الاسم', 'name'], title: ['المسمى', 'job title'], department: ['القسم', 'department'], status: ['الحالة', 'status'], startDate: ['تاريخ البدء', 'start date', 'date'] },
};
const NAMES: Record<About, [string, string, string]> = { cases: ['القضايا', 'Cases', 'every lawsuit in the register, one row each'], sessions: ['الجلسات', 'Sessions', 'court hearings (sittings) and expert meetings, past and coming, one row each'], tasks: ['المهام', 'Tasks', 'work given to staff'], clients: ['الموكلون', 'Clients', 'the office’s clients'],
  collections: ['ملفات التحصيل', 'Collection files', 'debts collected for telecom companies'], archive: ['ملفات الأرشيف', 'Archive files', 'the paper files and who holds them'], staff: ['الموظفون', 'Staff', 'names and job titles only'] };
const isDate = (about: About, f: string) => FIELDS[about][f]?.[2] === 'date', isFlag = (about: About, f: string) => FIELDS[about][f]?.[2] === 'true/false';

/** What the assistant is told so it can fill in a lookup: only the records this person has. */
export function lookupGuide(sections: string[]): Record<string, unknown> {
  const has = (...s: string[]) => s.some(x => sections.includes(x)), legal = has('overview', 'cases', 'clients', 'deadlines', 'analytics', 'verification', 'work', 'conflicts');
  const mine = (Object.keys(FIELDS) as About[]).filter(a => ({ cases: legal, sessions: legal, tasks: has('work', 'secretary'), clients: has('clients'), collections: has('collections'), archive: has('archive'), staff: has('hr') })[a]);
  return {
    records: { ...LAW_TERMS.records, ...Object.fromEntries(mine.map(a => [a, { what: NAMES[a][2], fields: Object.fromEntries(Object.entries(FIELDS[a]).map(([f, [, en, note]]) => [f, note ? en + '; ' + note : en])) }])) },
    how: 'where is a list of [field, how, value], all of them must hold. how: is (exactly) | has (contains these words) | not (does not contain) | from (this or later/more) | to (this or earlier/less) | empty | filled. Dates are YYYY-MM-DD, or YYYY-MM, or YYYY. The records are in Arabic: write names and values in Arabic, and use the spelling in "names" when one fits. «my», «لي» or «عندي» is the value "me". '
      + '"How many … per/by …" and "who has the most …" need groupBy: a field, or a date field with :month or :year. A total of money needs sum. "Latest/oldest/biggest" need sort and limit. Leave out what the question does not say. '
      + 'If the question continues the previous one, start from the previous lookup. '
      + 'A question about a rule or a right, not about the office’s own records, has about "laws": in where, four to seven ["text","has","…"], each a legal term in formal Arabic as Kuwait’s laws word it, the closest first.',
    examples: [
      LAW_TERMS.examples[0],
      ['how many cases did we win in 2026 per lawyer', { about: 'cases', where: [['outcome', 'is', 'لصالحنا'], ['judgmentDate', 'is', '2026']], groupBy: 'lawyer' }],
      ['قضايا بيت التمويل في حولي التي ليس لها جلسة قادمة', { about: 'cases', where: [['client', 'has', 'بيت التمويل'], ['court', 'has', 'حولي'], ['nextSession', 'empty', '']] }],
      ...(mine.includes('collections') ? [['total amount we are collecting for zain', { about: 'collections', where: [['company', 'has', 'zain']], sum: 'amount' }]] : []),
      ...(mine.includes('tasks') ? [['who has the most late tasks', { about: 'tasks', where: [['late', 'is', 'true']], groupBy: 'assignee' }]] : []),
    ],
  };
}

const ABOUT_AS: Record<string, About> = { case: 'cases', session: 'sessions', hearings: 'sessions', hearing: 'sessions', sittings: 'sessions', task: 'tasks', work: 'tasks', client: 'clients', collection: 'collections', files: 'archive', employees: 'staff' };
const HOW_AS: Record<string, How> = { '=': 'is', '==': 'is', eq: 'is', equals: 'is', contains: 'has', like: 'has', '!=': 'not', '>=': 'from', '>': 'from', after: 'from', since: 'from', gte: 'from', '<=': 'to', '<': 'to', before: 'to', until: 'to', lte: 'to', missing: 'empty', exists: 'filled' };
const FIELD_AS: Partial<Record<About, Record<string, string>>> = { cases: { date: 'judgmentDate', result: 'outcome', circuit: 'court', company: 'client', plaintiff: 'client', defendant: 'opponent', year: 'judgmentDate' }, sessions: { circuit: 'court', result: 'decision', status: 'state' }, tasks: { dueDate: 'due', name: 'title', lawyer: 'assignee' }, clients: { client: 'name' }, collections: { client: 'company', opponent: 'debtor', defendant: 'debtor', name: 'debtor' }, archive: { location: 'place' }, staff: { employee: 'name', role: 'title' } };
const HOWS: How[] = ['is', 'has', 'not', 'from', 'to', 'empty', 'filled'];
const str = (v: unknown) => typeof v === 'string' ? v.trim() : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';

/** The lookup in what the assistant returned, or null: one word that is not a field and nothing is searched, since leaving a
 *  condition out would answer another question. */
export function readPlan(answer: { text?: unknown; open?: unknown } | null | undefined): Spec | null {
  let raw = (answer?.open && typeof answer.open === 'object' ? answer.open : null) as Record<string, unknown> | null;
  if (!raw && typeof answer?.text === 'string') { const m = answer.text.match(/\{[\s\S]*\}/); if (m) try { raw = JSON.parse(m[0]) as Record<string, unknown>; } catch { return null; } }
  if (!raw) return null;
  for (let i = 0; i < 3 && raw && !('about' in raw); i++) raw = (raw.filters || raw.open || raw.lookup || null) as Record<string, unknown> | null;
  if (!raw || typeof raw !== 'object') return null;
  const named = str(raw.about).toLowerCase(), about = (named in FIELDS ? named : ABOUT_AS[named]) as About | undefined;
  if (!about) return null;
  const field = (f: unknown) => { const n = str(f); return Object.hasOwn(FIELDS[about], n) ? n : FIELD_AS[about]?.[n] || ''; };
  const where: Spec['where'] = [];
  const given: unknown[] = Array.isArray(raw.where) ? raw.where.length && !Array.isArray(raw.where[0]) && typeof raw.where[0] === 'string' ? [raw.where] : raw.where : raw.where && typeof raw.where === 'object' ? Object.entries(raw.where).map(([k, v]) => [k, 'has', v]) : [];
  for (const g of given.slice(0, 8)) {
    const o = g as Record<string, unknown>, [f0, h0, v0] = Array.isArray(g) ? g as unknown[] : [o?.field, o?.how ?? o?.op, o?.value];
    const f = field(f0), h = str(h0).toLowerCase(); if (!f) return null;
    if (h === 'between' && Array.isArray(v0) && v0.length === 2) { where.push([f, 'from', str(v0[0])], [f, 'to', str(v0[1])]); continue; }
    const how = HOWS.includes(h as How) ? h as How : HOW_AS[h]; if (!how) return null;
    let v = str(v0);
    if (how === 'empty' || how === 'filled') { where.push([f, how, '']); continue; }
    if (!v) return null;
    if (isFlag(about, f)) { v = /^(?:true|yes|نعم|1)$/i.test(v) === (how !== 'not') ? 'true' : 'false'; where.push([f, 'is', v]); continue; }
    if (isDate(about, f)) {
      if (!/^\d{4}(?:-\d{2}){0,2}$/.test(v)) return null;
      // «in 2026» is the whole year, «in 2026-12» the whole month.
      if (how === 'is' || how === 'has') { where.push([f, 'from', v], [f, 'to', v]); continue; }
    }
    where.push([f, how, v.slice(0, 100)]);
  }
  const spec: Spec = { about, where };
  if (str(raw.groupBy)) { const [g, cut] = str(raw.groupBy).split(':'), f = field(g); if (!f) return null; spec.groupBy = f + (isDate(about, f) ? ':' + (['month', 'year'].includes(cut) ? cut : 'day') : ''); }
  if (str(raw.sum)) { const f = field(raw.sum); if (f && FIELDS[about][f][2]?.startsWith('number')) spec.sum = f; }
  const sort = Array.isArray(raw.sort) ? raw.sort : typeof raw.sort === 'string' ? [raw.sort] : [], by = field(sort[0]);
  if (by) spec.sort = [by, str(sort[1]).toLowerCase() === 'asc' ? 'asc' : 'desc'];
  // Coming days in their order, whatever was said of it.
  else if (about === 'sessions') spec.sort = ['date', where.some(([f, h]) => f === 'date' && h === 'from') || where.some(([f, , v]) => f === 'state' && v === 'قادمة') ? 'asc' : 'desc'];
  const n = Number(str(raw.limit)); if (Number.isInteger(n) && n > 0) spec.limit = Math.min(n, 50);
  return spec;
}

const dmy = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : /^\d{4}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v;
/** What was searched for, in words: the reader sees at once if the question was taken otherwise. */
export function planTitle(s: Spec, eng: boolean): string {
  const at = eng ? 1 : 0, label = (f: string) => FIELDS[s.about][f]?.[at] || f, parts: string[] = [];
  const from = new Map(s.where.filter(w => w[1] === 'from').map(w => [w[0], w[2]]));
  for (const [f, how, v] of s.where) {
    if (how === 'to' && from.get(f) === v) { parts.push(`${label(f)} ${dmy(v)}`); continue; }
    if (how === 'from' && s.where.some(w => w[0] === f && w[1] === 'to' && w[2] === v)) continue;
    const said = v === 'me' ? (eng ? 'me' : 'أنا') : v;
    if (isFlag(s.about, f)) parts.push(v === 'true' ? label(f) : (eng ? 'not ' : 'ليس ') + label(f));
    else parts.push(how === 'empty' ? (eng ? `no ${label(f)}` : `بلا ${label(f)}`) : how === 'filled' ? (eng ? `with ${label(f)}` : `له ${label(f)}`)
      : how === 'from' ? `${label(f)} ${eng ? 'from' : 'من'} ${dmy(v)}` : how === 'to' ? `${label(f)} ${eng ? 'to' : 'إلى'} ${dmy(v)}` : how === 'not' ? `${label(f)} ${eng ? 'not' : 'غير'} «${said}»` : `${label(f)} «${said}»`);
  }
  const by = s.groupBy?.split(':')[0];
  return NAMES[s.about][at] + (parts.length ? (eng ? ': ' : ': ') + parts.join(eng ? ', ' : '، ') : '') + (by ? (eng ? `, by ${label(by)}` : `، حسب ${label(by)}`) : '');
}
/** The result as the app shows it. */
export function planList(s: Spec, r: Found, eng: boolean): AnswerList {
  const g = (o: Record<string, unknown>, k: string) => o[k] === undefined || o[k] === null ? '' : String(o[k]), both = (o: Record<string, unknown>, ...k: string[]) => k.map(x => g(o, x)).filter(Boolean).join(' · ');
  // The date shown is the one asked about.
  const day = [s.sort?.[0], ...s.where.map(w => w[0])].find(f => f && isDate(s.about, f)), money = (n: unknown) => typeof n === 'number' ? n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : '';
  const row = (o: Record<string, unknown>) => ({ id: g(o, 'caseId'), when: dmy(g(o, day || { cases: 'judgmentDate', sessions: 'date', tasks: 'due', clients: 'lastJudgment', collections: 'rejectedDate', archive: 'since', staff: 'startDate' }[s.about])), ...{
    cases: () => ({ code: g(o, 'code') || g(o, 'autoNumber'), client: g(o, 'client'), opponent: g(o, 'opponent'), place: both(o, 'court', ...(s.where.some(w => w[0] === 'lawyer') ? [] : ['lawyer'])) }),
    sessions: () => ({ code: g(o, 'code') || g(o, 'autoNumber'), client: g(o, 'client'), opponent: g(o, 'opponent'), place: both(o, 'court', 'time', 'decision') }),
    tasks: () => ({ code: g(o, 'code'), client: g(o, 'title'), opponent: g(o, 'assignee'), place: g(o, 'status') }),
    clients: () => ({ code: g(o, 'cases'), client: g(o, 'name'), opponent: g(o, 'kind'), place: '' }),
    collections: () => ({ code: money(o.amount), client: g(o, 'debtor'), opponent: g(o, 'company'), place: both(o, 'orderAuto', 'court') }),
    archive: () => ({ code: g(o, 'code') || g(o, 'number'), client: g(o, 'title'), opponent: g(o, 'holder'), place: g(o, 'place') }),
    staff: () => ({ code: '', client: g(o, 'name'), opponent: g(o, 'title'), place: g(o, 'department') }) }[s.about]() });
  return { title: planTitle(s, eng), total: r.total, rows: (r.rows || []).map(row), ...(r.sum !== undefined ? { sum: money(r.sum) } : {}),
    ...(r.groups ? { groups: r.groups.map(x => ({ name: dmy(x.name === 'true' ? (eng ? 'yes' : 'نعم') : x.name === 'false' ? (eng ? 'no' : 'لا') : x.name), count: x.count, sum: money(x.sum) })), groupCount: r.groupCount } : {}) };
}
/** The result as the assistant reads it, to say it in a sentence or two. */
export const planFacts = (r: Found, s?: Spec) => ({ total: r.total, ...(r.sum !== undefined ? { sum: r.sum } : {}), ...(r.groups ? { groups: r.groups.slice(0, 15) } : {}), ...(r.rows ? { firstRows: r.rows.slice(0, 8) // Marks nobody asked about were recited («insurance=true», «no experts»).
    .map(o => Object.fromEntries(Object.entries(o).filter(([k, v]) => k !== 'caseId' && (s?.where.some(w => w[0] === k) || s?.sort?.[0] === k || typeof v !== 'boolean' && k !== 'added')))) } : {}) });

const SMALL_TALK = /^\s*(?:hi|hey|hello|yo|ok(?:ay)?|thanks?|thank you|good (?:morning|evening|night|bye)|bye|alright.*day|مرحبا|اهلا|أهلا|هلا|السلام عليكم|شكرا|صباح الخير|مساء الخير)[\s!.،,:)3]*$/i;
/** The words of a question the ready lists already answer whole: today's sessions, the deadlines, the cases added last. */
const READY = /\b(?:what|whats|what's|are|is|the|my|our|we|do|have|any|show|me|give|list|tell|about|please|ok|okay|of|on|in|for|and|to|next|coming|upcoming|this|today|tomorrow|week|day|after|sessions?|hearings?|sittings?|appointments?|schedule|agenda|latest\d*|newest\d*|last|recent|recently|new|added|cases?|files?|deadlines?|appeal|overdue|passed|expired|ending|soon|within|five|days)\b|(?<![ء-ي])(?:و?ما|ماهي|هي|هل|كم|لي|لنا|عندي|عندنا|من|في|عن|على|التي|و?ال(?:جلسات|يوم|غد|اسبوع|قادمه|قضايا|مضافه|طعن|مواعيد)|جلساتي|جلسات|جلسه|اليوم|و?غدا|بعد|هذا|اسبوع|اخر|احدث|قضايا|قضيه|مضافه|اضيفت|مهله|مهل|انتهت|تنتهي|فيها|خلال|خمسه|ايام|مواعيد|اعرض|اعطني|ينقص|الذي|ملفات|التحصيل|افتح|الاحكام)(?![ء-ي])|['’]s\b|\d{1,2}(?!\d)/g;
/** Whether the records are to be looked up for this question: not for a greeting, nor where a ready list says it all. */
export const smallTalk = (question: string) => SMALL_TALK.test(question.replace(/[ً-ْ]/g, ''));
export function needsLookup(question: string, ready: boolean): boolean {
  if (smallTalk(question)) return false;
  const q = question.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '');
  // «How many» asks for a figure of its own, whatever else the words are.
  if (/\bhow (?:many|much)\b|\bper\b|\bmost\b|(?<![ء-ي])(?:كم|عدد|حسب|اكثر|اجمالي|مجموع)(?![ء-ي])/.test(q)) return true;
  return !ready || !!q.replace(READY, ' ').replace(/[^a-z0-9ء-ي]+/g, ' ').trim();
}
