// The office's «استمارة استشارة قانونية», filled from the register, and the consultations report, on its printed page.
import { formatDate } from './domain.ts';
import { QUARTERS, TARGET_DAYS, TARGET_RATE, timeLabel, type Consultation, type Report } from './consultations.ts';
import { printFooter, printPage } from './print.ts';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const day = (d: string | null) => d ? formatDate(d) : '';

export function consultationFormHtml(c: Consultation, printedAt: string): string {
  const people = [c.assignee, c.second_assignee].filter(Boolean).join(' – ');
  const lines: [string, string][] = [['اسم العميل', c.client_name], ['تاريخ ورود الاستشارة', day(c.received_on)], ['موضوع الاستشارة', c.subject], ['وردت إليكم من خلال', c.received_via], ['المكلف بالاستشارة', people],
    ['تاريخ الرد من المكلف بالاستشارة / من خلال', [day(c.assignee_replied_on), c.assignee_replied_via].filter(Boolean).join(' / ')], ['تاريخ الرد على العميل', day(c.client_replied_on)], ['تم الرد من خلال', c.client_replied_via], ['وقت الاستشارة', timeLabel(c)]];
  return printPage('استمارة استشارة قانونية' + (c.number ? ' ' + c.number : ''), `<style>.form-title{display:flex;align-items:center;justify-content:center;gap:16px;margin:30px 0 22px}.form-title h1{font-size:23px;text-decoration:underline;text-underline-offset:7px}.form-title b{border:2px solid #2a201b;border-radius:8px;min-width:74px;min-height:34px;padding:3px 10px;text-align:center;font-size:17px;box-sizing:border-box}
.form td,.form th{border-color:#6b5a50;padding:13px 12px;font-size:14.5px;line-height:1.8;height:34px;vertical-align:middle}.form th{background:none;width:32%;color:#2a201b}</style>
<div class="form-title"><h1>استمارة استشارة قانونية</h1><b>${c.number ?? ''}</b></div>
<table class="form">${lines.map(([k, v]) => `<tr><th>${esc(k)}:</th><td>${esc(v)}</td></tr>`).join('')}</table>${printFooter(printedAt)}`);
}

export const num = (n: number | null, unit = '') => n === null ? '—' : n.toLocaleString('en', { maximumFractionDigits: 1 }) + unit;
export function consultationReportHtml(r: Report, year: number, quarter: number, printedAt: string): string {
  const shown = r.quarters.map((q, i) => ({ ...q, i })).filter(q => !q.ahead);
  const bars = (title: string, rows: { label: string; value: number }[]) => { const max = Math.max(1, ...rows.map(x => x.value));
    return rows.length ? `<section class="box"><h2>${esc(title)}</h2>${rows.map(x => `<div class="b"><span>${esc(x.label)}</span><i><u style="width:${x.value / max * 100}%"></u></i><b>${x.value}</b></div>`).join('')}</section>` : ''; };
  const pairs = (list: [string, number, ...number[]][], n = 8) => list.filter(x => x[1]).slice(0, n).map(([label, value]) => ({ label, value }));
  const line = (label: string, f: (q: typeof shown[number]) => string) => `<tr><td>${label}</td>${shown.map(q => `<td>${f(q)}</td>`).join('')}</tr>`;
  const t = r.total;
  return printPage(`تقرير الاستشارات القانونية ${year}`, `<style>.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 22px}.box{break-inside:avoid}.b{display:grid;grid-template-columns:44% 1fr 26px;gap:8px;align-items:center;font-size:11px;padding:1px 0}.b span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.box h2{margin:11px 0 4px}.b i{height:9px;display:block}.b u{display:block;height:100%;background:#6e1f33;border-radius:3px 0 0 3px;text-decoration:none;min-width:2px}.b b{font-variant-numeric:tabular-nums}.box table td,.box table th{padding:3px 7px;font-size:11px}.box table th{white-space:nowrap;width:1%}.q td{padding:3.5px 7px}footer{margin-top:8px}.q td:not(:first-child),.q th:not(:first-child){text-align:center}</style>
<header><h1>تقرير الاستشارات القانونية – ${year}</h1><p>${esc(quarter ? QUARTERS[quarter - 1].join(' · ') : 'السنة كاملة')}</p></header>
<table class="list q"><thead><tr><th></th>${shown.map(q => `<th>${QUARTERS[q.i][0]}<br><small>${QUARTERS[q.i][1]}</small></th>`).join('')}</tr></thead><tbody>
${line('عدد الاستشارات', q => String(q.count))}${line('التغير عن الربع السابق', q => q.change === null ? '—' : `<bdi dir="ltr">${q.change > 0 ? '+' : ''}${q.change}%</bdi>`)}${line('الربع نفسه من العام الماضي', q => String(q.lastYear))}${line('عملاء مختلفون', q => String(q.clients))}${line('وسيط زمن الرد', q => num(q.median, ' يوم'))}${line('ردود خلال يومين', q => num(q.within, '%'))}${line('ما زالت مفتوحة', q => String(q.open))}</tbody></table>
<div class="grid">${bars(`الاستشارات الواردة شهرياً (${year})`, r.months.filter(m => m.value))}<div>${bars('أنواع الاستشارات', pairs(r.kinds))}<section class="box"><h2>المستهدف</h2><table><tr><th>وسيط زمن الرد</th><td>${num(t.median, ' يوم')} · المستهدف حتى يومين</td></tr><tr><th>ردود خلال يومين</th><td>${num(t.within, '%')} · المستهدف ${TARGET_RATE}% فأعلى</td></tr><tr><th>مفتوحة / متأخرة</th><td>${t.open} / ${t.late}</td></tr></table></section></div>${bars('المكلفون بالاستشارات', pairs(r.people, 10))}<div>${bars('أكثر العملاء طلباً', pairs(r.clients, 6))}${bars('وسيلة الورود', pairs(r.via, 4))}</div></div>
<p style="color:#76645a;font-size:10.5px">زمن الرد: الأيام من ورود الاستشارة إلى الرد على العميل، لما سُجل فيه التاريخان (${t.answered} من ${t.count}). الاستشارة المشتركة تُحسب لكل من شارك فيها. المتأخرة: مفتوحة بعد يوم متابعتها، أو بعد ${TARGET_DAYS} من أيام العمل إن لم يُحدد.</p>${printFooter(printedAt)}`);
}
