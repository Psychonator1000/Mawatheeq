// The office connector (scripts/connector/mawatheeq-connector.ts) end to end, with synthetic data: a connection key, the
// database behind a stand-in for the server, and an office computer's files program with a folder of payment orders. It
// lists the folder, fetches a PDF, makes a collection file from an order with the app's rules (never twice), and does the
// same as tools over standard input and output.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createFilesServer } from '../public/helper/mawatheeq-files.mjs';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values('owner',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false,'المالك')");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
let queue = Promise.resolve();
const rpc = (name, args, headers) => (queue = queue.then(async () => {
  if (headers) await db.query("select set_config('request.headers', $1, false)", [JSON.stringify(headers)]);
  try { return (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result; }
  finally { if (headers) await db.query("select set_config('request.headers', '', false)"); }
})).then(x => x);
const owner = (await rpc('mawatheeq_local_login', ['owner', 'Synthetic-password-123'])).token;
await db.exec("reset role; insert into public.mawatheeq_settings(key,value) select 'connection_keys_owner',to_jsonb(id::text) from mawatheeq_private.accounts where username='owner'; set role anon");
const key = (await rpc('mawatheeq_connection_request', [owner, 'create', JSON.stringify({ name: 'مساعد المكتب', scopes: ['files.read', 'collections.write'] })])).key;
// The office computer: its files program with a folder of orders, answering through the database.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawatheeq-connector-'));
const roots = Object.fromEntries(['inbox', 'daily', 'cases', 'orders'].map(k => [k, fs.mkdirSync(path.join(tmp, k), { recursive: true }) || path.join(tmp, k)]));
fs.mkdirSync(path.join(roots.orders, 'زين'));
fs.writeFileSync(path.join(roots.orders, 'زين', '251234567.pdf'), '%PDF-1.4 order one');
fs.writeFileSync(path.join(roots.orders, 'زين', '251234568.pdf'), '%PDF-1.4 order two');
const made = await rpc('mawatheeq_files_request', [owner, 'create_bridge', JSON.stringify({ name: 'جهاز مكتب الكويت' })]);
const bridgeFetch = async (_u, init) => { const b = JSON.parse(init.body);
  try { return new Response(JSON.stringify(await rpc('mawatheeq_files_bridge', [b.p_key, b.p_action, JSON.stringify(b.p_data)]))); }
  catch (e) { return new Response(JSON.stringify({ message: e.message, code: e.code }), { status: 400 }); } };
const helper = createFilesServer({ configPath: path.join(tmp, 'c.json'), port: 0, fetchImpl: bridgeFetch, bridgeLoop: false });
const hp = await helper.listen();
const local = (method, url, body) => new Promise((res, rej) => { const r = http.request({ host: '127.0.0.1', port: hp, method, path: url, headers: { Host: `127.0.0.1:${hp}`, Origin: 'https://app.mawatheeq.net', 'Content-Type': 'application/json' } }, x => { const c = []; x.on('data', d => c.push(d)); x.on('end', () => res(JSON.parse(Buffer.concat(c).toString() || 'null'))); }); r.on('error', rej); r.end(JSON.stringify(body)); });
await local('PUT', '/roots', roots);
await local('PUT', '/bridge', { url: 'https://synthetic.supabase.co', apikey: 'sb_publishable_x', key: made.key, id: made.id });
const ticking = setInterval(() => { void helper.tick(); }, 150);
// The server, as the connector reaches it: the site's settings and the database's door, the key in a header.
const server = http.createServer(async (req, res) => {
  if (req.url === '/app-config.json') { res.end(JSON.stringify({ supabaseUrl: `http://127.0.0.1:${server.address().port}`, supabasePublishableKey: 'sb_publishable_x' })); return; }
  const c = []; for await (const d of req) c.push(d); const b = JSON.parse(Buffer.concat(c).toString() || '{}');
  try { const out = await rpc('mawatheeq_connect', [b.p_action, JSON.stringify(b.p_data || {}), null], { 'x-mawatheeq-key': req.headers['x-mawatheeq-key'] || '' }); res.end(JSON.stringify(out)); }
  catch (e) { res.statusCode = 400; res.end(JSON.stringify({ message: e.message, code: e.code })); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const env = { ...process.env, MAWATHEEQ_SITE: `http://127.0.0.1:${server.address().port}`, MAWATHEEQ_KEY: key };
const run = (...args) => new Promise((resolve) => { const p = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/connector/mawatheeq-connector.ts', ...args], { env }); let out = '', err = '';
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('close', code => resolve({ code, out, err })); });
try {
  let r = await run('whoami'); assert.equal(r.code, 0, r.err); assert.equal(JSON.parse(r.out).name, 'مساعد المكتب');
  r = await run('list', 'orders', 'زين'); assert.equal(r.code, 0, r.err);
  assert.deepEqual(JSON.parse(r.out).map(e => e.name).sort(), ['251234567.pdf', '251234568.pdf']);
  const to = path.join(tmp, 'got.pdf'); r = await run('read', 'orders', 'زين/251234567.pdf', to); assert.equal(r.code, 0, r.err);
  assert.equal(fs.readFileSync(to, 'utf8'), '%PDF-1.4 order one', 'The PDF itself, from the office computer');
  const order = path.join(tmp, 'order.json');
  fs.writeFileSync(order, JSON.stringify({ source: '251234567.pdf', read: { orderAuto: '251234567', orderNumber: '1234/2026', company: 'شركة الاتصالات المتنقلة', defendant: 'مدين تجريبي', civilId: '290010112345', amount: '120.500', receiptFee: '5' } }));
  r = await run('save', order); assert.equal(r.code, 0, r.err); assert.equal(JSON.parse(r.out).done, 'created');
  r = await run('save', order); assert.equal(JSON.parse(r.out).done, 'already', 'Never twice');
  r = await run('files'); const list = JSON.parse(r.out);
  assert.equal(list.length, 1); assert.deepEqual([list[0].orderAuto, list[0].defendant], ['251234567', 'مدين تجريبي']);
  await db.exec('reset role');
  const p = (await db.query("select payload from mawatheeq_private.department_records where workspace='collections'")).rows[0].payload;
  await db.exec('set role anon');
  assert.equal(p.amountWords !== '', true, 'The amount in words, as the app writes it'); assert.ok(Array.isArray(p.evidence) && p.evidence.length > 0, 'The bundle\'s documents listed');
  assert.match(p.notes, /بمفتاح الربط «مساعد المكتب» بطلب من المالك/);
  // The same as tools (MCP), for assistants that use them.
  const mcp = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', 'scripts/connector/mawatheeq-connector.ts', 'serve'], { env });
  const answers = new Map(); let buf = '';
  mcp.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); answers.set(m.id, m); } });
  const ask = (id, method, params) => { mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); return new Promise(res => { const t = setInterval(() => { if (answers.has(id)) { clearInterval(t); res(answers.get(id)); } }, 50); }); };
  assert.equal((await ask(1, 'initialize', {})).result.serverInfo.name, 'mawatheeq-connector');
  assert.deepEqual((await ask(2, 'tools/list', {})).result.tools.map(t => t.name), ['whoami', 'list_folder', 'read_file', 'collection_files', 'save_order_file', 'make_papers']);
  const listed = await ask(3, 'tools/call', { name: 'list_folder', arguments: { root: 'orders', folder: 'زين' } });
  assert.equal(JSON.parse(listed.result.content[0].text).length, 2);
  const pdf = await ask(4, 'tools/call', { name: 'read_file', arguments: { root: 'orders', path: 'زين/251234568.pdf' } });
  assert.equal(Buffer.from(pdf.result.content[0].resource.blob, 'base64').toString(), '%PDF-1.4 order two');
  assert.equal(pdf.result.content[0].resource.mimeType, 'application/pdf');
  mcp.kill();
  // A key switched off stops the connector at once.
  const id = (await rpc('mawatheeq_connection_request', [owner, 'list', '{}']))[0].id;
  await rpc('mawatheeq_connection_request', [owner, 'revoke', JSON.stringify({ id })]);
  r = await run('whoami'); assert.equal(r.code, 1); assert.match(r.err, /أُوقف/);
  // Built with the site into one file that needs nothing but Node.js.
  const built = path.join(tmp, 'mawatheeq-connector.mjs');
  const b = spawnSync('node_modules/.bin/esbuild', ['scripts/connector/mawatheeq-connector.ts', '--bundle', '--platform=node', '--format=esm', '--target=node18', '--define:process.env.NEXT_PUBLIC_DATA_BACKEND="supabase"', '--outfile=' + built, '--log-level=error']);
  assert.equal(b.status, 0, String(b.stderr)); assert.ok(!/from ['"]\.\.?\//.test(fs.readFileSync(built, 'utf8')), 'No files of its own to bring');
  // The claim's company numbers: printed when given, one of them alone, and no line of dots when neither is.
  const words = path.join(tmp, 'words.mjs');
  const w = spawnSync('node_modules/.bin/esbuild', ['--bundle', '--platform=node', '--format=esm', '--define:process.env.NEXT_PUBLIC_DATA_BACKEND="supabase"', '--outfile=' + words, '--log-level=error', '--loader=ts'], { input: `
   import { DOMParser, XMLSerializer } from '@xmldom/xmldom'; import PizZip from 'pizzip'; import { generateWord } from './lib/document-tools.ts'; import { blankDocument } from './lib/document-fields.ts';
   let node = Object.getPrototypeOf(new DOMParser().parseFromString('<a/>', 'application/xml').documentElement); while (node && !Object.prototype.hasOwnProperty.call(node, 'removeChild')) node = Object.getPrototypeOf(node);
   if (!('remove' in node)) node.remove = function () { this.parentNode?.removeChild(this); };
   Object.assign(globalThis, { DOMParser, XMLSerializer }); const out = [];
   for (const extra of [{}, { companyCivil: '0', companyRegister: '73211' }, { companyCivil: '2875059', companyRegister: '329673' }]) {
    const b = await generateWord('claim', { ...blankDocument(), company: 'شركة', defendant: 'محمد', defendantGender: 'm', ...extra } as never);
    out.push(new PizZip(await b.arrayBuffer()).file('word/document.xml')!.asText().replace(/<\\/w:p>/g, '\\n').replace(/<[^>]*>/g, '').split('\\n').filter(l => /للجهة|السجل/.test(l)).map(l => l.replace(/\\s+/g, ' ').trim()));
   } console.log(JSON.stringify(out));` });
  assert.equal(w.status, 0, String(w.stderr));
  assert.deepEqual(JSON.parse(String(spawnSync('node', [words]).stdout)), [[], ['رقم السجل التجاري: 73211'], ['الرقم المدني للجهة: 2875059 رقم السجل التجاري: 329673']]);
} finally { clearInterval(ticking); helper.stop(); helper.server.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); await db.close(); }
console.log('Passed connector: with a connection key, it lists an office folder and fetches a PDF through the office computer, makes a collection file from an order with the app\'s rules (amount in words, the bundle\'s documents, who asked) and never twice, does the same as tools (MCP), stops when the key is switched off, and builds into one file.');
