// «تحضير الملفات» (owner, 9 December 2026): the papers of a case, made inside its window in the office's own format.
// A paper is kept as its contents (not as a file): it is drawn as its Word page to print, downloaded as Word, and changed
// in the app at any time. A note («نوتة حضور جلسة») is ready at once and carries what happened at the sitting; the other
// papers are approved («اعتماد») and reviewed («مراجعة») before the secretaries print them.
// Pure functions: loaded by the browser and by the Node tests alike.

export type PaperKind = 'note' | 'bundle' | 'memo' | 'claim' | 'appeal' | 'cassation' | 'contract';
export type PaperStatus = 'draft' | 'approval' | 'review' | 'ready' | 'printed';
export type Party = { name: string; role: string };
export type BundleRow = { date: string; subject: string; pages: string };
export type Section = { heading: string; text: string };
export type PaperFields = {
  title: string;
  from: Party[]; against: Party[];
  /** «الدعوى» / «الاستئناف» / «الطعن», its number and year, and the court and circuit as written on the paper. */
  refKind: string; refNumber: string; refYear: string; refCourt: string;
  sittingDate: string;
  signRole: string; signer: string;
  // The note.
  subject?: string; lastDecision?: string; requests?: string;
  sessionNotes?: string; opponentsPresent?: string; noticeNotes?: string; ourSubmissions?: string; theirSubmissions?: string;
  venue?: string; decision?: string; nextDate?: string; attendedBy?: string; sessionId?: string;
  // The bundle.
  rows?: BundleRow[]; pagesLine?: string;
  // The memo and the statements.
  sections?: Section[]; closing?: string;
  // The statements: who asks and who is served, with their details, and where the summons is to.
  fromDetails?: string; againstDetails?: string; hearingCourt?: string;
};
export type Person = { id: string; name: string };
export type LogEntry = { action: string; status: string; note: string; by: string; at: string };
export type Paper = {
  id: string; caseId: string; kind: PaperKind; title: string; status: PaperStatus; sittingDate: string | null; revision: number;
  createdAt: string; updatedAt: string; printedAt: string | null; createdBy: Person; updatedBy: string | null; printedBy: string | null;
  approver: Person | null; reviewer: Person | null; caseLabel: string; mine: boolean;
  lastNote: { action: string; note: string; by: string; at: string } | null;
  fields?: PaperFields; log?: LogEntry[];
};
export type PaperInbox = {
  manager: boolean; printer: boolean; approve: Paper[]; review: Paper[]; returned: Paper[]; ready: Paper[]; waiting: Paper[];
  /** For those who print: every print of the last 30 days, newest first (printedAt and printedBy are those of the print). */
  printed?: Paper[];
  handovers: { id: number; from: string; starts: string; ends: string | null; note: string; mail?: boolean }[]; stamp: string | null;
};
export type Handover = { id: number; from: Person; to: Person; starts: string; ends: string | null; note: string; mail?: boolean; status: 'pending' | 'active' | 'declined' | 'ended'; live: boolean; createdAt: string };

export const PAPER_KINDS: PaperKind[] = ['note', 'bundle', 'memo', 'claim', 'appeal', 'cassation', 'contract'];
export const KIND_LABEL: Record<PaperKind, string> = {
  note: 'نوتة حضور جلسة', bundle: 'حافظة مستندات', memo: 'مذكرة', claim: 'صحيفة دعوى', appeal: 'صحيفة استئناف', cassation: 'صحيفة طعن بالتمييز', contract: 'عقد',
};
/** The tab of each kind in the case window. */
export const KIND_TAB: Record<PaperKind, string> = {
  note: 'نوتة الجلسة', bundle: 'حافظة مستندات', memo: 'مذكرة', claim: 'صحيفة دعوى', appeal: 'صحيفة استئناف', cassation: 'صحيفة تمييز', contract: 'عقد',
};
export const STATUS_LABEL: Record<PaperStatus, string> = {
  draft: 'مسودة', approval: 'بانتظار الاعتماد', review: 'بانتظار المراجعة', ready: 'جاهزة للطباعة', printed: 'طُبعت',
};
export const STATUS_TONE: Record<PaperStatus, string> = { draft: 'faded', approval: 'amber', review: 'amber', ready: 'green', printed: '' };
export const ACTION_LABEL: Record<string, string> = {
  create: 'أنشأها', edit: 'عدّلها', send: 'أرسلها للاعتماد', approve: 'اعتمدها', review: 'راجعها', return: 'أعادها للتعديل',
  printed: 'طبعها', assign: 'غيّر المعتمد والمراجع', reopen: 'عدّلها فعادت مسودة',
};
/** The office's lawyer who signs every paper. */
export const SIGNER = 'المحامي/ يوسف الشطي';

