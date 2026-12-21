// The office connector (owner, 21 December 2026: «check the files and make the required files without you signing in or
// me having to be on my pc … also works with any local [assistant]»): a small program any tool can run, with a connection
// key made in «فريق المكتب» ‹ «مفاتيح الربط». It reads the office folders through the office computer and makes or
// completes collection files from payment orders with the app's own rules (lib/order-import.ts), so a file made here is
// the same as one made in the app. Built with the site to «helper/mawatheeq-connector.mjs» (Node.js 18 or later).
//
//   node mawatheeq-connector.mjs whoami                  the key's name and what it may do
//   node mawatheeq-connector.mjs list <root> [folder]    a folder's files and folders (root: inbox, daily, cases, orders)
//   node mawatheeq-connector.mjs read <root> <path> <to> a file, saved to <to>
//   node mawatheeq-connector.mjs files                   the collection files: number, automatic numbers, debtor
//   node mawatheeq-connector.mjs save <order.json>       a collection file from an order read by the tool:
//                                                        {"source":"<the PDF's name>","client":"<client id, optional>",
//                                                         "read":{"orderAuto":"…","orderNumber":"…","company":"…", …}}
//   node mawatheeq-connector.mjs papers <folder> [--replace]  the documents bundle and the claim of each order in a delivery
//                                                        folder (under the payment orders) whose collection file is ready,
//                                                        saved in its «حافظة» and «صحيفة دعوى» folders (ones there kept,
//                                                        or made again over them with --replace)
//   node mawatheeq-connector.mjs serve                   the same as tools over standard input and output (MCP)
//
// The key comes from MAWATHEEQ_KEY, sent in the «x-mawatheeq-key» header (a tool that adds the header itself may leave it
// empty); the site from MAWATHEEQ_SITE (https://app.mawatheeq.net).
import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { orderSave } from '../../lib/order-import.ts';
import { blankDocument, type DocumentData } from '../../lib/document-fields.ts';
import type { CollectionData } from '../../lib/departments.ts';
const PAPER = { bundle: 'حافظة', claim: 'صحيفة دعوى' } as const;

const SITE = (process.env.MAWATHEEQ_SITE || 'https://app.mawatheeq.net').replace(/\/$/, '');
const KEY = process.env.MAWATHEEQ_KEY || '';
const ROOTS = ['inbox', 'daily', 'cases', 'orders'];
type Entry = { name: string; kind: 'file' | 'dir'; size: number; modified: number };
type SavedFile = { id: string; revision: number; archived: boolean; payload: Record<string, unknown>; updatedAt?: string };

let config: { supabaseUrl: string; supabasePublishableKey: string } | null = null;
async function call<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  config ??= await (await fetch(SITE + '/app-config.json')).json();
  const res = await fetch(`${config!.supabaseUrl}/rest/v1/rpc/mawatheeq_connect`, { method: 'POST',
    headers: { apikey: config!.supabasePublishableKey, Authorization: 'Bearer ' + config!.supabasePublishableKey, 'Content-Type': 'application/json',
      ...(KEY ? { 'x-mawatheeq-key': KEY } : {}) },
    body: JSON.stringify({ p_action: action, p_data: data }) });
  const text = await res.text(); let body: unknown = null; try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw new Error((body as { message?: string })?.message || `HTTP ${res.status}`);
  return body as T;
}
const files = <T>(callName: string, data: Record<string, unknown> = {}) => call<T>('files', { call: callName, data });
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

