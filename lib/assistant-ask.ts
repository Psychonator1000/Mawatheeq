/**
 * Whether a question asks for the cases added last, and how many (owner, 23 December 2026: «what's the latest10 added
 * cases» was answered with «I find no such list»: nothing sent said when a case was added). Ten when no number is given.
 */
export function newestAsked(question: string): number {
  const q = question.toLowerCase().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  const cases = /\bcases?\b|\bfiles?\b|قضي|قضاي|دعاو|دعوي|دعوى|ملف/.test(q);
  // A session, a deadline or a ruling is not when the case was added, unless adding is said.
  const added = /\b(?:added|created|registered|entered|opened)\b|اضيف|مضاف|اتضاف|ضفنا|اضفنا|سجلت|المسجله/.test(q);
  const last = /\b(?:latest|newest|recent|recently|last|new)\d*\b|(?<![ء-ي])(?:ال)?(?:احدث|اخر|اجدد|جديده|جديد|حديثا|مؤخرا)(?![ء-ي])/.test(q);
  if (!cases || !last || !added && /session|hearing|deadline|appeal|judg|ruling|جلس|مهل|طعن|حكم|احكام|قرار|موعد|مواعيد/.test(q)) return 0;
  const n = Number(q.match(/(?<!\d)\d{1,2}(?!\d)/)?.[0] || 0);
  return Math.min(n || 10, 25);
}

/** A case as the facts carry it. */
export type FactCase = { id?: string; code?: string; autoNumber?: string; client?: string; opponent?: string; court?: string; judgmentDate?: string; appealDue?: string; daysLeft?: number; added?: string;
  sessions?: { date?: string; venue?: string; court?: string; next?: string; time?: string }[] };
export type FactList = { total: number; cases: FactCase[] };
export type AnswerRow = { id: string; code: string; client: string; opponent: string; place: string; when: string };
export type AnswerList = { title: string; total: number; rows: AnswerRow[]; sum?: string; groups?: { name: string; count: number; sum: string }[]; groupCount?: number };
const dmy = (iso?: string) => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '';
/**
 * The cases an answer is about, shown by the app itself (owner, 23 December 2026: the week's sittings were sent and the
 * answer still said «I find no list of them»): a list never waits for the assistant's words nor depends on them.
 */
export function answerLists(facts: Record<string, unknown>): AnswerList[] {
  const out: AnswerList[] = [];
  for (const [title, v] of Object.entries(facts)) {
    const f = v as FactList | null;
    if (!f || typeof f !== 'object' || !Array.isArray(f.cases) || !f.cases.length) continue;
    const day = title.match(/^جلسات ومتابعات يوم (\d{4}-\d{2}-\d{2})$/)?.[1];
    out.push({ title, total: f.total, rows: f.cases.map(c => {
      const s = day ? c.sessions?.find(x => x.next === day) : undefined;
      return { id: c.id || '', code: c.code || c.autoNumber || '', client: c.client || '', opponent: c.opponent || '',
        place: day ? [...new Set([s?.court || c.court, s?.venue].filter(Boolean))].join(' · ') : c.court || '',
        when: day ? s?.time || '' : c.added ? dmy(c.added) : title.includes('مهلة') ? dmy(c.appealDue) : dmy(c.judgmentDate) };
    }) });
  }
  return out;
}
/** The facts as sent: no more of a list than is needed to speak of it, and nothing the reader has no use for. */
export function factsToSend(facts: Record<string, unknown>, most = 8): Record<string, unknown> {
  return Object.fromEntries(Object.entries(facts).map(([k, v]) => {
    const f = v as FactList | null;
    if (!f || typeof f !== 'object' || !Array.isArray(f.cases)) return [k, v];
    return [k, { ...f, cases: f.cases.slice(0, Object.keys(facts).length > 5 ? 3 : most).map(({ id: _id, ...c }) => c) }];
  }));
}
/** «I find nothing» said beside a list that is there. */
export const saysNothing = (text: string) => /^\s*(?:عذراً[،,]?\s*)?(?:لا أجد|لم أجد|لا توجد? في المعطيات|(?:sorry[,.]?\s*)?i (?:can ?not|can['’]t|could ?n['’]t|do(?:n['’]t| not)|did(?:n['’]t| not)) (?:find|see|have))/i.test(text);
/** Whether how or where something is done is asked: only then does the app's guide go with the question. */
export const asksHow = (question: string) => /كيف|طريق|أين|اين|وين|ازاي|إزاي|فين|خطوات|زر |\bhow\b(?! (?:many|much|long|old))|\bwhere\b|\bsteps?\b|button/i.test(question);
/** An article asked for by its number alone while several laws have one: which law is the reader's to say, and the
 *  articles are shown; writing about all of them answers nothing (owner, 23 December 2026: «what is this yapathon»). */
export const manyLaws = (law: { sure?: boolean; hits: { direct?: boolean; law: { id: string } }[] } | null | undefined) =>
  !!law?.sure && law.hits.every(h => h.direct) && new Set(law.hits.map(h => h.law.id)).size > 1;
