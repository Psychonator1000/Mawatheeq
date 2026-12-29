// «الملفات» from another branch (owner, 15 November 2026: «see the files and download them here from egypt»), end to
// end with synthetic folders and data: an in-memory database with every migration, the office computer's «برنامج
// الملفات» (public/helper/mawatheeq-files.mjs) talking to it with its own key, and the app's remote way in
// (lib/file-room.ts remoteStore) as a colleague elsewhere uses it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createFilesServer, CHUNK, VERSION } from '../public/helper/mawatheeq-files.mjs';
import { WAFI_DIR, remoteStore, filesIn, folderSummaries, dailyCounts, autoDaily, dayParts, findOrderPdfs, endsWithCode, keptCopy, keepsFromAfar, batchesFromAfar, runBatch, helperAdvice, HELPER_VERSION } from '../lib/file-room.ts';
import { casePart, casePapers, shareNames } from '../lib/case-folders.ts';
import { officeNews, officeSince } from '../lib/office-watch.ts';
import { buildNotices } from '../lib/notifications.ts';

// The download offered from another branch names the program's own version, and says which computer it is for.
assert.equal(HELPER_VERSION, VERSION);
assert.match(helperAdvice({ name: 'جهاز المكتب', version: '1.6.1' }), /1\.6\.1، والأحدث/);
assert.match(helperAdvice({ name: 'جهاز المكتب', version: VERSION }), /هو الأحدث/);
assert.match(helperAdvice({ name: 'جهاز المكتب', version: 'browser' }), /نفسه، لا على هذا الجهاز\.$/);

// A scan's copy under Mawatheeq's name is told by its size, and by its time when two scans of the day are the same size.
{const scan = (name, size, modified) => ({ name, size, modified, root: 'daily', dir: ['1-1-2027'] }), copy = (name, size, modified) => ({ ...scan(name, size, modified), dir: ['1-1-2027', 'مواثيق'] });
 const day = [scan('a.pdf', 10, 1000), scan('b.pdf', 20, 5000), scan('c.pdf', 20, 90000)], kept = [copy('م أ كود 1.pdf', 10, 777), copy('م ج كود 3.pdf', 20, 90500)];
 assert.equal(keptCopy(day[0], kept, day)?.name, 'م أ كود 1.pdf', 'The only scan of its size: its copy whatever the time');
 assert.equal(keptCopy(day[1], kept, day), undefined, 'Two of the same size: the time tells, and this one has none kept');
 assert.equal(keptCopy(day[2], kept, day)?.name, 'م ج كود 3.pdf');
 assert.equal(keptCopy(scan('d.pdf', 30, 0), kept, day), undefined);
 assert.deepEqual(['1.4.1', '1.5.0', '2.0.0', 'browser', null, ''].map(keepsFromAfar), [false, true, true, true, false, false]);
 assert.deepEqual(['1.6.4', '1.7.0', '2.0.0', 'browser', 'browser-2', null].map(batchesFromAfar), [false, true, true, false, true, false], 'Lists at once from 1.7, and from an office browser that knows them');}

// The office computer going quiet: said in the office's own time, once for each absence, and its end once.
{const at = Date.parse('2026-12-29T14:03:00Z'), h = 3600000;
 assert.equal(officeSince('2026-12-29T13:16:06Z', at), '4:16 م'); assert.equal(officeSince('2026-12-28T13:16:06Z', at), 'أمس 4:16 م'); assert.equal(officeSince('2026-12-27T21:05:00Z', at), 'أمس 12:05 ص', 'Past midnight in Kuwait is the next day there');
 assert.equal(officeSince('2026-12-20T06:00:00Z', at), '20/12/2026 9:00 ص'); assert.equal(officeSince('2026-12-29T09:00:00Z', at - h), '12:00 م');
 const w = { mine: true, name: 'جهاز المكتب', seen: 'a', away: true };
 assert.deepEqual(officeNews(null, w), { say: 'away', told: 'a' }); assert.deepEqual(officeNews('a', w), { say: null, told: 'a' }); assert.deepEqual(officeNews('a', { ...w, seen: 'b' }), { say: 'away', told: 'b' });
 assert.deepEqual(officeNews('a', { ...w, seen: 'c', away: false }), { say: 'back', told: null }); assert.deepEqual(officeNews(null, { ...w, away: false }), { say: null, told: null });
 assert.deepEqual(officeNews('a', { mine: false }), { say: null, told: 'a' }); assert.deepEqual(officeNews(null, { mine: true }), { say: null, told: null }, 'No office computer yet: nothing to say');
 const feed = office => buildNotices({ cases: [], stateOf: () => ({ alert: '', remaining: null }), work: [], userId: 'u', today: '2026-12-29', showDeadlines: true, showWork: true, reports: { waiting: 0, returned: ['2026-12-28'] }, office });
 const [first, second] = feed({ ...w, seen: '2026-12-20T06:00:00Z' }); assert.equal(first.id, 'office-away'); assert.equal(first.tone, 'danger'); assert.match(first.title, /^«جهاز المكتب» غير متصل منذ 20\/12\/2026 9:00 ص$/); assert.equal(second.id, 'report-back-2026-12-28', 'It stands before everything else');
 assert.deepEqual(feed(null).map(n => n.id), ['report-back-2026-12-28']); assert.equal(feed({ ...w, away: false }).length, 1);}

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
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const login = username => rpc('mawatheeq_local_login', [username, 'Synthetic-password-123']);
const owner = await login('owner');
async function member(username, permissions) {
  await db.exec('reset role');
  const m = (await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id", [username])).rows[0];
  await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); await db.exec('set role anon');
  await rpc('mawatheeq_office_request', [owner.token, 'set_member_access', JSON.stringify({ id: m.id, revision: 0, permissions })]);
  return login(username);
}
const egypt = await member('egypt_staff', { sections: ['files'], caseScope: 'selected', caseIds: [], canEdit: true, canExport: true });
const viewer = await member('egypt_viewer', { sections: ['files'], caseScope: 'selected', caseIds: [], canEdit: false, canExport: true });
const other = await member('no_files', { sections: ['collections'], caseScope: 'selected', caseIds: [], canEdit: true, canExport: true });
const files = (token, action, data = {}) => rpc('mawatheeq_files_request', [token, action, JSON.stringify(data)]);
const refused = (p, re) => assert.rejects(p, e => (re ? re.test(e.message) : true) && (e.code === '42501' || e.code === '28000' || !!re));

