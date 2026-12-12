// The case papers as Word files in the office's own layout (from its scanned papers, 9 December 2026): the office's
// bundle template gives the page, fonts and letterhead margins, and the body is written here for each kind of paper.
// Pure string work: runs in the browser and in Node tests alike.
import { type PaperFields, type PaperKind, type Party, pagesLine, paperDate, refLine } from './papers.ts';

type Zip = { file(name: string): { asText(): string } | null; file(name: string, data: string): unknown; generate(o: { type: 'uint8array'; compression?: string }): Uint8Array };
type ZipConstructor = new (data: string, options?: { base64: boolean }) => Zip;

const FONT = 'Sakkal Majalla', HEAD = 'PT Bold Heading';
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Characters Word refuses in its XML.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
type RunOpt = { b?: boolean; size?: number; u?: 'single' | 'double'; head?: boolean };
function run(text: string, o: RunOpt = {}): string {
  const font = o.head ? HEAD : FONT, size = o.size || 30;
  return `<w:r><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${font}"/>${o.b ? '<w:b/><w:bCs/>' : ''}${o.u ? `<w:u w:val="${o.u}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:rtl/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}
type ParaOpt = { jc?: 'center' | 'both' | 'right'; before?: number; after?: number; line?: number; end?: number; start?: number; keep?: boolean; newPage?: boolean; rule?: boolean };
function para(runs: string, o: ParaOpt = {}): string {
  return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.newPage ? '<w:pageBreakBefore/>' : ''}${o.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="000000"/></w:pBdr>' : ''}<w:bidi/><w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 60}" w:line="${o.line ?? 276}" w:lineRule="auto"/>${o.start || o.end ? `<w:ind w:start="${o.start || 0}" w:end="${o.end || 0}"/>` : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${runs}</w:p>`;
}
const text = (t: string, o: RunOpt = {}, p: ParaOpt = {}) => para(run(t, o), p);
/** Several paragraphs from text typed with line breaks; an empty text leaves dotted lines to write on by hand. */
function lines(t: string, o: RunOpt = {}, p: ParaOpt = {}, empty = 0): string {
  const parts = String(t || '').split(/\r?\n/).map(s => s.trimEnd());
  if (!parts.some(s => s.trim())) return Array.from({ length: empty }, () => text('.'.repeat(64), {}, p)).join('');
  return parts.map(s => text(s, o, p)).join('');
}
const border = (val = 'single', sz = 8) => ['top', 'start', 'bottom', 'end'].map(s => `<w:${s} w:val="${val}" w:sz="${sz}" w:space="0" w:color="000000"/>`).join('');
// Word wants every table cell to end with a paragraph; after a table inside a cell, a hairline one.
const TAIL = '<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>';
const cellBody = (b: string) => !b ? para('') : b.endsWith('</w:tbl>') ? b + TAIL : b;
type Side = 'top' | 'start' | 'bottom' | 'end';
type Cell = { w: number; body: string; box?: boolean; shade?: boolean; double?: boolean; span?: number; center?: boolean; sides?: Partial<Record<Side, string>> };
type TableOpt = { outer?: string; inner?: boolean; insideH?: boolean; jc?: 'center'; spacing?: number; cellMar?: number; shadow?: boolean };
const sideXml = (sides: Partial<Record<Side, string>>) => (['top', 'start', 'bottom', 'end'] as Side[]).filter(k => sides[k])
  .map(k => `<w:${k} w:val="${sides[k]}" w:sz="${sides[k] === 'double' ? 4 : 8}" w:space="0" w:color="000000"/>`).join('');
function table(widths: number[], rows: Cell[][], o: TableOpt = {}): string {
  const total = widths.reduce((a, b) => a + b, 0), H = '<w:insideH w:val="single" w:sz="8" w:space="0" w:color="000000"/>';
  const outer = o.outer && o.shadow ? o.outer.replace(/(<w:(bottom|end)\b[^>]*?)\/>/g, '$1 w:shadow="1"/>') : o.outer;
  const tb = outer ? `<w:tblBorders>${outer}${o.inner || o.insideH ? H : ''}${o.inner ? '<w:insideV w:val="single" w:sz="8" w:space="0" w:color="000000"/>' : ''}</w:tblBorders>` : '';
  const mar = o.cellMar ?? 100;
  const tr = rows.map(cells => `<w:tr><w:trPr><w:cantSplit/>${o.spacing ? `<w:tblCellSpacing w:w="${o.spacing}" w:type="dxa"/>` : ''}</w:trPr>${cells.map(c => `<w:tc><w:tcPr><w:tcW w:w="${c.w}" w:type="dxa"/>${c.span && c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : ''}${c.box ? `<w:tcBorders>${border(c.double ? 'double' : 'single', c.double ? 4 : 8)}</w:tcBorders>` : c.sides ? `<w:tcBorders>${sideXml(c.sides)}</w:tcBorders>` : ''}${c.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>' : ''}${c.center ? '<w:vAlign w:val="center"/>' : ''}</w:tcPr>${cellBody(c.body)}</w:tc>`).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${total}" w:type="dxa"/>${o.jc ? '<w:jc w:val="center"/>' : ''}${o.spacing ? `<w:tblCellSpacing w:w="${o.spacing}" w:type="dxa"/>` : ''}${tb}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:start w:w="${mar}" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:end w:w="${mar}" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tr}</w:tbl>`;
}
const gap = (after = 120) => para('', { after, line: 200 });
const named = (ps: Party[]) => (ps || []).filter(p => p.name.trim() || p.role.trim());
/** «السادة/» for a company or several people, «السيد/» otherwise, unless the name already says it. */
function honorific(ps: Party[]): string {
  const names = named(ps).map(p => p.name.trim());
  if (names.some(n => /^(السيد|السيدة|السادة)\s*\//.test(n))) return '';
  return names.length > 1 || names.some(n => /شركة|مؤسسة|بنك|وزارة|هيئة|ورثة/.test(n)) ? 'السادة/ ' : 'السيد/ ';
}
const roles = (ps: Party[]) => [...new Set(named(ps).map(p => p.role.trim()).filter(Boolean))].join(' – ');
const signature = (f: PaperFields) => text(f.signRole || 'وكيل الموكل', { b: true }, { jc: 'right', end: 900, before: 240, after: 0, keep: true }) + text(f.signer || '', { b: true }, { jc: 'right', end: 600 });
const WIDTH = 9638; // A4 between 2 cm margins.
/** Names with their roles in two columns, one line each. */
function partyRows(label: string, ps: Party[], widths = [1500, 5900, 2238]): Cell[][] {
  const list = named(ps).length ? named(ps) : [{ name: '', role: '' }];
  return [[{ w: widths[0], body: text(label, { b: true, head: true, size: 30 }) },
    { w: widths[1], body: list.map(p => text(p.name || '.'.repeat(60))).join('') },
    { w: widths[2], body: list.map(p => text(p.role || '')).join('') }]];
}

// The note as the office's scans have it (note of 19/1/2026 and 2/2/2026): one box for the parties, the label column
// ruled off, each party on its line with its role at the far side; the subject and the last decision each in a full-width
// box with the label inside; «الطلبات» boxed with its heading in a small box of its own; then the lines filled after the
// sitting, label and text on one line, nothing printed where nothing was written.
function noteBody(f: PaperFields): string {
  const LABEL = 1700, REST = WIDTH - LABEL;
  const partyBlock = (label: string, ps: Party[]) => {
    const list = named(ps).length ? named(ps) : [{ name: '', role: '' }];
    const inner = table([REST - 2600, 2600], list.map(p => [
      { w: REST - 2600, body: text(p.name || ' ', {}, { before: 40, after: 40 }) },
      { w: 2600, body: text(p.role || ' ', {}, { after: 40 }) }]), { cellMar: 140 });
    return [{ w: LABEL, sides: { end: 'single' }, body: text(label, { b: true, head: true, size: 30 }, { before: 40, after: 0 }) }, { w: REST, body: inner }];
  };
  const box = (label: string, value: string, below = false) => table([WIDTH], [[{ w: WIDTH, body: below
    ? text(label, { b: true, head: true, size: 30 }, { after: 0 }) + lines(value, {}, { jc: 'center', after: 60 }, 1)
    : table([2700, WIDTH - 2900], [[{ w: 2700, body: text(label, { b: true, head: true, size: 30 }, { before: 80, after: 80 }) },
      { w: WIDTH - 2900, center: true, body: lines(value || ' ', {}, { jc: 'center', before: 80, after: 80 }) }]], { cellMar: 0 }) }]], { outer: border(), shadow: true });
  const writeIn = (label: string, value = '') => {
    const [first, ...rest] = String(value || '').split(/\r?\n/);
    return para(run(label + ' ', { b: true, size: 30 }) + run(first.trim()), { after: 0, line: 360 })
      + rest.filter(r => r.trim()).map(r => text(r, {}, { start: 2100, after: 0, line: 360 })).join('');
  };
  const heading = table([2600], [[{ w: 2600, body: text('الطلبــــات', { b: true, head: true, size: 40 }, { jc: 'center', after: 0 }) }]], { outer: border('single', 12), jc: 'center' });
  return [
    text('نوتة حضور عن يوم ' + (paperDate(f.sittingDate) || '.........'), { b: true, size: 32, head: true }, { jc: 'center', after: 60 }),
    table([LABEL, REST], [partyBlock('المـوكـــل', f.from), partyBlock('الخصـــم', f.against)], { outer: border(), insideH: true }),
    gap(140), box('موضوع الدعوى:', f.subject || ''), gap(140), box('قرار آخر جلسة:', f.lastDecision || '', !!(f.lastDecision || '').trim() && (f.lastDecision || '').length > 40),
    gap(140),
    table([WIDTH], [[{ w: WIDTH, body: heading + lines(f.requests || '', {}, { jc: 'both', after: 0, line: 312 }, 0) + (f.requests?.trim() ? '' : para('') + para('')) }]], { outer: border() }),
    gap(240),
    writeIn('ملاحظات الجلسة:', f.sessionNotes), writeIn('حضر من الخصوم:', f.opponentsPresent), writeIn('ملاحظات الإعـــلان:', f.noticeNotes),
    writeIn('ما قـــدم منـــا:', f.ourSubmissions), writeIn('ما قدم من الخصوم:', f.theirSubmissions),
    writeIn('القــــــــرار:', [f.decision, f.nextDate && 'الجلسة التالية: ' + paperDate(f.nextDate)].filter(Boolean).join(' — ')), gap(240),
    para(run('شكراً للزميل الحاضر أ/ ', { b: true, size: 32, head: true }) + (f.attendedBy ? run(' ' + f.attendedBy + ' ', { u: 'single' }) : run('_'.repeat(28)))),
    noteBack(),
  ].join('');
}

// The back of the note as the office's scans have it (notes of 13/9, 27/9 and 15/11/2023): the same checklist every time,
// for the court clerk, the lawyer in charge of the file and the advisor in charge of it, each part ruled off from the next.
function noteBack(): string {
  const BOX = '\u2610', S = 28, dots = (n: number) => '.'.repeat(n);
  const head = (t: string, o: ParaOpt = {}) => text(t, { b: true, size: S }, { before: 240, after: 120, ...o });
  const item = (t: string, box = true, o: ParaOpt = {}) => para(run((box ? BOX + '  ' : '      ') + t, { size: S }), { start: 400, after: 40, line: 360, ...o });
  const rule = para('', { rule: true, after: 120, line: 240, end: 0 });
  return [
    para('', { newPage: true, after: 0 }),
    head('الزميل إداري المحكمة، فضلا التثبت من التالي:', { before: 600 }),
    item('1- تعلية الملف بما تم في الجلسة.'), item('2- ترحيل العمل الإداري المطلوب.'), item('3- إحالة الملف إلى سكرتارية المكتب.'),
    rule,
    head('الأستاذ الزميل المحامي مسئول الملف، فضلا التثبت من التالي:'),
    item('1. مراجعة النوتة الخاصة في الجلسة والتثبت من مطابقتها لما تم في الجلسة.'),
    item('2. مراجعة تعلية إداري المحكمة في نهاية الملف.'),
    item('3. التثبت من صحة قرار الجلسة حسب بوابة العدل وبرنامج المتابعة والمسجل على الملف.', false),
    item('4- الأعمال الإدارية المطلوبة: ' + dots(45)),
    item('5- التثبت من تسجيل الأعمال على البرنامج من قبل إداري المحكمة:'),
    item(BOX + '  تم التسجيل        /        ' + BOX + '  لم يتم التسجيل ويحال للإداريين.', false, { start: 900 }),
    rule,
    head('الأستاذ المستشار مسئول الملف، فضلا الإفادة بالتالي:'),
    para(run('يحال الملف إلى:   ', { size: S }) + run([BOX + ' الإداريين', BOX + ' الملفات', BOX + ' التنفيذ', BOX + ' الحفظ', BOX + ' آخر: ' + dots(10)].join('   '), { size: S }), { after: 40, line: 360 }),
    text('وذلك لإجراء التالي: ' + dots(70), { size: S }, { after: 40, line: 360 }),
    text(dots(95), { size: S }, { after: 40, line: 360 }), text(dots(95), { size: S }, { after: 40, line: 360 }),
  ].join('');
}

// The bundle as the office's scans have it (bundle of 14/4/2026): the parties and the case in one double box, then the
// documents with every cell boxed on its own in double lines and the headings shaded.
function bundleBody(f: PaperFields): string {
  const rows = (f.rows || []).filter(r => r.subject.trim() || r.date.trim() || r.pages.trim());
  const widths = [1150, 1700, 5638, 1150];
  const cell = (w: number, body: string, o: Partial<Cell> = {}) => ({ w, body, sides: { top: 'double', start: 'double', bottom: 'double', end: 'double' }, ...o });
  const head = (t: string, w: number) => cell(w, text(t, { b: true, head: true, size: 26 }, { jc: 'center', after: 0, line: 240 }), { shade: true, center: true });
  const inner = table([2000, 5200, 2238], [...partyRows('مقـــدمة من:', f.from, [2000, 5200, 2238]), ...partyRows('ضـــــــد:', f.against, [2000, 5200, 2238])], { cellMar: 0 });
  return [
    text(f.title || 'حافظة مستندات', { b: true, size: 40, head: true, u: 'single' }, { jc: 'center', after: 160 }),
    table([WIDTH], [[{ w: WIDTH, body: inner + text('مقدمة ' + refLine(f), { b: true, head: true }, { jc: 'center', after: 0 })
      + text('المحدد لنظرها جلسة ' + (paperDate(f.sittingDate) || '.........'), { b: true, head: true }, { jc: 'center', after: 40 }) }]], { outer: border('thinThickSmallGap', 18) }), gap(160),
    table(widths, [
      [head('رقم المستند', widths[0]), head('تاريخ المستند', widths[1]), head('موضوع المستند', widths[2]), head('عدد الأوراق', widths[3])],
      ...(rows.length ? rows : [{ date: '', subject: '', pages: '' }]).map((r, i) => [
        cell(widths[0], text(String(i + 1), { b: true }, { jc: 'center', after: 0 }), { center: true }),
        cell(widths[1], text(r.date ? paperDate(r.date) : '--', { b: true }, { jc: 'center', after: 0 }), { center: true }),
        cell(widths[2], lines(r.subject || ' ', {}, { jc: 'both', after: 0 })),
        cell(widths[3], text(r.pages || '', { b: true }, { jc: 'center', after: 0 }), { center: true })]),
    ], { outer: border('double', 4), spacing: 20 }),
    text(f.pagesLine || pagesLine(rows), { b: true, head: true }, { before: 60 }),
    signature(f),
  ].join('');
}

function sectionsBody(f: PaperFields): string {
  return (f.sections || []).filter(s => s.heading.trim() || s.text.trim()).map(s =>
    (s.heading.trim() ? text(s.heading, { b: true, size: 32, head: true, u: 'single' }, { jc: 'center', before: 120, after: 80, keep: true }) : '')
    + lines(s.text, {}, { jc: 'both', after: 60, line: 300 })).join('');
}

function memoBody(f: PaperFields): string {
  const who = (ps: Party[]) => {
    const list = named(ps), h = honorific(ps);
    return list.map((p, i) => text((i === 0 ? h : '') + p.name, { b: true }, { jc: 'center', after: 0 })).join('')
      + (roles(ps) ? text('(' + roles(ps) + ')', { b: true }, { jc: 'center', after: 0 }) : '');
  };
  return [
    text(f.title || 'مذكرة بدفاع', { b: true, size: 44, head: true }, { jc: 'center', after: 360 }),
    who(f.from), gap(240),
    text('ضـــد', { b: true, size: 36, head: true, u: 'single' }, { jc: 'center', after: 240 }),
    who(f.against), gap(240),
    text(refLine(f), { b: true, size: 32, head: true }, { jc: 'center', after: 0 }),
    text('المحدد لنظرها جلسة ' + (paperDate(f.sittingDate) || '.........'), { b: true, size: 30 }, { jc: 'center', after: 240 }),
    sectionsBody(f),
    f.closing?.trim() ? text('بناءً عليه', { b: true, size: 32, head: true, u: 'single' }, { jc: 'center', before: 120, after: 80, keep: true }) + lines(f.closing, {}, { jc: 'both', line: 300 }) : '',
    signature(f),
  ].join('');
}

/** The summons sentence of a statement, before its requests. */
export function summonsLine(court: string): string {
  return `أنا مندوب الإعلان سالف الذكر قد انتقلت في التاريخ أعلاه إلى محل المعلن إليهم وسلمتهم صورة من هذه الصحيفة للعلم بما جاء بها وكلفتهم الحضور أمام ${court ? 'محكمة ' + court.replace(/^محكمة\s+/, '') : 'المحكمة'} بجلستها التي ستنعقد علناً في يوم ............ الموافق ............ الساعة الثامنة والنصف صباحاً وما بعدها لسماع الحكم:`;
}
function statementBody(kind: PaperKind, f: PaperFields): string {
  const asker = named(f.from), served = named(f.against);
  const office = 'ومحله المختار مكتب مواثيق للاستشارات القانونية وأعمال المحاماة، الكائن في: الصالحية، برج القبلة سكوير، الدور (24)';
  const signBox = text(f.signRole || 'وكيل الطالب', { b: true }, { jc: 'center', after: 0 }) + text(f.signer || '', { b: true }, { jc: 'center', after: 0 })
    + text('دستورية وتمييز', { b: true }, { jc: 'center', after: 0 }) + text('رقم القيد/ 2276', { b: true }, { jc: 'center', after: 0 });
  return [
    table([4600, WIDTH - 4600], [[{ w: 4600, box: true, body: text('المـوضــوع', { b: true, head: true, u: 'single' }, { jc: 'center', after: 0 }) + lines(f.subject || '', { b: true }, { jc: 'center', after: 0 }, 1) }, { w: WIDTH - 4600, body: '' }]]),
    text(f.title || '', { b: true, size: 44, head: true, u: 'single' }, { jc: 'center', before: 120, after: 160 }),
    text('إنه في يوم: ................ الموافق: ................ الساعة: ................', { b: true }, { after: 120 }),
    table([6800, 2838], [[
      { w: 6800, body: text('بناءً على طلب ' + honorific(f.from) + asker.map(p => p.name + (p.role ? ' (' + p.role + ')' : '')).join('، '), { b: true }, { after: 0 })
        + lines(f.fromDetails || '', {}, { after: 0 }) + text(office, {}, { after: 0 }) },
      { w: 2838, box: true, center: true, body: signBox }]]),
    text('أنا .......................... مندوب الإعلان بوزارة العدل قد انتقلت في التاريخ أعلاه وأعلنت:', { b: true }, { before: 120 }),
    served.map((p, i) => text((served.length > 1 ? (i + 1) + '- ' : '') + honorific([p]) + p.name + (p.role ? ' (' + p.role + ')' : ''), { b: true }, { after: 0 })).join(''),
    lines(f.againstDetails || '', {}, { after: 0 }),
    text('مخاطباً مع/ ....................................', {}, { before: 60 }),
    text(served.length > 1 ? 'وأعلنتهم بالآتي' : 'وأعلنته بالآتي', { b: true, size: 32, head: true, u: 'single' }, { jc: 'center', before: 120 }),
    sectionsBody(f),
    text('بناءً عليه', { b: true, size: 32, head: true, u: 'single' }, { jc: 'center', before: 120, after: 80, keep: true }),
    lines(f.closing?.trim() ? f.closing : summonsLine(f.hearingCourt || ''), {}, { jc: 'both', line: 300 }),
    text('ولأجل العلم،،،', { b: true }, { jc: 'right', end: 900, before: 120 }),
  ].join('');
}

// A contract: its title, the date line, the two parties each with what they are called in it, the clauses one under the
// other, and the two signatures side by side.
function contractBody(f: PaperFields): string {
  const party = (n: string, ps: Party[], called: string) => named(ps).map((p, i) => text((i === 0 ? n + ': ' : '') + p.name + (p.role ? ' (' + p.role + ')' : ''), { b: true }, { after: 0 })).join('')
    + text('ويُشار إليه في هذا العقد بـ«' + called + '»', {}, { after: 120 });
  const sign = (t: string, ps: Party[]) => text(t, { b: true, head: true, u: 'single' }, { jc: 'center', after: 120 }) + text(named(ps).map(p => p.name).join('، ') || '..........................', { b: true }, { jc: 'center', after: 240 })
    + text('التوقيع: ..........................', {}, { jc: 'center', after: 0 });
  return [
    text(f.title || 'عقد', { b: true, size: 44, head: true, u: 'single' }, { jc: 'center', after: 240 }),
    text('إنه في يوم: ................ الموافق: ................ تحرر هذا العقد بين كل من:', { b: true }, { after: 160 }),
    party('أولاً', f.from, 'الطرف الأول'), party('ثانياً', f.against, 'الطرف الثاني'),
    sectionsBody(f),
    f.closing?.trim() ? text('أحكام ختامية', { b: true, size: 32, head: true, u: 'single' }, { jc: 'center', before: 120, after: 80, keep: true }) + lines(f.closing, {}, { jc: 'both', line: 300 }) : '',
    gap(360),
    table([WIDTH / 2, WIDTH / 2], [[{ w: WIDTH / 2, body: sign('الطرف الأول', f.from) }, { w: WIDTH / 2, body: sign('الطرف الثاني', f.against) }]]),
  ].join('');
}

/** The body of a paper's Word file. */
export function paperBodyXml(kind: PaperKind, f: PaperFields): string {
  return kind === 'note' ? noteBody(f) : kind === 'bundle' ? bundleBody(f) : kind === 'memo' ? memoBody(f) : kind === 'contract' ? contractBody(f) : statementBody(kind, f);
}

/** The paper as a Word file, on the office template's page: its letterhead margins, header and footer. */
export function paperDocx(PizZip: ZipConstructor, templateBase64: string, kind: PaperKind, f: PaperFields): Uint8Array {
  const zip = new PizZip(templateBase64, { base64: true });
  const xml = zip.file('word/document.xml')!.asText();
  const body = xml.match(/<w:body>([\s\S]*)<\/w:body>/);
  if (!body) throw new Error('قالب Word غير صالح.');
  const at = body[1].lastIndexOf('<w:sectPr');
  // The letterhead's top stays; the sides get the 2 cm the scanned papers have.
  const sect = (at >= 0 ? body[1].slice(at) : '').replace(/<w:pgMar\b[^>]*\/>/, m => m.replace(/w:right="\d+"/, 'w:right="1134"').replace(/w:left="\d+"/, 'w:left="1134"'));
  zip.file('word/document.xml', xml.replace(body[0], () => `<w:body>${paperBodyXml(kind, f)}${para('')}${sect}</w:body>`));
  return zip.generate({ type: 'uint8array', compression: 'DEFLATE' });
}