// The other side's role, from ours (spelled as the registers spell it: «مستانف ض», «مدعيه»…).
const plainRole = (r: string) => String(r || '').trim().replace(/[أإآ]/g, 'ا').replace(/ى(?=\s|$)/g, 'ي').replace(/ة(?=\s|$)/g, 'ه').replace(/ئ/g, '');
export function oppositeRole(role: string): string {
  const r = plainRole(role);
  if (/^مستانف(ون|ان|ين)?\s*ض/.test(r)) return 'مستأنف';
  if (/^مستانف/.test(r)) return 'مستأنف ضده';
  if (/^مدعي?\s*عليه/.test(r)) return 'مدعي';
  if (/^مدع/.test(r)) return 'مدعى عليه';
  if (/^مطعون\s*ض/.test(r)) return 'طاعن';
  if (/^طاعن/.test(r)) return 'مطعون ضده';
  if (/^متظلم\s*ض/.test(r)) return 'متظلم';
  if (/^متظلم/.test(r)) return 'متظلم ضده';
  if (/^(شاكي|مجني)/.test(r)) return 'مشكو في حقه';
  return '';
}
/** «وكيل المستأنف ضدها» from the client's role. */
export function signRoleOf(role: string): string {
  const r = String(role || '').trim().split(/\s*[\/،]\s*/)[0].replace(/^ال/, '');
  return r ? 'وكيل ال' + r : 'وكيل الموكل';
}
/** Where the case stands now: the paper says «الدعوى», «الاستئناف» or «الطعن». */
export function refKindOf(level: string): string {
  return level === 'تمييز' ? 'الطعن' : level === 'استئناف' ? 'الاستئناف' : 'الدعوى';
}
/** «2025/6006» or «277/2021»: the four-digit part that reads as a year is the year. */
export function splitCaseNumber(v: string): { number: string; year: string } {
  const s = String(v || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).trim();
  const m = s.match(/^(\d+)\s*(?:\/|لسنة|-)\s*(\d+)$/);
  if (!m) return { number: s, year: '' };
  const isYear = (x: string) => /^(19|20)\d\d$/.test(x);
  if (isYear(m[1]) && !isYear(m[2])) return { number: m[2], year: m[1] };
  return { number: m[1], year: m[2] };
}
/** «المحكمة الكلية - استئناف جزئي / 2» → «استئناف جزئي/2», as the papers write it after the year. */
export function courtShort(court: string): string {
  const s = String(court || '').trim(), part = s.includes(' - ') ? s.slice(s.lastIndexOf(' - ') + 3) : s;
  return part.replace(/\s*\/\s*/g, '/');
}

type CaseLike = { client?: string; clientEntityName?: string; opponent?: string; role?: string; subject?: string; caseNumber?: string; court?: string;
  procedures?: { date: string; kind?: string; decision?: string; text?: string; followup?: string }[] };
const sessionsOf = (c: CaseLike) => (c.procedures || []).filter(p => p.kind === 'جلسة' || p.kind === 'جلسة خبراء').sort((a, b) => (a.date || '').localeCompare(b.date || ''));

/** A new paper's contents, filled from the case; everything stays editable. */
export function newFields(kind: PaperKind, c: CaseLike, level: string, nextSitting = ''): PaperFields {
  const client = String(c.clientEntityName || c.client || '').trim(), role = String(c.role || '').trim();
  const { number, year } = splitCaseNumber(String(c.caseNumber || ''));
  const last = sessionsOf(c).at(-1);
  const sittingDate = nextSitting || (last?.followup && last.followup >= (last.date || '') ? last.followup : '') || '';
  const base: PaperFields = {
    title: kind === 'memo' ? 'مذكرة بدفاع' : KIND_LABEL[kind],
    from: [{ name: client, role }],
    against: String(c.opponent || '').split(/\s*[،;\n]\s*/).map(s => s.trim()).filter(Boolean).map(name => ({ name, role: oppositeRole(role) })),
    refKind: kind === 'appeal' ? 'الاستئناف' : kind === 'cassation' ? 'الطعن' : refKindOf(level),
    refNumber: kind === 'appeal' || kind === 'cassation' || kind === 'claim' ? '' : number,
    refYear: kind === 'appeal' || kind === 'cassation' || kind === 'claim' ? '' : year,
    refCourt: courtShort(String(c.court || '')),
    sittingDate, signRole: signRoleOf(role), signer: SIGNER,
  };
  if (!base.against.length) base.against = [{ name: '', role: oppositeRole(role) }];
  if (kind === 'note') return { ...base, subject: String(c.subject || ''), lastDecision: last ? String(last.decision || last.text || '') : '', requests: '' };
  if (kind === 'bundle') return { ...base, rows: [{ date: '', subject: '', pages: '' }], pagesLine: '' };
  if (kind === 'memo') return { ...base, sections: [{ heading: 'الوقائع', text: '' }, { heading: 'الدفاع', text: '' }], closing: '' };
  // A contract: the client as the first party, the second party to be written, an introduction and the clauses.
  if (kind === 'contract') return { ...base, title: 'عقد', from: [{ name: client, role: '' }], against: [{ name: '', role: '' }], refKind: '', refNumber: '', refYear: '', refCourt: '', sittingDate: '',
    sections: [{ heading: 'تمهيد', text: '' }, { heading: 'البند الأول', text: 'يعتبر التمهيد السابق جزءاً لا يتجزأ من هذا العقد.' }, { heading: 'البند الثاني', text: '' }], closing: '' };
  const firstLine = kind === 'appeal' ? 'استئناف الحكم الصادر في الدعوى رقم ' + [number, year && 'لسنة ' + year].filter(Boolean).join(' ') : kind === 'cassation' ? 'الطعن بالتمييز على الحكم الصادر في الاستئناف رقم ' + [number, year && 'لسنة ' + year].filter(Boolean).join(' ') : '';
  return { ...base, refNumber: '', refYear: '', subject: firstLine.trim(), fromDetails: '', againstDetails: '', hearingCourt: String(c.court || ''),
    sections: [{ heading: 'الموضوع', text: '' }], closing: '' };
}