// The office computer's folders (synthetic), and something outside them.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mawatheeq-remote-'));
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const roots = { inbox: dir('share', 'inbox'), daily: dir('share', 'daily'), cases: dir('share', 'cases'), orders: dir('share', 'orders') };
fs.writeFileSync(path.join(roots.inbox, 'scan-0001.pdf'), '%PDF-1.4 inbox one');
fs.writeFileSync(path.join(dir('share', 'daily', '2026', '11', '15'), 'scan-0001.pdf'), '%PDF-1.4 inbox one');
// The office's own day folders («14-11-2026») and the first year/month/day ones are both read.
fs.writeFileSync(path.join(dir('share', 'daily', '14-11-2026'), 'scan-0000.pdf'), '%PDF-1.4 older');
fs.writeFileSync(path.join(dir('share', 'cases', 'WS-1'), 'حكم أول درجة WS-1.pdf'), '%PDF-1.4 judgment');
fs.writeFileSync(path.join(dir('share', 'orders', 'شركة الاختبار'), '250000001.pdf'), '%PDF-1.4 order');
const big = Buffer.alloc(CHUNK * 2 + 1234, 7); big.write('%PDF-1.4', 0);
fs.writeFileSync(path.join(roots.cases, 'WS-1', 'كبير WS-1.pdf'), big);
fs.writeFileSync(path.join(dir('outside'), 'secret.pdf'), 'not for the app');

// The office computer's program, reaching the database the way it reaches the server.
const fetchImpl = async (url, init) => {
  assert.match(url, /\/rest\/v1\/rpc\/mawatheeq_files_bridge$/);
  const b = JSON.parse(init.body);
  try { return { ok: true, status: 200, text: async () => JSON.stringify(await rpc('mawatheeq_files_bridge', [b.p_key, b.p_action, JSON.stringify(b.p_data)])) }; }
  catch (e) { return { ok: false, status: 400, text: async () => JSON.stringify({ message: e.message, code: e.code }) }; }
};
const APP = 'https://app.mawatheeq.net';
const helper = createFilesServer({ configPath: path.join(tmp, 'mawatheeq-files.json'), port: 0, fetchImpl, bridgeLoop: false });
const port = await helper.listen();
const local = (method, url, body) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `127.0.0.1:${port}`, Origin: APP, ...(body ? { 'Content-Type': 'application/json' } : {}) } }, res => {
    const c = []; res.on('data', x => c.push(x)); res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(Buffer.concat(c).toString('utf8') || 'null') }));
  });
  req.on('error', reject); if (body) req.write(JSON.stringify(body)); req.end();
});

