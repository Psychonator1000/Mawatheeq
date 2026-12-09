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
type ParaOpt = { jc?: 'center' | 'both' | 'right'; before?: number; after?: number; line?: number; end?: number; start?: number; keep?: boolean };
function para(runs: string, o: ParaOpt = {}): string {
  return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}<w:bidi/><w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 60}" w:line="${o.line ?? 276}" w:lineRule="auto"/>${o.start || o.end ? `<w:ind w:start="${o.start || 0}" w:end="${o.end || 0}"/>` : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${runs}</w:p>`;
}
const text = (t: string, o: RunOpt = {}, p: ParaOpt = {}) => para(run(t, o), p);
/** Several paragraphs from text typed with line breaks; an empty text leaves dotted lines to write on by hand. */
function lines(t: string, o: RunOpt = {}, p: ParaOpt = {}, empty = 0): string {
  const parts = String(t || '').split(/\r?\n/).map(s => s.trimEnd());
  if (!parts.some(s => s.trim())) return Array.from({ length: empty }, () => text('.'.repeat(64), {}, p)).join('');
  return parts.map(s => text(s, o, p)).join('');
}
const border = (val = 'single', sz = 8) => ['top', 'start', 'bottom', 'end'].map(s => `<w:${s} w:val="${val}" w:sz="${sz}" w:space="0" w:color="000000"/>`).join('');
const NONE = ['top', 'start', 'bottom', 'end'].map(s => `<w:${s} w:val="nil"/>`).join('');
type Cell = { w: number; body: string; box?: boolean; shade?: boolean; double?: boolean; span?: number; center?: boolean };
function table(widths: number[], rows: Cell[][], o: { outer?: string; inner?: boolean; jc?: 'center' } = {}): string {
  const total = widths.reduce((a, b) => a + b, 0);
  const tb = o.outer ? `<w:tblBorders>${o.outer}${o.inner ? '<w:insideH w:val="single" w:sz="8" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="8" w:space="0" w:color="000000"/>' : ''}</w:tblBorders>` : `<w:tblBorders>${NONE}</w:tblBorders>`;
  const tr = rows.map(cells => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.map(c => `<w:tc><w:tcPr><w:tcW w:w="${c.w}" w:type="dxa"/>${c.span && c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : ''}${c.box ? `<w:tcBorders>${border(c.double ? 'double' : 'single', c.double ? 4 : 8)}</w:tcBorders>` : ''}${c.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>' : ''}${c.center ? '<w:vAlign w:val="center"/>' : ''}</w:tcPr>${c.body || para('')}</w:tc>`).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${total}" w:type="dxa"/>${o.jc ? '<w:jc w:val="center"/>' : ''}${tb}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:start w:w="100" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:end w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tr}</w:tbl>`;
}
const gap = (after = 120) => para('', { after, line: 200 });
const named = (ps: Party[]) => ps.filter(p => p.name.trim() || p.role.trim());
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

function noteBody(f: PaperFields): string {
  const box = (label: string, value: string) => table([2700, WIDTH - 2700], [[{ w: 2700, body: text(label, { b: true, head: true, size: 30 }) }, { w: WIDTH - 2700, box: true, body: lines(value, {}, { after: 0 }, 1) }]]);
  const writeIn = (label: string, value = '') => table([2700, WIDTH - 2700], [[{ w: 2700, body: text(label, { b: true }) }, { w: WIDTH - 2700, body: lines(value, {}, { after: 0 }, 1) }]]);
  return [
    text('نوتة حضور عن يوم ' + (paperDate(f.sittingDate) || '.........'), { b: true, size: 36, head: true }, { jc: 'center', after: 160 }),
    table([1500, 5900, 2238], [...partyRows('الموكل', f.from), ...partyRows('الخصم', f.against)], { outer: border(), inner: true }),
    gap(), box('موضوع الدعوى:', f.subject || ''), gap(), box('قرار آخر جلسة:', f.lastDecision || ''), gap(80),
    text('الطلبات', { b: true, size: 40, head: true, u: 'double' }, { jc: 'center', after: 80 }),
    table([WIDTH], [[{ w: WIDTH, box: true, body: lines(f.requests || '', {}, { jc: 'both', after: 0 }, 3) }]]), gap(160),
    writeIn('ملاحظات الجلسة:', f.sessionNotes), writeIn('حضر من الخصوم:', f.opponentsPresent), writeIn('ملاحظات الإعلان:', f.noticeNotes),
    writeIn('ما قدم منا:', f.ourSubmissions), writeIn('ما قدم من الخصوم:', f.theirSubmissions),
    writeIn('القرار:', [f.decision, f.nextDate && 'الجلسة التالية: ' + paperDate(f.nextDate)].filter(Boolean).join(' — ')), gap(160),
    text('شكراً للزميل الحاضر أ/ ' + (f.attendedBy || '....................'), { b: true, size: 32, head: true }),
  ].join('');
}

function bundleBody(f: PaperFields): string {
  const rows = (f.rows || []).filter(r => r.subject.trim() || r.date.trim() || r.pages.trim());
  const head = (t: string) => ({ w: 0, shade: true, center: true, body: text(t, { b: true, size: 24 }, { jc: 'center', after: 0 }) });
  const widths = [1350, 1650, 5288, 1350];
  const inner = table([2000, 5200, 2238], [...partyRows('مقدمة من:', f.from, [2000, 5200, 2238]), ...partyRows('ضـــــد:', f.against, [2000, 5200, 2238])]);
  return [
    text(f.title || 'حافظة مستندات', { b: true, size: 40, head: true, u: 'single' }, { jc: 'center', after: 200 }),
    table([WIDTH], [[{ w: WIDTH, box: true, double: true, body: inner + text(refLine(f), { b: true, head: true }, { jc: 'center', after: 0 })
      + text('المحدد لنظرها جلسة ' + (paperDate(f.sittingDate) || '.........'), { b: true, head: true }, { jc: 'center', after: 40 }) }]]), gap(200),
    table(widths, [
      [head('رقم المستند'), head('تاريخ المستند'), head('موضوع المستند'), head('عدد الأوراق')].map((c, i) => ({ ...c, w: widths[i] })),
      ...(rows.length ? rows : [{ date: '', subject: '', pages: '' }]).map((r, i) => [
        { w: widths[0], center: true, body: text(String(i + 1), { b: true }, { jc: 'center', after: 0 }) },
        { w: widths[1], center: true, body: text(r.date ? paperDate(r.date) : '--', { b: true }, { jc: 'center', after: 0 }) },
        { w: widths[2], body: lines(r.subject, {}, { jc: 'both', after: 0 }) },
        { w: widths[3], center: true, body: text(r.pages || '', { b: true }, { jc: 'center', after: 0 }) }]),
    ], { outer: border('double', 4), inner: true }),
    text(f.pagesLine || pagesLine(rows), { b: true }, { before: 60 }),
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

/** The body of a paper's Word file. */
export function paperBodyXml(kind: PaperKind, f: PaperFields): string {
  return kind === 'note' ? noteBody(f) : kind === 'bundle' ? bundleBody(f) : kind === 'memo' ? memoBody(f) : statementBody(kind, f);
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
