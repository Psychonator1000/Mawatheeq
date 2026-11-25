// Collection files from scanned payment-order bundles («أمر أداء» PDFs): what was read, what a person should check,
// which client the order belongs to, and the new file's details. Reading happens on the user's own computer.
import { normalizeSearch } from './case-browse.ts';
import { civilIdValid } from './collections.ts';
import { amountInWords, blankDocument, oddName, type DocumentData, type Evidence } from './document-fields.ts';

/** The fields a new collection file takes from the order, in the order they are checked on screen. */
type TextField = Exclude<keyof DocumentData, 'evidence'> & string;
export const ORDER_FIELDS: [TextField, string][] = [
  ['orderAuto', 'الرقم الآلي'], ['orderNumber', 'رقم أمر الأداء'], ['company', 'الدائن (الموكل)'], ['defendant', 'المدين'], ['civilId', 'الرقم المدني'],
  ['address', 'العنوان'], ['amount', 'مبلغ المطالبة'], ['account', 'رقم كشف الحساب'], ['demandDate', 'تاريخ البعثية'], ['statementDate', 'تاريخ كشف الحساب'],
  ['receiptNumber', 'رقم الإيصال'], ['receiptFee', 'الرسوم القضائية'], ['receiptDate', 'تاريخ الإجراء'], ['court', 'المحكمة'],
];
/** Pages as the field finder expects them: each page's text under «الصفحة n». */
export const pagesText = (pages: { page: number; text: string; warning?: string }[]) => pages.filter(p => !p.warning).map(p => `الصفحة ${p.page}\n${p.text}`).join('\n\n');

/** Fields a person should look at: missing, or not shaped as that field must be. */
export function fieldsToCheck(d: DocumentData): TextField[] {
  const bad = (k: TextField, v: string) => {
    if (!v.trim()) return true;
    if (k === 'orderAuto') return !/^\d{9}$/.test(v);
    if (k === 'civilId') return !/^[23]\d{11}$/.test(v);
    if (k === 'orderNumber') return !/^\d{4,8}\/20\d{2}$/.test(v);
    if (k === 'amount' || k === 'receiptFee') return !(Number(v) > 0);
    if (k === 'receiptNumber') return !/^F\d{6,12}$/.test(v);
    if (/Date$/.test(k)) return !/^20\d{2}-\d{2}-\d{2}$/.test(v);
    return /[a-z]/i.test(v);
  };
  return ORDER_FIELDS.map(([k]) => k).filter(k => bad(k, String(d[k] ?? '')));
}

// The office files telecom clients under their English names; the orders name them in Arabic.
const TELECOM: [RegExp, RegExp][] = [[/الاتصالات\s*الكويتي/, /\bstc\b|الاتصالات\s*الكويتي/i], [/الوطني[ةه]\s*للاتصالات|اوريدو|أوريدو/, /ooredoo|الوطني[ةه]\s*للاتصالات/i], [/الاتصالات\s*المتنقل[ةه]|زين/, /\bzain\b|الاتصالات\s*المتنقل/i]];
type ClientFile = { archived?: boolean; payload: { clientEntityId?: string; company?: string } };
/** How many of the files each client holds. */
export function filesPerClient(files: ClientFile[]): Map<string, number> {
  const n = new Map<string, number>();
  for (const f of files) if (!f.archived && f.payload.clientEntityId) n.set(f.payload.clientEntityId, (n.get(f.payload.clientEntityId) || 0) + 1);
  return n;
}
/**
 * The client file an order's creditor belongs to: the same name, or the telecom company the Arabic name refers to. When
 * two client files fit («شركة الاتصالات الكويتية» and «… STC»), the one holding more files wins, so the orders of one
 * client never split between two (owner, 14 November 2026).
 */