try {
  assert.equal((await local('PUT', '/roots', roots)).status, 200);
  // Allowing it is for the owner or a staff manager; staff with «الملفات» only see the office computers.
  await refused(files(egypt.token, 'create_bridge', { name: 'جهاز مكتب الكويت' }));
  await refused(files(other.token, 'bridges'));
  const made = await files(owner.token, 'create_bridge', { name: 'جهاز مكتب الكويت' });
  assert.match(made.key, /^[a-f0-9]{64}$/);
  assert.equal((await local('PUT', '/bridge', { url: 'https://synthetic.supabase.co', apikey: 'sb_publishable_x', key: 'nothex' })).status, 400, 'A bad key is refused');
  let st = await local('PUT', '/bridge', { url: 'https://synthetic.supabase.co', apikey: 'sb_publishable_x', key: made.key, id: made.id });
  assert.equal(st.status, 200); assert.equal(st.data.bridge.on, true); assert.equal(st.data.bridge.id, made.id);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'mawatheeq-files.json'), 'utf8')).bridge.key, made.key, 'Kept for the next start');

  // Told of an absence: the one account named in the settings, and nobody else, another owner or the staff of «الملفات» included.
  const quiet = async gap => { await db.exec(`reset role; update mawatheeq_private.file_bridges set last_seen=now()-interval '${gap}' where revoked_at is null; set role anon`); };
  const watchOf = who => files(who.token, 'office_watch');
  assert.deepEqual(await watchOf(owner), { mine: false }, 'Nobody is named yet');
  await db.exec("reset role; insert into public.mawatheeq_settings(key,value) select 'connection_keys_owner',to_jsonb(id::text) from mawatheeq_private.accounts where username='owner' on conflict(key) do update set value=excluded.value; set role anon");
  assert.deepEqual(await watchOf(owner), { mine: true }, 'Linked but never heard from: no absence');
  await quiet('4 minutes'); assert.equal((await watchOf(owner)).away, false, 'A short break is no absence');
  await quiet('6 minutes'); {const w = await watchOf(owner); assert.equal(w.away, true); assert.equal(w.name, 'جهاز مكتب الكويت'); assert.ok(Math.abs(Date.now() - Date.parse(w.seen) - 360000) < 60000);}
  for (const who of [egypt, viewer, other]) assert.deepEqual(await watchOf(who), { mine: false });
  await assert.rejects(files('0'.repeat(64), 'office_watch')); await assert.rejects(rpc('office_watch', [owner.token]));
  await db.exec("reset role; update mawatheeq_private.file_bridges set last_seen=null; set role anon");

  // Not yet heard from: not online. One round of the program: online, with its folders' names (not their full paths).
  assert.equal((await files(egypt.token, 'bridges')).bridges[0].online, false);
  assert.equal(await helper.tick(), 4000, 'Nothing asked: it looks again in a few seconds');
  const { bridges } = await files(egypt.token, 'bridges');
  assert.equal(bridges.length, 1); assert.equal(bridges[0].online, true); assert.equal(bridges[0].name, 'جهاز مكتب الكويت');
  assert.deepEqual(bridges[0].roots.inbox, { label: 'inbox', ok: true });
  assert.equal((await local('GET', '/status')).data.bridge.state, 'on');

  // From Egypt: every question answered by the program's next round (the store waits by letting it run).
  let rounds = 0;
  // Each wait a turn of the clock, as in the app: the program answers alongside its next questions, not within them.
  const store = remoteStore(bridges[0], (a, d) => files(egypt.token, a, d), async () => { rounds++; await helper.tick(); await new Promise(r => setTimeout(r, 5)); });
  const inbox = await filesIn(store, 'inbox');
  assert.deepEqual(inbox.map(f => [f.name, f.size]), [['scan-0001.pdf', 18]]);
  assert.equal(await (await store.read('inbox', ['scan-0001.pdf'])).text(), '%PDF-1.4 inbox one');
  // A whole tab is one question: the case folders come with their files.
  const lists = async () => { await db.exec('reset role'); const n = (await db.query("select count(*)::int n from mawatheeq_private.file_requests where kind='list'")).rows[0].n; await db.exec('set role anon'); return n; };
  const before = await lists(), cases = await folderSummaries(store, 'cases', undefined, true);
  assert.deepEqual(cases.map(f => [f.name, f.count]), [['WS-1', 2]]);
  assert.equal(await lists() - before, 1, 'The case folders were listed in one question, not one per folder');
  // Wafi's case folders inside the scanner's share come in one question too, folders and loose papers alike.
  {const d = path.join(roots.inbox, ...WAFI_DIR); fs.mkdirSync(path.join(d, '1015'), { recursive: true });
   fs.writeFileSync(path.join(d, '1015', 'م قرار كود 1015.pdf'), '%PDF-1.4 wafi'); fs.writeFileSync(path.join(d, 'م نوتة كود 1015.pdf'), '%PDF-1.4 loose');
   fs.mkdirSync(path.join(d, '2000')); fs.writeFileSync(path.join(d, '2000', 'م قرار كود 2000.pdf'), '%PDF-1.4 other');
   // One case asks for its own folder and the names around it, never for what lies in every other folder (owner, 23
   // December 2026: «it takes that long?»), and its folder shows as soon as it arrives.
   const n = await lists(), first = [], part = await casePart(store, 'wafi', { code: 'WS-1', wafi: '1015' }, false, p => first.push(p.files.map(f => f.name)));
   assert.deepEqual(part.files.map(f => f.name).sort(), ['م قرار كود 1015.pdf', 'م نوتة كود 1015.pdf']); assert.equal(await lists() - n, 2);
   await db.exec('reset role'); assert.deepEqual((await db.query("select depth from mawatheeq_private.file_requests where kind='list' order by created_at desc limit 2")).rows.map(r => r.depth), [0, 0]); await db.exec('set role anon');
   assert.ok(first.every(f => f.join() === 'م قرار كود 1015.pdf'));
   assert.deepEqual((await store.now('inbox', [...WAFI_DIR, '2000'])).map(e => e.name), ['م قرار كود 2000.pdf']);
   assert.equal(await (await store.read('inbox', [...part.files[0].dir, part.files[0].name])).text().then(t => t.startsWith('%PDF')), true);
   // A case's papers for whoever may open the case, without «الملفات» (owner, 23 December 2026: «Open documents by case»).
   const put = (folder, name) => { fs.mkdirSync(path.join(roots.cases, folder), { recursive: true }); fs.writeFileSync(path.join(roots.cases, folder, name), '%PDF-1.4 ' + folder); };
   put('4027', 'حكم كود 4027.pdf'); put('4028', 'حكم كود 4028.pdf'); put('ملف 4027 قديم', 'قديم.pdf'); put('ت-4028', 'تأمين.pdf');
   await db.exec('reset role');
   for (const [id, payload] of [['mine', { code: '4027', code2: '1015', code2Letter: 'و' }], ['theirs', { code: '4028', code2: '2000' }], ['insured', { code: '4028', insurance: true }], ['copied', { code: '4028', code2: '2000' }], ['bare', { code: '' }]])
    await db.query('insert into public.mawatheeq_cases(id,payload,revision,archived) values($1,$2,1,false)', [id, payload]);
   await db.exec('set role anon');
   const lawyer = await member('case_lawyer', { sections: ['cases'], caseScope: 'selected', caseIds: ['mine', 'insured', 'copied', 'bare'], canEdit: true, canExport: true });
   const all = await member('all_cases', { sections: ['cases'], caseScope: 'all', caseIds: [], canEdit: false, canExport: true });
   const spin = async () => { await helper.tick(); await new Promise(r => setTimeout(r, 5)); }, by = who => (a, d) => files(who.token, a, d);
   const read = async (who, id) => { const c = await casePapers(by(who), id, spin); return [...(await c.part('jasim')).files, ...(await c.part('wafi')).files].map(f => f.name).sort(); };
   assert.deepEqual(await read(lawyer, 'mine'), ['حكم كود 4027.pdf', 'م قرار كود 1015.pdf'], 'Its folders by its two codes, before any names are known');
   await shareNames(store, by(egypt));
   assert.deepEqual(await read(lawyer, 'mine'), ['حكم كود 4027.pdf', 'قديم.pdf', 'م قرار كود 1015.pdf', 'م نوتة كود 1015.pdf'], 'And the folders and loose papers carrying them');
   // Away, a case's papers say since when, to staff with «الملفات» too; there but without that folder, it says so.
   const cairo = await member('files_and_cases', { sections: ['cases', 'files'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true });
   {const c = await casePapers(by(lawyer), 'mine', spin); assert.equal(c.on, true); assert.ok(c.store);
    await quiet('2 hours'); for (const who of [lawyer, cairo]) { const c = await casePapers(by(who), 'mine', spin); assert.equal(c.store, null); assert.equal(c.on, false); assert.ok(Math.abs(Date.now() - Date.parse(c.seen) - 7200000) < 60000); }
    await refused(files(egypt.token, 'case_folder', { caseId: 'mine' }));
    await db.exec("reset role; update mawatheeq_private.file_bridges set last_seen=now(),roots=jsonb_set(roots,'{cases,ok}','false') where revoked_at is null; set role anon");
    const d = await casePapers(by(lawyer), 'mine', spin); assert.equal(d.store, null); assert.equal(d.on, true);
    await db.exec("reset role; update mawatheeq_private.file_bridges set roots=jsonb_set(roots,'{cases,ok}','true') where revoked_at is null; set role anon");}
   assert.deepEqual(await read(lawyer, 'insured'), ['تأمين.pdf'], 'An insurance number is not the ordinary case of that number');
   assert.deepEqual(await read(lawyer, 'bare'), []);
   assert.deepEqual(await read(lawyer, 'copied'), [], 'Another case\'s number typed on one of their own opens nothing');
   assert.deepEqual(await read(all, 'theirs'), ['حكم كود 4028.pdf', 'م قرار كود 2000.pdf']);
   const id = bridges[0].id, w = WAFI_DIR.join('/'), ask = (who, d) => files(who.token, 'ask', { bridgeId: id, kind: 'list', root: 'cases', path: '4027', caseId: 'mine', ...d });
   await refused(ask(lawyer, { caseId: undefined })); await refused(ask(lawyer, { caseId: 'theirs', path: '4028' })); await refused(files(lawyer.token, 'case_folder', { caseId: 'theirs' }));
   await refused(files(lawyer.token, 'bridges')); await refused(files(other.token, 'case_folder', { caseId: 'mine' })); await refused(files(lawyer.token, 'names', { place: 'jasim', hash: 'a'.repeat(64), rows: [] }));
   for (const d of [{ path: '4028' }, { path: 'WS-1' }, { root: 'inbox', path: w }, { root: 'inbox', path: w + '/2000' }, { root: 'inbox', path: 'scan-0001.pdf', kind: 'read' }, { root: 'daily', path: '4027' }, { root: 'orders', path: '4027' },
     { kind: 'read', path: '4028/حكم كود 4028.pdf' }, { kind: 'read', path: '4027' }, { path: '4027/داخل' }]) await refused(ask(lawyer, d));
   await refused(ask(lawyer, { path: '' }), /مسار/); await refused(ask(lawyer, { path: '4027/../4028' }), /مسار/); await refused(ask(lawyer, { kind: 'read', path: '4027//x' }), /مسار/);
   for (const kind of ['rename', 'copy', 'keep', 'write', 'move', 'batch']) await refused(ask(lawyer, { kind, to: 'x', data: 'eA==' }));
   const q = await ask(lawyer, {}); await refused(files(all.token, 'poll', { id: q.id })); await spin();
   const c = await casePapers(by(lawyer), 'mine', spin); assert.equal(c.store.writes, false); assert.equal(c.store.write, undefined);
   assert.equal(await (await c.store.read('cases', ['4027', 'حكم كود 4027.pdf'])).text(), '%PDF-1.4 4027');
   // The case taken away: what was asked for before is no longer given.
   await db.exec('reset role'); await db.query("update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{caseIds}','[]') where user_id=(select id from mawatheeq_private.accounts where username='case_lawyer')"); await db.exec('set role anon');
   await refused(files(lawyer.token, 'poll', { id: q.id })); await refused(ask(lawyer, {}));
   await db.exec('reset role'); await db.query('delete from mawatheeq_private.file_chunks where request_id=$1', [q.id]); await db.exec('set role anon');
   for (const f of ['4027', '4028', 'ملف 4027 قديم', 'ت-4028']) fs.rmSync(path.join(roots.cases, f), { recursive: true });
   fs.rmSync(path.join(roots.inbox, WAFI_DIR[0]), { recursive: true });}
  const days = await dailyCounts(store);
  assert.deepEqual([...days.entries()].map(([d, v]) => [d, v.count]).sort(), [['2026-11-14', 1], ['2026-11-15', 1]]);
  assert.deepEqual((await folderSummaries(store, 'orders')).map(f => [f.name, f.count]), [['شركة الاختبار', 1]]);
  // A payment order's PDF found by its automatic number for reading again (owner, 15 November 2026), in a company's folder.
  const pdfs = await findOrderPdfs(store, ['250000001', '259999999']);
  assert.deepEqual([...pdfs.entries()].map(([a, f]) => [a, f.dir.join('/'), f.name]), [['250000001', 'شركة الاختبار', '250000001.pdf']]);
  assert.equal(await (await store.read('orders', [...pdfs.get('250000001').dir, '250000001.pdf'])).text(), '%PDF-1.4 order');
  // A file larger than one piece arrives whole.
  const got = Buffer.from(await (await store.read('cases', ['WS-1', 'كبير WS-1.pdf'])).arrayBuffer());
  assert.ok(got.equals(big), 'Three pieces put back together');

  // Read-only from afar, inside the four folders only.
  await assert.rejects(store.copy(inbox[0], 'cases', ['WS-1'], 'x.pdf'), /جهاز المكتب نفسه/);
  await assert.rejects(store.read('inbox', ['..', '..', 'outside', 'secret.pdf']), /مسار غير صالح/);
  await assert.rejects(store.read('inbox', ['nothing.pdf']), /غير موجود/);
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'read', root: 'outside', path: 'secret.pdf' }), /طلب غير صالح/);
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'delete', root: 'inbox', path: 'x.pdf' }), /طلب غير صالح/);
  assert.deepEqual(fs.readdirSync(roots.inbox).sort(), ['scan-0001.pdf'], 'Nothing written in the folders');

  // Naming the day's scans from afar (owner, 16 November 2026: «can't make me do it in egypt's side?»): the office
  // computer renames in the day's scans and the case folders, for someone who may change things, and nowhere else.
  assert.equal(await store.rename('daily', ['14-11-2026'], 'scan-0000.pdf', 'نوته جلسه 14 11 2026 WS-1.pdf'), 'نوته جلسه 14 11 2026 WS-1.pdf');
  assert.deepEqual(fs.readdirSync(path.join(roots.daily, '14-11-2026')), ['نوته جلسه 14 11 2026 WS-1.pdf'], 'Renamed on the share, nothing else');
  assert.deepEqual((await store.list('daily', ['14-11-2026'])).map(e => e.name), ['نوته جلسه 14 11 2026 WS-1.pdf'], 'The listing shown follows');
  await assert.rejects(store.rename('cases', ['WS-1'], 'حكم أول درجة WS-1.pdf', 'كبير WS-1.pdf'), /يوجد ملف بهذا الاسم/);
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'rename', root: 'inbox', path: 'scan-0001.pdf', to: 'x.pdf' }), /المسح اليومي وملفات القضايا وأوامر الأداء فقط/);
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'rename', root: 'daily', path: '14-11-2026/x.pdf', to: '../x.pdf' }), /اسم غير صالح/);
  await refused(files(viewer.token, 'ask', { bridgeId: made.id, kind: 'rename', root: 'daily', path: '14-11-2026/x.pdf', to: 'y.pdf' }));
  // And put in its case's folder too, under the same name, the folder made when new (owner: «does pressing save put a
  // copy in the case file?»); from the day's scans only.
  const named = { name: 'نوته جلسه 14 11 2026 WS-1.pdf', size: 14, modified: 0, root: 'daily', dir: ['14-11-2026'] };
  assert.deepEqual(await store.copy(named, 'cases', ['WS-9'], named.name), { name: named.name, copied: true });
  assert.equal(fs.readFileSync(path.join(roots.cases, 'WS-9', named.name), 'utf8'), '%PDF-1.4 older');
  assert.deepEqual(await store.copy(named, 'cases', ['WS-9'], named.name), { name: named.name, copied: false }, 'Never twice');
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'copy', root: 'inbox', path: 'scan-0001.pdf', to: 'WS-1' }), /المسح اليومي إلى ملفات القضايا فقط/);
  await refused(files(viewer.token, 'ask', { bridgeId: made.id, kind: 'copy', root: 'daily', path: '14-11-2026/' + named.name, to: 'WS-1' }));
  await assert.rejects(store.copy(inbox[0], 'cases', ['WS-1'], 'x.pdf'), /جهاز المكتب نفسه/);
  assert.deepEqual(fs.readdirSync(roots.inbox).sort(), ['scan-0001.pdf'], 'The inbox untouched');
  // Kept under Mawatheeq's name in the day's «مواثيق» folder (owner, 24 November 2026: the office still names its scans by
  // hand with its current system's codes), the scan left as the office named it; and from there into its case's folder.
  assert.equal(store.keeps, true, 'A files program from 1.5 keeps scans from afar');
  const ours = 'م نوتة حضور جلسة 14-11-2026 كود WS-1.pdf';
  assert.deepEqual(await store.copy(named, 'daily', ['14-11-2026', 'مواثيق'], ours), { name: ours, copied: true });
  assert.deepEqual(fs.readdirSync(path.join(roots.daily, '14-11-2026')).sort(), [named.name, 'مواثيق'].sort(), 'The scan itself stays as it was');
  assert.equal(fs.readFileSync(path.join(roots.daily, '14-11-2026', 'مواثيق', ours), 'utf8'), '%PDF-1.4 older');
  assert.deepEqual(await store.copy(named, 'daily', ['14-11-2026', 'مواثيق'], ours), { name: ours, copied: false }, 'Never twice');
  assert.deepEqual(await store.copy({ ...named, name: ours, dir: ['14-11-2026', 'مواثيق'] }, 'cases', ['WS-9'], ours), { name: ours, copied: true }, 'Into its case\'s folder under Mawatheeq\'s name');
  assert.ok(fs.existsSync(path.join(roots.cases, 'WS-9', ours)));
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'keep', root: 'cases', path: 'WS-1/x.pdf', to: 'y.pdf' }), /المسح اليومي فقط/);
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'keep', root: 'daily', path: 'x.pdf', to: 'y.pdf' }), /المسح اليومي فقط/, 'Only a scan inside a day\'s folder');
  await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'keep', root: 'daily', path: '14-11-2026/x.pdf', to: '../y.pdf' }), /اسم غير صالح/);
  await refused(files(viewer.token, 'ask', { bridgeId: made.id, kind: 'keep', root: 'daily', path: '14-11-2026/' + named.name, to: 'y.pdf' }));
  await assert.rejects(store.copy(named, 'daily', ['15-11-2026', 'مواثيق'], ours), /جهاز المكتب نفسه/, 'Only into the scan\'s own day');
  {const older = remoteStore({ ...bridges[0], version: '1.4.1' }, (a, d) => files(egypt.token, a, d));
   assert.equal(older.keeps, false);
   await assert.rejects(older.copy(named, 'daily', ['14-11-2026', 'مواثيق'], ours), /الإصدار 1\.5/, 'An older files program: told to update');}
  // Many at once (owner, 14 December 2026: «push an update for wafi file mover and renamer»): one question carries moves
  // of the inbox into their days, copies into case folders, kept names and renames; each answers on its own line, and
  // one that cannot be done leaves the others done.
  {fs.writeFileSync(path.join(roots.inbox, 'scan-0002.pdf'), '%PDF-1.4 two');
   fs.writeFileSync(path.join(roots.inbox, 'scan-0003.pdf'), '%PDF-1.4 three');
   assert.equal(typeof store.batch, 'function', 'The files program 1.7 takes lists');
   const asks = async () => { await db.exec('reset role'); const n = (await db.query("select count(*)::int n from mawatheeq_private.file_requests where kind='batch'")).rows[0].n; await db.exec('set role anon'); return n; };
   const at = (name, dir = []) => ({ name, size: 12, modified: 0, root: 'inbox', dir });
   const ops = [
    { kind: 'move', item: at('scan-0002.pdf'), day: '20-11-2026' },
    { kind: 'move', item: at('scan-0003.pdf'), day: '21-11-2026' },
    { kind: 'copy', item: named, folder: 'و658' },
    { kind: 'keep', item: named, name: 'م حكم 14-11-2026 كود و658.pdf' },
    { kind: 'rename', root: 'cases', dir: ['WS-1'], from: 'حكم أول درجة WS-1.pdf', to: 'كبير WS-1.pdf' },
    { kind: 'rename', root: 'cases', dir: ['WS-9'], from: named.name, to: 'نوتة جلسة كود و658.pdf' },
   ];
   const before = await asks(), steps = [];
   const got = await runBatch(store, ops, (done, total) => steps.push([done, total]));
   assert.equal(await asks() - before, 1, 'Six actions, one question');
   assert.deepEqual(steps, [[6, 6]]);
   assert.deepEqual(got.map(r => r.ok), [true, true, true, true, false, true]);
   assert.match(got[4].error, /يوجد ملف بهذا الاسم/, 'A taken name is refused, the rest done');
   assert.equal(fs.readFileSync(path.join(roots.daily, '20-11-2026', 'scan-0002.pdf'), 'utf8'), '%PDF-1.4 two');
   assert.ok(fs.existsSync(path.join(roots.daily, '21-11-2026', 'scan-0003.pdf')));
   assert.deepEqual(fs.readdirSync(roots.inbox).sort(), ['scan-0001.pdf'], 'Moved out of the inbox');
   assert.ok(fs.existsSync(path.join(roots.cases, 'و658', named.name)), 'Into the Wafi folder');
   assert.ok(fs.existsSync(path.join(roots.daily, '14-11-2026', 'مواثيق', 'م حكم 14-11-2026 كود و658.pdf')));
   assert.ok(fs.existsSync(path.join(roots.cases, 'WS-9', 'نوتة جلسة كود و658.pdf')) && !fs.existsSync(path.join(roots.cases, 'WS-9', named.name)));
   assert.ok(fs.existsSync(path.join(roots.cases, 'WS-1', 'حكم أول درجة WS-1.pdf')), 'The refused one left as it was');
   assert.ok((await store.list('cases', ['و658'])).some(e => e.name === named.name), 'The listing shown follows');
   // Done again: nothing twice, nothing lost.
   const again = await runBatch(store, ops.slice(2, 4));
   assert.deepEqual(again.map(r => [r.ok, r.copied]), [[true, false], [true, false]]);
   // Only what may be done from afar, only by those who may change things, and at most a hundred at once.
   const list = items => Buffer.from(JSON.stringify(items)).toString('base64');
   const batch = (token, items, extra = {}) => files(token, 'ask', { bridgeId: made.id, kind: 'batch', root: 'daily', path: '', data: list(items), ...extra });
   await refused(batch(egypt.token, [{ kind: 'move', root: 'daily', path: '14-11-2026/x.pdf', to: '1-1-2027' }]), /غير مسموح/);
   await refused(batch(egypt.token, [{ kind: 'move', root: 'inbox', path: 'notes.docx', to: '1-1-2027' }]), /غير مسموح/, 'Scans only');
   await refused(batch(egypt.token, [{ kind: 'rename', root: 'inbox', path: 'scan-0001.pdf', to: 'x.pdf' }]), /غير مسموح/);
   await refused(batch(egypt.token, [{ kind: 'rename', root: 'cases', path: 'WS-1/x.pdf', to: '../x.pdf' }]), /غير مسموح/);
   await refused(batch(egypt.token, [{ kind: 'read', root: 'cases', path: 'WS-1/x.pdf', to: 'x' }]), /غير مسموح/);
   await refused(batch(egypt.token, [{ kind: 'copy', root: 'daily', path: '../outside/secret.pdf', to: 'WS-1' }]), /غير مسموح/);
   await refused(batch(egypt.token, Array.from({ length: 101 }, (_, i) => ({ kind: 'rename', root: 'cases', path: `WS-1/${i}.pdf`, to: `${i}b.pdf` }))), /كبيرة جداً/);
   await refused(batch(egypt.token, []), /كبيرة جداً|غير صالحة/);
   await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'batch', root: 'daily', path: '', data: Buffer.from('not json').toString('base64') }), /غير صالحة/);
   await refused(batch(egypt.token, [{ kind: 'rename', root: 'cases', path: 'WS-1/x.pdf', to: 'y.pdf' }], { path: 'WS-1' }), /غير صالحة/);
   await refused(batch(viewer.token, [{ kind: 'rename', root: 'cases', path: 'WS-1/x.pdf', to: 'y.pdf' }]));
   // An older files program: one at a time, as before, with the same answers.
   const older = remoteStore({ ...bridges[0], version: '1.6.4' }, (a, d) => files(egypt.token, a, d), async () => { await helper.tick(); await new Promise(r => setTimeout(r, 5)); });
   assert.equal(older.batch, undefined);
   const one = await runBatch(older, [{ kind: 'rename', root: 'cases', dir: ['WS-9'], from: 'نوتة جلسة كود و658.pdf', to: named.name }]);
   assert.deepEqual(one, [{ ok: true, name: named.name }]);
   assert.equal(await asks() - before, 2, 'No list asked of an older one');}
  // The papers of a delivery of payment orders saved in its own folder from afar (owner, 24 November 2026), replacing
  // one of that name or leaving it, as the person chose.
  {const paper = name => new Blob([new TextEncoder().encode(name)]), folder = ['شركة الاختبار', 'حافظة'], at = path.join(roots.orders, ...folder);
   assert.equal(store.writes, true);
   assert.deepEqual(await store.write('orders', folder, 'مدين - 250000001 - حافظة.docx', paper('first'), false), { name: 'مدين - 250000001 - حافظة.docx', written: true });
   assert.equal(fs.readFileSync(path.join(at, 'مدين - 250000001 - حافظة.docx'), 'utf8'), 'first', 'Written in the new sub-folder');
   assert.deepEqual(await store.write('orders', folder, 'مدين - 250000001 - حافظة.docx', paper('second'), false), { name: 'مدين - 250000001 - حافظة.docx', written: false }, 'Skipped: there already');
   assert.equal(fs.readFileSync(path.join(at, 'مدين - 250000001 - حافظة.docx'), 'utf8'), 'first');
   assert.deepEqual(await store.write('orders', folder, 'مدين - 250000001 - حافظة.docx', paper('second'), true), { name: 'مدين - 250000001 - حافظة.docx', written: true }, 'Replaced, as chosen');
   assert.equal(fs.readFileSync(path.join(at, 'مدين - 250000001 - حافظة.docx'), 'utf8'), 'second');
   assert.deepEqual(fs.readdirSync(at), ['مدين - 250000001 - حافظة.docx'], 'Nothing half-written left beside it');
   await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'write', root: 'daily', path: '14-11-2026/x.docx', to: 'skip', data: 'eA==' }), /أوامر الأداء فقط/);
   await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'write', root: 'orders', path: 'شركة الاختبار/x.pdf', to: 'skip', data: 'eA==' }), /أوامر الأداء فقط/, 'Word papers only');
   await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'write', root: 'orders', path: 'x.docx', to: 'skip', data: 'eA==' }), /أوامر الأداء فقط/, 'Inside a folder');
   await refused(files(egypt.token, 'ask', { bridgeId: made.id, kind: 'write', root: 'orders', path: 'شركة الاختبار/x.docx', to: 'maybe', data: 'eA==' }), /الاستبدال أو التخطي/);
   await refused(files(viewer.token, 'ask', { bridgeId: made.id, kind: 'write', root: 'orders', path: 'شركة الاختبار/x.docx', to: 'skip', data: 'eA==' }));
   await assert.rejects(store.write('cases', ['WS-1'], 'x.docx', paper('x'), false), /أوامر الأداء فقط/);
   const older = remoteStore({ ...bridges[0], version: '1.4.1' }, (a, d) => files(egypt.token, a, d));
   assert.equal(older.writes, false); await assert.rejects(older.write('orders', folder, 'y.docx', paper('y'), false), /الإصدار 1\.5/);
   // On the office computer itself, through the files program.
   const local1 = await local('POST', '/write', { root: 'orders', path: 'شركة الاختبار/صحيفة دعوى', name: 'مدين - صحيفة دعوى.docx', replace: false, data: Buffer.from('claim').toString('base64') });
   assert.deepEqual(local1, { status: 200, data: { name: 'مدين - صحيفة دعوى.docx', written: true } });
   assert.equal((await local('POST', '/write', { root: 'orders', path: 'شركة الاختبار', name: 'x.exe', replace: true, data: 'eA==' })).status, 400, 'Word papers only');
   assert.equal((await local('POST', '/write', { root: 'orders', path: '../..', name: 'x.docx', replace: true, data: 'eA==' })).status, 400, 'Never outside its folders');}

  // The files program takes new questions while a slow one is still being answered (owner, 24 November 2026: «super slow»:
  // a colleague's folder waited behind a batch's slowest answer for up to two minutes).
  {let release; const held = new Promise(r => { release = r; }), asked = [];
   const queue = [[{ id: 'w1', kind: 'write', root: 'orders', path: 'شركة الاختبار/بطيء.docx', to: 'skip' }], [{ id: 'r1', kind: 'read', root: 'inbox', path: 'scan-0001.pdf', depth: 0 }]];
   const fake = async (_u, init) => { const { p_action, p_data } = JSON.parse(init.body); asked.push(p_action + (p_data?.id ? ':' + p_data.id : ''));
    if (p_action === 'upload') await held;
    const body = p_action === 'next' ? { requests: queue.shift() || [], busy: true } : p_action === 'upload' ? { data: Buffer.from('x').toString('base64') } : p_action === 'hello' ? { name: 'x' } : {};
    return { ok: true, status: 200, text: async () => JSON.stringify(body) }; };
   const other = createFilesServer({ configPath: path.join(tmp, 'mawatheeq-files.json'), port: 0, fetchImpl: fake, bridgeLoop: false });
   assert.equal(await other.tick(), 300, 'A slow question taken: it looks again at once');
   await other.tick(); await new Promise(r => setTimeout(r, 200));
   assert.ok(asked.includes('done:r1') && !asked.includes('done:w1'), 'The file asked after it is answered first: ' + asked.join(' '));
   release(); await other.settle();
   assert.ok(asked.includes('done:w1'));
   fs.rmSync(path.join(roots.orders, 'شركة الاختبار', 'بطيء.docx'), { force: true });}

  // Listings travel compressed (owner, 16 November 2026: the cases folder was 3 MB each time).
  await db.exec('reset role');
  const kinds = (await db.query("select distinct mime from mawatheeq_private.file_requests where kind='list' and status='done'")).rows.map(r => r.mime);
  await db.exec('set role anon');
  assert.deepEqual(kinds, ['application/json+gzip']);
  // An office computer that went away: a question fails within seconds with when it was last seen, not after minutes;
  // and a store told it is offline asks the office computer nothing (only whether it is back).
  {await db.exec("reset role; update mawatheeq_private.file_bridges set last_seen=now()-interval '10 minutes'; set role anon");
   const realNow = Date.now; let fake = realNow(), polls = 0;
   Date.now = () => fake;
   try {
    const away = remoteStore(bridges[0], (a, d) => files(egypt.token, a, d), async () => { polls++; fake += 4000; });
    await assert.rejects(away.read('inbox', ['scan-0001.pdf']), /غير متصل الآن \(آخر اتصال/);
    assert.ok(polls <= 6, 'Given up after about fifteen seconds');
   } finally { Date.now = realNow; }
   await assert.rejects(remoteStore(bridges[0], () => { throw new Error('asked'); }, undefined, { offline: true }).read('inbox', ['scan-0001.pdf']), /غير متصل الآن/);
   await db.exec("reset role; update mawatheeq_private.file_requests set status='failed' where status='waiting'; set role anon");
   await helper.tick();}

  // Each person sees only their own questions; the pieces are cleared once fetched, the question stays as the record.
  await db.exec('reset role');
  const asked = (await db.query("select r.id, r.kind, r.root, r.path, a.username, (select count(*) from mawatheeq_private.file_chunks c where c.request_id=r.id)::int pieces from mawatheeq_private.file_requests r join mawatheeq_private.accounts a on a.id=r.requester order by r.created_at")).rows;
  await db.exec('set role anon');
  assert.ok(asked.some(r => r.kind === 'read' && r.path === 'WS-1/كبير WS-1.pdf' && r.username === 'egypt_staff'), 'Who opened what is kept');
  await new Promise(r => setTimeout(r, 50));
  await db.exec('reset role');
  const left = (await db.query('select count(*)::int n from mawatheeq_private.file_chunks')).rows[0].n;
  await db.exec('set role anon');
  assert.equal(left, 0, 'No piece of a file is left on the server');
  await refused(files(owner.token, 'poll', { id: asked[0].id }), /غير موجود/);

  // Files read from afar go two at a time for the whole office, and at most 15 MB in ten minutes; anything else is never
  // held (owner, 25 November 2026: «it was stuck to everyone, even my boss and the other lawyers»).
  {const read = n => files(egypt.token, 'ask', { bridgeId: made.id, kind: 'read', root: 'inbox', path: n });
   await read('cap-a.pdf'); await read('cap-b.pdf');
   await refused(read('cap-c.pdf'), /ملفات كثيرة/);
   await files(egypt.token, 'ask', { bridgeId: made.id, kind: 'list', root: 'inbox', path: '' });
   await db.exec("reset role; update mawatheeq_private.file_requests set status='failed',done_at=now() where kind='read' and status='waiting'; set role anon");
   await db.exec(`reset role; insert into mawatheeq_private.file_requests(bridge_id,requester,kind,root,path,status,size,done_at) select '${made.id}',requester,'read','inbox','big.pdf','done',16000000,now() from mawatheeq_private.file_requests limit 1; set role anon`);
   await refused(read('cap-d.pdf'), /ملفات كثيرة/);
   await db.exec("reset role; update mawatheeq_private.file_requests set done_at=now()-interval '11 minutes' where path='big.pdf'; set role anon");
   await read('cap-e.pdf');
   await db.exec("reset role; update mawatheeq_private.file_requests set status='failed',done_at=now() where kind='read' and status='waiting'; set role anon");}
  // A question nobody answers is closed after two minutes, and a stopped computer's key no longer works.
  const lone = await files(egypt.token, 'ask', { bridgeId: made.id, kind: 'list', root: 'inbox', path: '' });
  await db.exec("reset role; update mawatheeq_private.file_requests set created_at=now()-interval '3 minutes' where status='waiting'; set role anon");
  await files(egypt.token, 'bridges');
  assert.equal((await files(egypt.token, 'poll', { id: lone.id })).status, 'failed');
  // One the office computer is still answering (a big folder) is waited for: fifteen minutes, not two.
  const slow = await files(egypt.token, 'ask', { bridgeId: made.id, kind: 'list', root: 'cases', path: '', depth: 1 });
  await db.exec(`reset role; update mawatheeq_private.file_requests set status='taken',taken_at=now()-interval '5 minutes',created_at=now()-interval '5 minutes' where id='${slow.id}'; set role anon`);
  await files(egypt.token, 'bridges');
  assert.equal((await files(egypt.token, 'poll', { id: slow.id })).status, 'taken', 'Still being answered after five minutes');
  await db.exec(`reset role; update mawatheeq_private.file_requests set taken_at=now()-interval '16 minutes' where id='${slow.id}'; set role anon`);
  await files(egypt.token, 'bridges');
  assert.equal((await files(egypt.token, 'poll', { id: slow.id })).status, 'failed', 'Given up after fifteen');
  await files(owner.token, 'revoke_bridge', { id: made.id });
  assert.equal(await helper.tick(), 60000, 'Its key stopped: it waits long before trying again');
  assert.equal((await local('GET', '/status')).data.bridge.state, 'revoked');
  assert.deepEqual((await files(egypt.token, 'bridges')).bridges, [], 'A stopped computer is no longer offered');
  await refused(rpc('mawatheeq_files_bridge', [made.key, 'next', '{}']));
  // Stopped from the app on the office computer: the key is forgotten.
  st = await local('PUT', '/bridge', { key: '' });
  assert.equal(st.data.bridge.on, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'mawatheeq-files.json'), 'utf8')).bridge, undefined);
  // The day's folder is named as the office names its own (owner, 15 November 2026): a scan placed only in the first
  // year/month/day folders gets its copy there as well, once.
  {const when = new Date(2026, 10, 15, 11, 30).getTime(), copies = [];
   const mem = { kind: 'browser', label: () => '', list: async () => [], read: async () => new Blob(['{}']), note: async () => {},
     copy: async (item, root, dir, name) => { copies.push([root, dir.join('/'), name]); return { name, copied: true }; } };
   assert.deepEqual(dayParts(when), ['15-11-2026']);
   const scan = { name: 'scan-9.pdf', size: 9, modified: when, root: 'inbox', dir: [] };
   const old = { 'scan-9.pdf': { size: 9, to: [{ where: 'daily', path: '2026/11/15/scan-9.pdf', at: when }] } };
   const r = await autoDaily(mem, [scan], old);
   assert.deepEqual(copies, [['daily', '15-11-2026', 'scan-9.pdf']]);
   assert.equal(r.copied, 1);
   copies.length = 0;
   await autoDaily(mem, [scan], { 'scan-9.pdf': { size: 9, to: [{ where: 'daily', path: '15-11-2026/scan-9.pdf', at: when }] } });
   assert.deepEqual(copies, [], 'Already in its day folder: not copied again');}
  // A short tag after the code still ends with it (owner, 15 November 2026: «كود 1654 م»); another number does not.
  for (const n of ['حكم 1654.pdf', 'كود 1654 م.pdf', 'م تقرير ادارة الخبراء كود 1654.pdf', 'صحيفة 1654 أب (2).pdf']) assert.equal(endsWithCode(n, '1654'), true, n);
  for (const n of ['حكم 16540.pdf', 'حكم 21654.pdf', 'حكم.pdf', '1654 صحيفة الدعوى.pdf']) assert.equal(endsWithCode(n, '1654'), false, n);
  // Wafi codes (owner, 13 December 2026): «و658» is never Al Jasim 658, and in its case's Al Jasim folder it is in order.
  for (const n of ['م حافظة كود و658.pdf', 'حكم و658.pdf', 'حكم 658 و.pdf']) assert.equal(endsWithCode(n, '658'), false, n);
  for (const n of ['م حافظة منا 18-11-2026 كود و658.pdf', 'حكم و658.pdf']) assert.equal(endsWithCode(n, 'و658'), true, n);
  assert.equal(endsWithCode('م حافظة كود و658.pdf', '913', ['و658']), true, 'The case\'s Wafi code in its Al Jasim folder');
  assert.equal(endsWithCode('م حافظة كود و659.pdf', '913', ['و658']), false, 'Another case\'s Wafi code');
  assert.equal(endsWithCode('م حافظة كود 913.pdf', '913', ['و658']), true);
  console.log('Passed remote files: an office computer allowed by the owner answers colleagues with «الملفات» elsewhere (others refused), whole tabs in one question, files in pieces put back whole and cleared from the server, read-only inside its four folders but for renames in the daily scans and case folders by those who may edit, a record of who opened what, unanswered questions closed, stopped keys refused.');
} finally {
  helper.stop(); helper.server.close(); fs.rmSync(tmp, { recursive: true, force: true });
}