/** The office computer answering now, for the folder asked. */
async function bridge(root: string) {
  const { bridges } = await files<{ bridges: { id: string; name: string; online: boolean; roots: Record<string, { ok: boolean }> }[] }>('bridges');
  const on = bridges.find(b => b.online && b.roots?.[root]?.ok);
  if (!on) throw new Error(bridges.length ? 'جهاز المكتب غير متصل الآن، أو لا يصل إلى هذا المجلد.' : 'لا يوجد جهاز مكتب مربوط.');
  return on.id;
}
/** One question to the office computer, waited for, its answer put together. Asked again when the office is busy. */
async function ask(kind: 'list' | 'read' | 'write', root: string, path: string, depth = 1, extra: { to?: string; data?: string } = {}): Promise<{ bytes: Buffer; mime: string }> {
  if (!ROOTS.includes(root)) throw new Error('المجلد واحد من: ' + ROOTS.join('، '));
  const bridgeId = await bridge(root);
  let id = '';
  for (let tries = 0; !id; tries++) {
    try { ({ id } = await files<{ id: string }>('ask', { bridgeId, kind, root, path, depth, ...extra })); }
    catch (e) { if (!/ملفات كثيرة|انتظر/.test((e as Error).message) || tries > 120) throw e; await pause(10000); }
  }
  for (const start = Date.now(); ;) {
    const r = await files<{ status: string; chunks: number | null; mime: string | null; error: string | null }>('poll', { id });
    if (r.status === 'failed') throw new Error(r.error || 'تعذر الوصول إلى جهاز المكتب.');
    if (r.status === 'done') {
      const parts: Buffer[] = [];
      for (let n = 0; n < (r.chunks || 0); n++) parts.push(Buffer.from((await files<{ data: string }>('chunk', { id, n })).data, 'base64'));
      await files('finish', { id }).catch(() => {});
      return { bytes: Buffer.concat(parts), mime: r.mime || '' };
    }
    if (Date.now() - start > 16 * 60000) throw new Error('لم يُجب جهاز المكتب.');
    await pause(1500);
  }
}
async function list(root: string, folder = ''): Promise<Entry[]> {
  const { bytes, mime } = await ask('list', root, folder, 1);
  const tree = JSON.parse((mime.includes('gzip') ? gunzipSync(bytes) : bytes).toString('utf8')) as (Entry & { children?: unknown })[];
  return tree.map(({ children: _c, ...e }) => e);
}
async function read(root: string, path: string) { return (await ask('read', root, path, 0)).bytes; }
async function collectionFiles() { return call<{ files: SavedFile[]; clients: { id: string; name: string }[] }>('collections.files'); }
/** A collection file from an order: a new one, the existing one completed, or nothing to do (already complete). */
async function save(order: { source: string; client?: string; delivery?: string; read: Partial<DocumentData> }) {
  const { files: saved, clients } = await collectionFiles();
  const read = { ...blankDocument(), ...order.read } as DocumentData;
  const out = orderSave(read, String(order.source || ''), String(order.client || ''), saved, clients);
  if (!out) return { done: 'already', note: 'الملف موجود ومكتمل.' };
  const delivery = String(order.delivery || '');
  if (out.have) { await call('collections.save', { record: { id: out.have.id, revision: out.have.revision, payload: out.payload }, delivery }); return { done: 'completed', id: out.have.id }; }
  const id = crypto.randomUUID();
  await call('collections.save', { record: { id, revision: 0, payload: out.payload }, delivery });
  return { done: 'created', id };
}
/**
 * A delivery's papers, as «الحافظة والصحيفة» in the files page makes them: for each order in the folder whose collection
 * file is ready for that paper, the bundle and the claim, named «المدين - الرقم الآلي - حافظة», into the folder's «حافظة» and
 * «صحيفة دعوى» folders. A paper of that name already there is kept; a file not ready is said, with what it lacks.
 */