/** The start of a long answer, cut where a sentence ends; '' when it is short enough to stand whole. */
export function shortOf(text: string, most = 600): string {
  if (text.length <= most * 1.3) return '';
  const cut = text.slice(0, most), end = Math.max(...['. ', '؟ ', '? ', '\n', '.» '].map(x => cut.lastIndexOf(x)));
  return (end > most / 3 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…').trim();
}
/** A case named by its number or a name: its summary is wanted in full, and «none» may be the true answer. */
export const aboutOne = (lists: AnswerList[]) => lists.some(l => l.title.startsWith('قضايا تطابق'));
/** The language asked for in so many words («in arabic», «بالإنجليزية»), else '' for the question's own. */
export const askedLanguage = (question: string): 'ar' | 'en' | '' =>
  /\b(?:in|to|into|using)\s+(?:the\s+)?arabic\b|بالعربي|باللغ[ةه] العربي/i.test(question) ? 'ar'
    : /\b(?:in|to|into|using)\s+(?:the\s+)?english\b|ب(?:ال)?[إا]نجليزي|باللغ[ةه] ال[إا]نجليزي/i.test(question) ? 'en' : '';
/** A case's story or summary asked for: told in sentences, not as a list of its fields (owner, 23 December 2026). */
export const asksStory = (question: string) =>
  /لخص|لخّص|ملخص|قص[ةه]|احك|إحك|اشرح|ماذا (?:حدث|حصل|جرى)|(?:ايش|شنو|وش|ايه) (?:صار|حصل)|\bsummar|\bstory\b|\bwhat(?:['’]?s| has| is)? happen|\btell me about\b|\bexplain\b|\boverview\b/i.test(question);
/** The case numbers a question names: a long number is one by itself, a short one after «case» or «القضية» (owner, 23
 *  December 2026: «what does case 31 say» found nothing). */
export const caseNumbers = (question: string): string[] => {
  const q = question.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  return [...new Set([...(q.match(/\d{3,12}/g) || []), ...[...q.matchAll(/(?:\bcase\b|\bcode\b|قضي[ةه]|(?:ال)?كود)\s*(?:رقم|كود|number|no\.?|code|#)?\s*(\d{1,2})(?!\d|[-/])/gi)].map(m => m[1])])];
};
const flatAr = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '').trim();
/**
 * What a question has to do with the one before it (owner, 23 December 2026: «say that again in arabic», «and what laws
 * would justify the outcome» and «try again» after a case's summary each lost the case): `again` asks the same once more,
 * `restate` wants the same answer said otherwise, `about` speaks of the case just shown; '' stands by itself.
 */
export function followUp(question: string): 'again' | 'restate' | 'about' | '' {
  const q = flatAr(question.toLowerCase());
  if (/^(?:(?:ok|okay|please|no|nono|hmm)[\s,.]+)*(?:(?:try|do it|once|one more time|try it)(?: once)? again|try|retry|again|one more time|redo(?: it)?)(?: please)?[\s.!?]*$/.test(q)
    || /^(?:حاول|جرب|اعد|كرر)(?: (?:مره اخري|مره ثانيه|تاني|المحاوله|مجددا|من جديد))?[\s.!؟]*$|^(?:مره اخري|مره ثانيه|مجددا|من جديد|تاني)[\s.!؟]*$/.test(q)) return 'again';
  if (caseNumbers(question).length) return '';
  if (/\b(?:say|write|tell|give|repeat|put|explain|make)\b(?: me)? (?:that|it|this|the same)\b(?! (?:case|week|month|year))|\b(?:translate|rephrase|reword|shorten|simplify)\b|^(?:ok|okay|now|and|alright|\s|,)*(?:in|to) (?:arabic|english)[\s.!?]*$|\b(?:shorter|simpler|longer|more detail(?:s|ed)?)\b/.test(q)
    || /(?<![ء-ي])(?:ترجم(?:ه|ها)?|اختصر(?:ه|ها)?|بسط(?:ه|ها)?|اعد (?:صياغ|كتاب)ت\S*|(?:قل|اكتب|اشرح|اعد)(?:ه|ها|ذلك| ذلك| هذا))(?![ء-ي])|^(?:و?بال(?:عربي|انجليزي)\S*)[\s.!؟]*$/.test(q)) return 'restate';
  // Many records are a lookup of their own, whatever word points back in it.
  if (/\b(?:cases|sessions|hearings|sittings|clients|tasks|files|how many|which of)\b|(?<![ء-ي])(?:ال)?(?:قضايا|جلسات|موكلين|موكلون|مهام|ملفات|كم)(?![ء-ي])/.test(q)) return '';
  return /\b(?:it|its|that|he|she|him|his|her|they|their|them|this(?! (?:week|month|year|morning))|the (?:case|outcome|ruling|judge?ment|verdict|client|opponent|court|appeal|decision|result|same))\b/.test(q)
    || /(?<![ء-ي])(?:هذه|هذا|ذلك|تلك|فيها|فيه|عنها|عنه|لها|له|القضيه|الحكم|النتيجه|الخصم|الموكل|نفسها|نفسه)(?![ء-ي])/.test(q) && !/ماده|قانون \S/.test(q) ? 'about' : '';
}
/** Whether the laws behind a case are asked for. */
export const asksLaws = (question: string) => /\blaws?\b|\barticles?\b|\blegal(?:ly)?\b|\bstatutes?\b|(?<![ء-ي])(?:ال|و|ب|لل)*(?:قانون|قوانين|ماده|مواد|تشريعات|سند|قانوني)(?:يه)?(?![ء-ي])/i.test(flatAr(question));
export type Story = { id?: string; code?: string; client?: string; subject?: string; events?: unknown[] };
/** The cases among the facts that are there with their whole record. */
export const storiesIn = (facts: Record<string, unknown>): Story[] => Object.entries(facts).filter(([k]) => k.startsWith('قضايا تطابق')).flatMap(([, v]) => ((v as { cases?: Story[] } | null)?.cases || []).filter(c => c && (c.events || 'clientRole' in c)));
