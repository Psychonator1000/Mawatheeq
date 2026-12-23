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