async function papers(folder: string, replace = false) {
  // The papers are filled as the browser fills them: its XML reader and writer, here from a small library, with the
  // «remove()» its nodes lack. Loaded only here (the built file carries them all).
  const { DOMParser: XmlParser, XMLSerializer: XmlWriter } = await import('@xmldom/xmldom');
  const g = globalThis as Record<string, unknown>;
  g.DOMParser ??= XmlParser; g.XMLSerializer ??= XmlWriter;
  let node = Object.getPrototypeOf(new XmlParser().parseFromString('<a/>', 'application/xml').documentElement);
  while (node && !Object.prototype.hasOwnProperty.call(node, 'removeChild')) node = Object.getPrototypeOf(node);
  if (node && !('remove' in node)) Object.defineProperty(node, 'remove', { configurable: true, writable: true, value(this: { parentNode: { removeChild(n: unknown): void } | null }) { this.parentNode?.removeChild(this); } });
  const [{ generateWord }, { missingDocumentFields }, { safeFileName }] = await Promise.all([
    import('../../lib/document-tools.ts'), import('../../lib/collection-documents.ts'), import('../../lib/word-preview.ts')]);
  folder = folder.replace(/^\/+|\/+$/g, '');
  if (!folder) throw new Error('اذكر مجلد التسليم.');
  const orders = new Set((await list('orders', folder)).filter(e => e.kind === 'file' && /\.pdf$/i.test(e.name)).map(e => e.name.replace(/\.pdf$/i, '')));
  const mine = (await collectionFiles()).files.filter(f => !f.archived && [f.payload.orderAuto, f.payload.fileAutoNumber].some(n => orders.has(String(n || ''))));
  const out = { saved: 0, kept: 0, waiting: [] as { file: string; paper: string; missing: string[] }[], failed: [] as { file: string; paper: string; reason: string }[] };
  const used = new Map<string, number>();
  for (const f of mine) for (const kind of ['bundle', 'claim'] as const) {
    const p = f.payload as unknown as CollectionData, who = String(p.defendant || '').trim() || String(p.code || '') || 'مستند';
    const number = String(p.fileAutoNumber || p.orderAuto || p.code || '').trim();
    const missing = missingDocumentFields(p, kind);
    if (missing.length) { out.waiting.push({ file: number || who, paper: PAPER[kind], missing }); continue; }
    try {
      const made = await call<{ data: CollectionData; templateVersion: string }>('collections.generate', { id: f.id, revision: f.revision, kind });
      if (made.templateVersion !== 'office-word-v1') throw new Error('إصدار القالب غير مدعوم.');
      const blob = await generateWord(kind, made.data as never);
      const base = safeFileName([who, number, PAPER[kind]].filter(Boolean).join(' - ')), n = (used.get(base) || 0) + 1; used.set(base, n);
      const name = (n > 1 ? `${base} (${n})` : base) + '.docx';
      const r = JSON.parse((await ask('write', 'orders', `${folder}/${PAPER[kind]}/${name}`, 0, { to: replace ? 'replace' : 'skip', data: Buffer.from(await blob.arrayBuffer()).toString('base64') })).bytes.toString('utf8')) as { written: boolean };
      if (r.written) out.saved++; else out.kept++;
    } catch (e) { out.failed.push({ file: number || who, paper: PAPER[kind], reason: (e as Error).message }); }
  }
  return { folder, orders: orders.size, files: mine.length, ...out };
}
const summary = (f: SavedFile) => ({ id: f.id, code: f.payload.code || '', orderAuto: f.payload.orderAuto || '', fileAutoNumber: f.payload.fileAutoNumber || '', defendant: f.payload.defendant || '', company: f.payload.company || '', archived: f.archived });

