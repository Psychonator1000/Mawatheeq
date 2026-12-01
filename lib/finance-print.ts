// Printed pages of the accountant's additions: the client's contract card, a payment's voucher, an account statement,
// the detailed receipt of everything done and spent, the staff end-of-service sheet, and the cheque itself.
import { printPage, printFooter } from './print.ts';
import { amountInWords } from './document-fields.ts';
import { fils, kd, plain, type ChequeLayout, type ChequeFieldKey } from './finance.ts';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const dmy = (iso: string | null | undefined) => iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : (iso || '');
const table = (rows: [string, unknown][]) => `<table>${rows.filter(([, v]) => String(v ?? '').trim()).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
const list = (headers: string[], rows: string[][], amountCols: number[] = []) =>
  `<table class="list"><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${amountCols.includes(i) ? ' class="amount"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const totals = (rows: [string, string][]) => `<table class="totals" style="margin-top:10px;width:auto">${rows.map(([k, v]) => `<tr class="total"><th>${esc(k)}</th><td class="amount">${esc(v)}</td></tr>`).join('')}</table>`;
export const words = (f: number) => f > 0 ? amountInWords(plain(f)) + ' فقط لا غير' : '';

/** «بطاقة تعاقد الموكل»: who, what, for how much, when each payment falls, and how to reach them. */
export function contractCardHtml(d: { party: string; kind: string; side: string; title: string; number: string; start: string; end: string; frequency: string; amount: number;
  phone: string; email: string; lawyer: string; department: string; cases: string; scope: string; notes: string; status: string;
  schedule: { seq: number; due: string; amount: number; status: string; paidOn: string }[] }, printedAt: string): string {
  const paid = d.schedule.filter(s => s.paidOn).reduce((n, s) => n + s.amount, 0);
  return printPage('بطاقة تعاقد - ' + d.party, `<header><h1>بطاقة تعاقد الموكل</h1><p>${esc(d.title || d.side)}${d.number ? ' · رقم ' + esc(d.number) : ''}</p></header>
${table([['الموكل', d.party], ['صفة الموكل', d.kind], ['الهاتف', d.phone], ['البريد الإلكتروني', d.email], ['نوع التعاقد', d.side], ['موضوع العقد', d.title], ['رقم العقد', d.number],
    ['بداية العقد', dmy(d.start)], ['نهاية العقد', dmy(d.end)], ['قيمة العقد (د.ك)', kd(d.amount)], ['المبلغ كتابة', words(d.amount)], ['الدورية', d.frequency], ['حالة العقد', d.status],
    ['المحامي / المستشار المسؤول', d.lawyer], ['القسم', d.department], ['القضايا المرتبطة', d.cases || 'غير مرتبط بقضية']])}
${d.scope ? `<h2>نطاق العمل</h2><p>${esc(d.scope)}</p>` : ''}
<h2>جدول الدفعات</h2>${list(['الدفعة', 'تاريخ الاستحقاق', 'المبلغ', 'الحالة', 'تاريخ السداد'], d.schedule.map(s => [String(s.seq), dmy(s.due), kd(s.amount), s.status, dmy(s.paidOn)]), [2])}
${totals([['قيمة العقد', kd(d.amount)], ['المسدد', kd(paid)], ['المتبقي', kd(d.amount - paid)]])}
${d.notes ? `<h2>ملاحظات</h2><p>${esc(d.notes)}</p>` : ''}<div class="signatures"><div>توقيع الموكل</div><div>عن المكتب</div><div>الختم</div></div>${printFooter(printedAt)}`);
}

/** A payment's voucher: received from a client (سند قبض) or paid by the office (سند صرف), with the amount in words. */
export function paymentVoucherHtml(d: { receipt: boolean; number: string; date: string; party: string; amount: number; method: string; reference: string; about: string; contract: string; note: string }, printedAt: string): string {
  const title = d.receipt ? 'سند قبض' : 'سند صرف';
  return printPage(title + ' - ' + d.party + ' - ' + d.date, `<header><h1>${title}</h1><p>${d.number ? 'رقم ' + esc(d.number) + ' · ' : ''}${esc(dmy(d.date))}</p></header>
${table([[d.receipt ? 'استلمنا من' : 'صرفنا إلى', d.party], ['مبلغ وقدره (د.ك)', kd(d.amount)], ['المبلغ كتابة', words(d.amount)], ['طريقة الدفع', d.method], ['المرجع / رقم الشيك', d.reference],
    ['وذلك عن', d.about], ['العقد', d.contract], ['ملاحظات', d.note]])}
<div class="signatures"><div>المستلم</div><div>المحاسب</div><div>الختم</div></div>${printFooter(printedAt)}`);
}

/** An account statement for anyone: each line with what was due and what was paid, and the balance after it. */
export function statementHtml(d: { party: string; scope: string; lines: { date: string; text: string; due: number; paid: number }[] }, printedAt: string): string {
  let balance = 0;
  const rows = d.lines.map(l => { balance += l.due - l.paid; return [dmy(l.date), l.text, l.due ? kd(l.due) : '', l.paid ? kd(l.paid) : '', kd(balance)]; });
  const due = d.lines.reduce((n, l) => n + l.due, 0), paid = d.lines.reduce((n, l) => n + l.paid, 0);
  return printPage('كشف حساب - ' + d.party, `<header><h1>كشف حساب</h1><p>${esc(d.party)}${d.scope ? ' · ' + esc(d.scope) : ''}</p></header>
${list(['التاريخ', 'البيان', 'مستحق', 'مسدد', 'الرصيد'], rows, [2, 3, 4])}${totals([['إجمالي المستحق', kd(due)], ['إجمالي المسدد', kd(paid)], ['الرصيد', kd(due - paid)]])}${printFooter(printedAt)}`);
}

/** The detailed receipt: every fee and every expense on a client's work, one line each, and the total. */
export function detailedReceiptHtml(d: { party: string; scope: string; fees: { date: string; text: string; amount: number }[]; expenses: { date: string; text: string; amount: number }[]; paid: number }, printedAt: string): string {
  const fee = d.fees.reduce((n, x) => n + x.amount, 0), exp = d.expenses.reduce((n, x) => n + x.amount, 0);
  return printPage('إيصال تفصيلي - ' + d.party, `<header><h1>إيصال تفصيلي بالأتعاب والمصروفات</h1><p>${esc(d.party)}${d.scope ? ' · ' + esc(d.scope) : ''}</p></header>
<h2>الأتعاب والأعمال</h2>${d.fees.length ? list(['التاريخ', 'البيان', 'المبلغ'], d.fees.map(x => [dmy(x.date), x.text, kd(x.amount)]), [2]) : '<p>لا توجد أتعاب في هذه الفترة.</p>'}
<h2>المصروفات</h2>${d.expenses.length ? list(['التاريخ', 'البيان', 'المبلغ'], d.expenses.map(x => [dmy(x.date), x.text, kd(x.amount)]), [2]) : '<p>لا توجد مصروفات في هذه الفترة.</p>'}
${totals([['الأتعاب', kd(fee)], ['المصروفات', kd(exp)], ['الإجمالي', kd(fee + exp)], ['المسدد', kd(d.paid)], ['المتبقي', kd(fee + exp - d.paid)]])}
<p>${esc(words(fee + exp))}</p><div class="signatures"><div>المحاسب</div><div>الختم</div></div>${printFooter(printedAt)}`);
}

/** An employee's leave and end-of-service sheet. */
export function endOfServiceHtml(d: { name: string; number: string; start: string; end: string; years: string; salary: number; day: number; balance: string; allowance: number;
  indemnityFull: number; share: string; indemnityDue: number; reason: string }, printedAt: string): string {
  return printPage('مستحقات نهاية الخدمة - ' + d.name, `<header><h1>بيان مستحقات نهاية الخدمة والإجازات</h1><p>${esc(d.name)}${d.number ? ' · ' + esc(d.number) : ''}</p></header>
${table([['تاريخ التعيين', dmy(d.start)], ['تاريخ انتهاء الخدمة / الاحتساب', dmy(d.end)], ['مدة الخدمة', d.years], ['سبب الانتهاء', d.reason], ['الراتب الشهري (د.ك)', kd(d.salary)], ['أجر اليوم (الراتب ÷ 26)', kd(d.day)]])}
<h2>الإجازات</h2>${table([['رصيد الإجازات (يوم)', d.balance], ['بدل رصيد الإجازات (د.ك)', kd(d.allowance)]])}
<h2>مكافأة نهاية الخدمة</h2>${table([['المكافأة كاملة (د.ك)', kd(d.indemnityFull)], ['النسبة المستحقة', d.share], ['المستحق (د.ك)', kd(d.indemnityDue)]])}
${totals([['إجمالي المستحقات', kd(d.allowance + d.indemnityDue)]])}
<p style="font-size:10.5px;color:#76645a">حسب قانون العمل في القطاع الأهلي رقم 6 لسنة 2010: المادة 51 (15 يوماً عن كل سنة من السنوات الخمس الأولى وشهر عن كل سنة بعدها، بحد أقصى أجر سنة ونصف)، والمادة 53 (عند الاستقالة)، والمادة 70 (الإجازة السنوية 30 يوماً). يراجعه المحاسب قبل الصرف.</p>
<div class="signatures"><div>المحاسب</div><div>المدير</div><div>توقيع الموظف</div></div>${printFooter(printedAt)}`);
}

/**
 * The cheque itself, on the bank's own cheque: a page the cheque's size with only the date, the payee, the amount in
 * words and in figures and the memo, each where that bank's layout puts it. A test print draws the cheque's outline and
 * the places on plain paper, to be laid over a real cheque and adjusted.
 */
export function chequeHtml(layout: Pick<ChequeLayout, 'widthMm' | 'heightMm' | 'fontPt' | 'fields'>, d: { date: string; payee: string; amount: string; memo: string }, test = false): string {
  const f = fils(d.amount), w = layout.widthMm, h = layout.heightMm;
  const text: Record<ChequeFieldKey, string> = { date: dmy(d.date), payee: d.payee, words: words(f), figures: '#' + kd(f) + '#', memo: d.memo };
  const items = (Object.keys(text) as ChequeFieldKey[]).map(k => { const p = layout.fields[k]; if (!p || !text[k]) return '';
    return `<div class="f f-${k}" style="right:${p.x}mm;top:${p.y}mm;width:${p.w}mm">${test ? `<i>${esc({ date: 'التاريخ', payee: 'ادفعوا لأمر', words: 'المبلغ كتابة', figures: 'المبلغ رقماً', memo: 'البيان' }[k])}</i>` : ''}${esc(text[k])}</div>`; }).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc('شيك - ' + d.payee + ' - ' + d.date)}</title><style>
@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;padding:0}
body{font-family:'Noto Sans Arabic',Tahoma,Arial,sans-serif;font-size:${layout.fontPt}pt;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cheque{position:relative;width:${w}mm;height:${h}mm;overflow:hidden;${test ? 'outline:0.3mm dashed #999;' : ''}}
.f{position:absolute;line-height:1.25;white-space:normal;overflow-wrap:anywhere;${test ? 'outline:0.2mm dotted #c33;' : ''}}
.f-figures,.f-date{direction:ltr;text-align:left;font-variant-numeric:tabular-nums;font-weight:700}
.f i{display:block;font-style:normal;font-size:6.5pt;color:#c33}
</style></head><body><div class="cheque">${items}</div></body></html>`;
}