export function guessClient(company: string, clients: { id: string; name: string }[], held: Map<string, number> = new Map()): string {
  const n = normalizeSearch(company);
  if (!n) return '';
  const same = clients.find(c => normalizeSearch(c.name) === n);
  if (same) return same.id;
  // «الإتصالات» and «الاتصالات» are the same word; a name may also carry the English one («( Stc)»).
  const plain = company.replace(/[أإآ]/g, 'ا');
  for (const [arabic, client] of TELECOM) if (arabic.test(plain) || client.test(company)) {
    const hit = clients.filter(c => client.test(c.name.replace(/[أإآ]/g, 'ا'))).sort((a, b) => (held.get(b.id) || 0) - (held.get(a.id) || 0));
    if (hit.length === 1 || (hit.length > 1 && (held.get(hit[0].id) || 0) > (held.get(hit[1].id) || 0))) return hit[0].id;
  }
  return '';
}
/**
 * The client of an order whose creditor the scan could not read: the client the other orders of the same reading were
 * read for, else the client nearly all files (four in five) belong to; nobody when that is not clear.
 */
export function fallbackClient(batch: string[], held: Map<string, number>): string {
  const top = (counts: Map<string, number>) => [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const read = new Map<string, number>();
  for (const id of batch) if (id) read.set(id, (read.get(id) || 0) + 1);
  const fromBatch = top(read);
  if (fromBatch) return fromBatch[0];
  const all = [...held.values()].reduce((t, v) => t + v, 0), most = top(held);
  return most && most[1] >= all * 0.8 ? most[0] : '';
}
/** The client's name as the office writes it on its files (most of that client's files), else as its client file has it. */
export function clientNameOnFiles(clientId: string, files: ClientFile[], clients: { id: string; name: string }[]): string {
  if (!clientId) return '';
  const names = new Map<string, number>();
  for (const f of files) if (!f.archived && f.payload.clientEntityId === clientId && f.payload.company?.trim()) names.set(f.payload.company.trim(), (names.get(f.payload.company.trim()) || 0) + 1);
  return [...names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || clients.find(c => c.id === clientId)?.name || '';
}

/** The documents of a payment-order bundle, listed for the claim's bundle of evidence. */
export function orderEvidence(d: DocumentData): Evidence[] {
  return [
    { id: 'statement', included: true, date: d.statementDate, description: `صورة كشف حساب المشترك${d.account ? ' رقم (' + d.account + ')' : ''}${d.amount ? '، بإجمالي مديونية قدرها ' + d.amount + ' د.ك' : ''}.`, pages: 1 },
    { id: 'contract', included: true, date: '', description: 'صورة عقد طلب الخدمة المذيل بتوقيع المدعى عليه وشروطه العامة.', pages: 2 },
    { id: 'demand', included: true, date: d.demandDate, description: 'صورة كتاب التكليف بالوفاء، مرفقاً به صورة كشف البعثية البريدية.', pages: 2 },
    { id: 'civil', included: true, date: '', description: `صورة البطاقة المدنية للمدعى عليه ${d.defendant}.`, pages: 1 },
    { id: 'order', included: true, date: d.rejectedDate, description: `صورة طلب استصدار أمر الأداء ${d.court}${d.orderNumber ? ' رقم ' + d.orderNumber : ''}.`, pages: 1 },
    { id: 'receipt', included: true, date: d.receiptDate, description: 'صورة إيصال سداد الرسوم القضائية عن طلب أمر الأداء.', pages: 1 },
  ];
}

/**
 * An amount as the server takes it (digits, at most three decimals, above zero), or '' when it cannot be (owner,
 * 25 November 2026: five orders were refused whole for their amount): Arabic digits, thousands separators and spaces are
 * put right; what is still not an amount is left empty, to be filled in on the file.
 */
export function cleanMoney(v: unknown): string {
  let s = String(v ?? '').trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.').replace(/[٬\s]/g, '');
  s = (s.includes('.') ? s.replace(/,/g, '') : s.replace(/,(?=\d{3}$)/, '.').replace(/,/g, '')).replace(/^(\d+\.\d{3})0+$/, '$1');
  return /^\d{1,9}(\.\d{1,3})?$/.test(s) && Number(s) > 0 ? s : '';
}
/** The order's automatic number from its PDF's name (the office names each by it), set right when the scan misread one or two digits of it. */
function autoFromName(read: string, source: string): string {
  const named = source.match(/(?<!\d)\d{9}(?!\d)/)?.[0] || '';
  if (!named || !read) return read || named;
  return [...read].filter((c, i) => c !== named[i]).length <= 2 ? named : read;
}

/**
 * The debtor's name and nationality from the same person's other files (the same civil ID) when the scan missed or
 * misread them, and those files all agree (owner, 25 November 2026: «just fill the mistakes but teach the app to be
 * better»: six names and two nationalities were found this way).
 */
/** Letters to change, add or drop to turn one word into another. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
export function fromSameDebtor<F extends { archived?: boolean; payload: Record<string, unknown> }>(read: DocumentData, files: F[]): DocumentData {
  let civil = String(read.civilId || '').trim();
  if (!civil) return read;
  // A civil ID failing its check digit, one or two digits away from the valid one of the same person (the same first two
  // names) on another file: that one (owner, 25 November 2026: two files had 260080600527 for 260060600527).
  if (!civilIdValid(civil)) {
    // The names may be misread too («اديلم» / «اديام»): the same first name, and the whole name within three letters.
    const plainName = (v: unknown) => normalizeSearch(String(v ?? '')).replace(/ى/g, 'ي').trim(), mine = plainName(read.defendant);
    const same = (v: unknown) => { const o = plainName(v); return !!mine && o.split(' ')[0] === mine.split(' ')[0] && editDistance(o, mine) <= 3; };
    const near = [...new Set(files.map(f => String(f.payload.civilId || '').trim()).filter(v => /^\d{12}$/.test(v) && civilIdValid(v)
      && [...v].filter((c, i) => c !== civil[i]).length <= 2 && files.some(f => f.payload.civilId === v && same(f.payload.defendant))))];
    if (near.length === 1) { civil = near[0]; read = { ...read, civilId: civil }; }
  }
  const same = files.filter(f => String(f.payload.civilId || '').trim() === civil);
  const one = (values: unknown[], key = (v: string) => v) => { const vs = [...new Set(values.map(v => String(v ?? '').trim()).filter(Boolean))]; return new Set(vs.map(key)).size === 1 ? vs.sort((a, b) => b.length - a.length)[0] : ''; };
  const nameKey = (v: string) => normalizeSearch(v).replace(/ى/g, 'ي');
  const name = !read.defendant.trim() || oddName(read.defendant) ? one(same.map(f => f.payload.defendant).filter(v => !oddName(v)), nameKey) : '';
  const nation = !String(read.nationality || '').trim() ? one(same.map(f => f.payload.nationality)) : '';
  return { ...read, ...(name ? { defendant: name } : {}), ...(nation ? { nationality: nation } : {}) };
}

/** A new collection file's details from a checked order. */
export function orderPayload(d: DocumentData, extra: { clientEntityId?: string; source: string }) {
  const amount = d.amount.trim();
  return { ...blankDocument(), ...d, amount, amountWords: amount ? amountInWords(amount) : '', evidence: orderEvidence(d), clientEntityId: extra.clientEntityId || '', sourceReference: extra.source, notes: '' };
}

/**
 * An order read from its PDF completing a file that already exists (one made from the client's list of orders):
 * only empty fields are filled, nothing typed or checked on the file is overwritten, and the bundle's documents are
 * listed if the file has none yet.
 */
export function fillEmpty<T extends Record<string, unknown> & { evidence?: Evidence[] }>(file: T, read: DocumentData): T {
  const out: Record<string, unknown> = { ...file };
  // A misread name on the file counts as empty: a better reading puts it right (owner, 25 November 2026).
  for (const [k, v] of Object.entries(read)) if (k !== 'evidence' && typeof v === 'string' && v.trim() && (!String(out[k] ?? '').trim() || (k === 'defendant' && oddName(out[k]) && !oddName(v)))) out[k] = v;
  if (read.amount && !String(file.amountWords ?? '').trim()) out.amountWords = amountInWords(String(out.amount || read.amount));
  if (!file.evidence?.some(e => e.included)) out.evidence = orderEvidence(out as unknown as DocumentData);
  return out as T;
}

/**
 * The collection file a read order completes: one already made for the same automatic number, or (the scan having
 * missed it) the same payment order for the same debtor (owner, 14 November 2026: «so that we don't find dups»).
 */
export function existingOrderFile<F extends { archived?: boolean; payload: Record<string, unknown> }>(d: DocumentData | undefined, files: F[], source = ''): F | undefined {
  if (!d) return undefined;
  const found = d.orderAuto ? files.find(f => !f.archived && (f.payload.orderAuto === d.orderAuto || f.payload.fileAutoNumber === d.orderAuto))
    : d.orderNumber ? files.find(f => !f.archived && f.payload.orderNumber === d.orderNumber
      && ((!!d.civilId && f.payload.civilId === d.civilId) || (!!d.defendant.trim() && normalizeSearch(f.payload.defendant) === normalizeSearch(d.defendant)))) : undefined;
  // Or the file made from the very same PDF (owner, 25 November 2026: one order saved three times, its numbers unread).
  return found || (source ? files.find(f => !f.archived && f.payload.sourceReference === source) : undefined);
}
type SavedFile = { id: string; archived?: boolean; updatedAt?: string; payload: Record<string, unknown> & { clientEntityId?: string; company?: string } };
/**
 * What saving a read order does, the same whether it was checked on screen or saved as it was read (a delivery read
 * whole from «الملفات», owner, 24 November 2026: «they should be saved once read»): the file it completes gets only its
 * empty fields (null when it already has everything); otherwise a new file. The client's own details (civil and
 * commercial register numbers, e-mail) come from the client's latest file; with a client, the creditor is written as the
 * client's other files write it.
 */
export function orderSave<F extends SavedFile>(read: DocumentData, source: string, client: string, files: F[], clients: { id: string; name: string }[]):
  { have: F; payload: F['payload'] } | { have: null; payload: ReturnType<typeof orderPayload> } | null {
  read = fromSameDebtor({ ...read, orderAuto: autoFromName(String(read.orderAuto || ''), source), amount: cleanMoney(read.amount), receiptFee: cleanMoney(read.receiptFee) }, files);
  const name = client ? clientNameOnFiles(client, files as ClientFile[], clients) : '';
  const shown = name ? { ...read, company: name } : read;
  const prev = [...files].filter(f => !f.archived && (client ? f.payload.clientEntityId === client : normalizeSearch(f.payload.company) === normalizeSearch(shown.company))
    && (f.payload.companyCivil || f.payload.companyRegister)).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  const data = { ...shown, ...(prev ? { companyCivil: shown.companyCivil || String(prev.payload.companyCivil || ''), companyRegister: shown.companyRegister || String(prev.payload.companyRegister || ''), email: shown.email || String(prev.payload.email || '') } : {}) };
  const have = existingOrderFile(read, files, source);
  if (have) {
    const keep = String(have.payload.clientEntityId || '') || client, keepName = keep ? clientNameOnFiles(keep, files as ClientFile[], clients) : '';
    const payload = { ...fillEmpty(have.payload, data), clientEntityId: keep, ...(keepName ? { company: keepName } : {}) } as F['payload'];
    return Object.keys(payload).some(k => JSON.stringify(payload[k]) !== JSON.stringify(have.payload[k])) ? { have, payload } : null;
  }
  return { have: null, payload: orderPayload(data, { clientEntityId: client, source }) };
}