// Counting in words, for the bundle's last line: «(أربع من تسع ورقات فقط لا غير)».
const ONES = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع', 'عشر'];
const TENS = ['', 'عشر', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
export function countWords(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n <= 10) return ONES[n];
  if (n === 11) return 'إحدى عشرة';
  if (n === 12) return 'اثنتا عشرة';
  if (n < 20) return ONES[n - 10] + ' عشرة';
  if (n < 100) { const o = n % 10, t = Math.floor(n / 10); return (o ? (o === 1 ? 'إحدى' : o === 2 ? 'اثنتان' : ONES[o]) + ' و' : '') + TENS[t]; }
  return String(n);
}
const plural = (n: number) => n >= 3 && n <= 10 ? 'ورقات' : 'ورقة';
/** The bundle's closing line from its rows: how many documents, of how many sheets. */
export function pagesLine(rows: BundleRow[]): string {
  const docs = rows.filter(r => r.subject.trim()).length;
  const pages = rows.reduce((s, r) => s + (Number(String(r.pages).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) || 0), 0);
  if (!docs) return '';
  if (!pages) return `(${countWords(docs)} مستندات فقط لا غير)`;
  return `(${countWords(docs)} من ${countWords(pages)} ${plural(pages)} فقط لا غير)`;
}
/** «في الاستئناف رقم 2019 لسنة 2026 تجاري/9». */
export function refLine(f: Pick<PaperFields, 'refKind' | 'refNumber' | 'refYear' | 'refCourt'>): string {
  return ['في ' + (f.refKind || 'الدعوى'), f.refNumber && 'رقم ' + f.refNumber, f.refYear && 'لسنة ' + f.refYear, f.refCourt].filter(Boolean).join(' ');
}
/** Arabic date as the office writes it: 2026/1/19. */
export function paperDate(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}/${Number(m[2])}/${Number(m[3])}` : String(iso || '');
}
/** What a paper still needs before it is sent on, said where it is filled in. */
export function paperNeeds(kind: PaperKind, f: PaperFields): string[] {
  const out: string[] = [];
  if (!f.from.some(p => p.name.trim())) out.push('اسم الموكل');
  if (kind !== 'note' && !f.against.some(p => p.name.trim())) out.push(kind === 'contract' ? 'اسم الطرف الثاني' : 'اسم الخصم');
  if (kind === 'bundle' && !(f.rows || []).some(r => r.subject.trim())) out.push('مستند واحد على الأقل في الحافظة');
  if ((kind === 'memo' || kind === 'claim' || kind === 'appeal' || kind === 'cassation') && !(f.sections || []).some(s => s.text.trim())) out.push('نص المذكرة أو الصحيفة');
  if (kind === 'contract' && !(f.sections || []).some(s => s.text.trim())) out.push('بنود العقد');
  return out;
}
/** The file name of a paper: «حافظة مستندات - موكل ضد خصم - 2026-12-10». */
export function paperFileName(p: Pick<Paper, 'kind'> & { fields?: PaperFields; sittingDate?: string | null }): string {
  const f = p.fields;
  const who = [f?.from.map(x => x.name).filter(Boolean).join('، '), f?.against.map(x => x.name).filter(Boolean)[0]].filter(Boolean).join(' ضد ');
  return [KIND_LABEL[p.kind], who, p.sittingDate || f?.sittingDate || ''].filter(Boolean).join(' - ');
}