// ---- Tools over standard input and output (MCP), for assistants that use them ----
const TOOLS = [
  { name: 'whoami', description: 'The connection key and what it may do.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_folder', description: 'Files and folders in an office folder. root: inbox, daily, cases or orders; folder: a path inside it.', inputSchema: { type: 'object', properties: { root: { type: 'string' }, folder: { type: 'string' } }, required: ['root'] } },
  { name: 'read_file', description: 'An office file (a PDF or an image), given back to read.', inputSchema: { type: 'object', properties: { root: { type: 'string' }, path: { type: 'string' } }, required: ['root', 'path'] } },
  { name: 'collection_files', description: 'The collection files already made: their numbers, the payment orders\' automatic numbers, debtor and creditor.', inputSchema: { type: 'object', properties: {} } },
  { name: 'save_order_file', description: 'Makes a collection file from a payment order read from its PDF, or completes the existing one; never doubles a file. read: orderAuto, orderNumber, company, defendant, civilId, address, amount, account, demandDate, statementDate, receiptNumber, receiptFee, receiptDate, court (dates as YYYY-MM-DD). delivery: the order\'s folder under the payment orders.', inputSchema: { type: 'object', properties: { source: { type: 'string' }, client: { type: 'string' }, delivery: { type: 'string' }, read: { type: 'object' } }, required: ['source', 'read'] } },
  { name: 'make_papers', description: 'The documents bundle and the claim of every order in a delivery folder (under the payment orders) whose collection file is ready, saved in its «حافظة» and «صحيفة دعوى» folders; papers already there are kept.', inputSchema: { type: 'object', properties: { folder: { type: 'string' }, replace: { type: 'boolean', description: 'make again over papers already there' } }, required: ['folder'] } },
];
async function tool(name: string, a: Record<string, unknown>) {
  if (name === 'whoami') return [{ type: 'text', text: JSON.stringify(await call('whoami')) }];
  if (name === 'list_folder') return [{ type: 'text', text: JSON.stringify(await list(String(a.root), String(a.folder || ''))) }];
  if (name === 'read_file') {
    const path = String(a.path), bytes = await read(String(a.root), path), ext = path.toLowerCase().split('.').pop() || '';
    const mime = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : /jpe?g/.test(ext) ? 'image/jpeg' : 'application/octet-stream';
    return mime.startsWith('image/') ? [{ type: 'image', data: bytes.toString('base64'), mimeType: mime }]
      : [{ type: 'resource', resource: { uri: `office://${a.root}/${encodeURI(path)}`, mimeType: mime, blob: bytes.toString('base64') } }];
  }
  if (name === 'collection_files') return [{ type: 'text', text: JSON.stringify((await collectionFiles()).files.map(summary)) }];
  if (name === 'save_order_file') return [{ type: 'text', text: JSON.stringify(await save(a as { source: string; client?: string; delivery?: string; read: Partial<DocumentData> })) }];
  if (name === 'make_papers') return [{ type: 'text', text: JSON.stringify(await papers(String(a.folder || ''), a.replace === true)) }];
  throw new Error('أداة غير معروفة.');
}
function serve() {
  let buf = '';
  const send = (m: unknown) => process.stdout.write(JSON.stringify(m) + '\n');
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', chunk => {
    buf += chunk; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let m: { id?: number | string; method?: string; params?: { name?: string; arguments?: Record<string, unknown> } };
      try { m = JSON.parse(line); } catch { continue; }
      if (m.id === undefined) continue;
      if (m.method === 'initialize') send({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'mawatheeq-connector', version: '1.0.0' } } });
      else if (m.method === 'tools/list') send({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } });
      else if (m.method === 'tools/call') tool(String(m.params?.name), m.params?.arguments || {})
        .then(content => send({ jsonrpc: '2.0', id: m.id, result: { content } }), e => send({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: (e as Error).message }], isError: true } }));
      else send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'غير متاح' } });
    }
  });
}

const [cmd, ...args] = process.argv.slice(2);
const print = (v: unknown) => console.log(JSON.stringify(v, null, 1));
const main: Record<string, () => Promise<unknown>> = {
  whoami: async () => print(await call('whoami')),
  list: async () => print(await list(args[0], args[1] || '')),
  read: async () => { const b = await read(args[0], args[1]); writeFileSync(args[2], b); print({ saved: args[2], size: b.length }); },
  files: async () => print((await collectionFiles()).files.map(summary)),
  save: async () => print(await save(JSON.parse(readFileSync(args[0], 'utf8')))),
  papers: async () => print(await papers(args.find(a => !a.startsWith('--')) || '', args.includes('--replace'))),
  serve: async () => serve(),
};
if (cmd && main[cmd]) main[cmd]().catch(e => { console.error((e as Error).message); process.exit(1); });
else if (cmd !== undefined || process.argv[1]?.includes('mawatheeq-connector')) { console.error('Use: whoami | list <root> [folder] | read <root> <path> <to> | files | save <order.json> | papers <folder> [--replace] | serve'); if (cmd) process.exit(1); }
