// The first sitting's papers, made by themselves when it is entered (owner, 23 December 2026: «the first sitting note
// and hafza should be automatically made, hafza will be made according to the dawa. second sittings and so on are entered
// by hand»). The bundle's rows come from the payment order the claim was filed after, read into التحصيل: an order that
// was refused says so, as the office's bundles do; one whose refusal is not known (or that was granted and is now objected
// to) is listed without a result, for the lawyer to write. Nothing is made for a sitting that is not the first.
import type { CaseRecord, Procedure } from './domain';
import { genderLine, inPaperOrder, paperText, partyGender, type DocumentData, type Evidence } from './document-fields.ts';
import { newFields, type Paper, type PaperFields } from './papers.ts';

export type SittingOrder = Pick<DocumentData, 'account' | 'phone' | 'amount' | 'statementDate' | 'demandDate' | 'rejectedDate' | 'orderNumber' | 'receiptDate' | 'defendant' | 'defendantGender'> & { refused: boolean; evidence: Evidence[] };
export type SittingInfo = { has: { kind: string; sittingDate: string | null }[]; orders: SittingOrder[] };
type Row = { date: string; subject: string; pages: string };

/** A court or expert session, not another kind of procedure. */
export const session = (p: Procedure) => p.kind === 'جلسة' || p.kind === 'جلسة خبراء';
/**
 * The date of the first sitting that entering this session creates, or '' when it creates none. The office enters a new
 * case's sitting as today + «أول جلسة» + the sitting's date as the next one; a sitting entered ahead under its own date
 * counts too. A case with sessions already is past its first, unless a new level opens with «أول جلسة استئناف/تمييز».
 */
export function firstSittingDate(before: Procedure[], p: Procedure, today: string): string {
  if (p.kind !== 'جلسة') return '';
  const named = /^أول جلسة/.test(p.decision || ''), others = before.filter(x => session(x) && x.id !== p.id);
  if (others.length && (!/^أول جلسة (استئناف|تمييز)$/.test(p.decision || '') || others.some(x => x.decision === p.decision))) return '';
  if (named) return p.followup || p.date;
  return p.date > today ? p.date : '';
}

/** The bundle's rows from the claim's payment orders, in the office's order and words. */
export function orderRows(orders: SittingOrder[], subject = ''): Row[] {
  const objection = /تظلم/.test(subject);
  return orders.flatMap(o => {
    const gender = partyGender(o.defendantGender, o.defendant);
    return inPaperOrder(o as unknown as DocumentData).filter(e => e.included).map(e => ({
      date: e.date || '', pages: String(e.pages || ''),
      subject: paperText(genderLine(e.id === 'order' && (!o.refused || objection) ? e.description.replace(/ والذي قضي فيه بالرفض\.?$/, '.') : e.description, gender)),
    }));
  });
}

/** What the lawyer still has to look at in a bundle made from the orders. */
export function rowsMissing(orders: SittingOrder[], subject = ''): string[] {
  const any = (k: 'statementDate' | 'demandDate' | 'rejectedDate') => orders.some(o => !o[k] && (k !== 'rejectedDate' || (o.refused && !/تظلم/.test(subject))));
  return [any('statementDate') && 'تاريخ كشف الحساب', any('demandDate') && 'تاريخ التكليف بالوفاء', any('rejectedDate') && 'تاريخ رفض الأمر',
    orders.some(o => !o.refused || /تظلم/.test(subject)) && 'ما قُضي به في أمر الأداء'].filter((x): x is string => !!x);
}

type Request = <T>(action: string, data: Record<string, unknown>) => Promise<T>;
/**
 * Makes the note and the bundle of the case's first sitting, as drafts. A note for that sitting, or any bundle, already
 * there is left alone. An appeal's or a cassation's first sitting gets its note only: the claim's documents were lodged
 * at first instance.
 */
export async function makeFirstPapers(c: CaseRecord, level: string, date: string, request: Request): Promise<{ made: Paper[]; words: string }> {
  const info = await request<SittingInfo>('first_sitting', { caseId: c.id }), made: Paper[] = [], subject = String(c.subject || '');
  const save = async (kind: 'note' | 'bundle', fields: PaperFields) => { made.push(await request<Paper>('save', { paper: { caseId: c.id, kind, title: fields.title, sittingDate: date, fields } })); };
  if (!info.has.some(x => x.kind === 'note' && (!x.sittingDate || x.sittingDate === date))) await save('note', { ...newFields('note', c, level, date), attendedBy: '' });
  if (level !== 'ابتدائي' || info.has.some(x => x.kind === 'bundle')) return { made, words: made.length ? 'أُنشئت نوتة الجلسة الأولى.' : '' };
  const rows = orderRows(info.orders, subject);
  try { await save('bundle', { ...newFields('bundle', c, level, date), ...(rows.length ? { rows } : {}) }); }
  catch (e) { return { made, words: (made.length ? 'أُنشئت نوتة الجلسة الأولى، لكن ' : '') + 'تعذر إنشاء الحافظة: ' + (e as Error).message }; }
  const missing = rowsMissing(info.orders, subject), both = made.length > 1 ? 'أُنشئت نوتة الجلسة الأولى وحافظتها' : 'أُنشئت حافظة الجلسة الأولى';
  return { made, words: rows.length ? `${both} من أمر الأداء.${missing.length ? ' أكمل: ' + missing.join('، ') + '.' : ''}` : `${both}. لا يوجد في التحصيل أمر أداء لهذه الدعوى، فاكتب مستندات الحافظة.` };
}