// The office computer's browser keeps taking questions while a slow answer is still on its way (owner, 19 November 2026:
// «I am connected yet it keeps on failing»: a cases folder took over a minute, and meanwhile it looked away and the file
// asked after it waited): the next round does not wait for it, and it says it is there while answers run.
{
  const { bridgeLoop } = await import('../lib/file-bridge.ts');
  const asked = [];
  let release; const slow = new Promise(r => { release = r; });
  const queue = [[{ id: 'q1', kind: 'list', root: 'cases', path: '', depth: 4 }], [{ id: 'q2', kind: 'read', root: 'inbox', path: 'a.pdf', depth: 0 }], []];
  const fetchImpl = async (_url, init) => {
    const { p_action, p_data } = JSON.parse(init.body); asked.push(p_action + (p_data.id ? ':' + p_data.id : ''));
    const body = p_action === 'next' ? { requests: queue.shift() || [], busy: true } : p_action === 'hello' ? { name: 'x' } : {};
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const store = { label: k => k, list: async () => { await slow; return []; }, read: async () => new Blob(['pdf'], { type: 'application/pdf' }) };
  const loop = bridgeLoop({ url: 'https://x', apikey: 'k', key: 'k' }, store, () => true, () => {}, fetchImpl);
  assert.equal(await loop.tick(), 1000, 'A slow listing taken: it looks again within a second');
  await loop.tick(); await new Promise(r => setTimeout(r, 20));
  assert.ok(asked.includes('done:q2'), 'The file asked after the slow folder is answered before it: ' + asked.join(' '));
  assert.ok(!asked.includes('done:q1'));
  release(); await loop.settled();
  assert.ok(asked.includes('done:q1'));
  console.log('Passed remote files: the office computer answers a file while a slow folder listing is still being read.');
}

// The office computer's browser takes lists too (owner, 14 December 2026), each answered on its own line.
{
  const { bridgeLoop, BROWSER_VERSION } = await import('../lib/file-bridge.ts');
  assert.equal(BROWSER_VERSION, 'browser-2'); assert.equal(batchesFromAfar(BROWSER_VERSION), true);
  const ops = [{ kind: 'rename', root: 'cases', path: 'WS-1/a.pdf', to: 'a WS-1.pdf' }, { kind: 'rename', root: 'cases', path: 'WS-1/b.pdf', to: 'taken.pdf' }, { kind: 'delete', root: 'cases', path: 'WS-1/c.pdf', to: 'x' }];
  const sent = [], versions = new Set();
  const fetchImpl = async (_url, init) => {
    const { p_action, p_data } = JSON.parse(init.body); versions.add(p_data.version);
    if (p_action === 'chunk') sent.push(p_data.data);
    const body = p_action === 'next' ? { requests: [{ id: 'b1', kind: 'batch', root: 'daily', path: '', depth: 0 }] } : p_action === 'upload' ? { data: Buffer.from(JSON.stringify(ops)).toString('base64') } : p_action === 'hello' ? { name: 'x' } : {};
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const store = { label: k => k, list: async () => [], read: async () => new Blob([]),
    rename: async (_root, _dir, from, to) => { if (to === 'taken.pdf') throw new Error('يوجد ملف بهذا الاسم في المجلد.'); return to; } };
  const loop = bridgeLoop({ url: 'https://x', apikey: 'k', key: 'k' }, store, () => true, () => {}, fetchImpl);
  await loop.tick(); await loop.settled();
  assert.deepEqual([...versions], ['browser-2']);
  const answer = JSON.parse(Buffer.from(sent.join(''), 'base64').toString('utf8'));
  assert.deepEqual(answer.map(r => r.ok), [true, false, false]);
  assert.equal(answer[0].name, 'a WS-1.pdf'); assert.match(answer[1].error, /يوجد ملف/); assert.match(answer[2].error, /طلب غير معروف/);
  console.log('Passed remote files: many moves, copies and renames in one question, from the files program and the office browser.');
}
