// Connection keys (owner, 21 December 2026), on an in-memory database with every migration and synthetic data: only owners
// make and switch off keys; a key does only what was ticked, as its own limited account, through the app's own checks; its
// secret is kept as a fingerprint only, comes in a header (or with the request), and stops working once switched off.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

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
for (const again of ['20270204000000_connection_keys.sql', '20270206000000_connector_papers.sql']) await db.exec(fs.readFileSync('supabase/migrations/' + again, 'utf8'));
const PW = 'Synthetic-password-123';
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'المالك')", [PW]);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const owner = (await rpc('mawatheeq_local_login', ['owner', PW])).token;
const keys = (action, data = {}, t = owner) => rpc('mawatheeq_connection_request', [t, action, JSON.stringify(data)]);
const connect = (key, action, data = {}) => rpc('mawatheeq_connect', [action, JSON.stringify(data), key]);
const direct = async (sql, args = []) => { await db.exec('reset role'); try { return (await db.query(sql, args)).rows; } finally { await db.exec('set role anon'); } };
await rpc('mawatheeq_office_request', [owner, 'create_member', JSON.stringify({ username: 'deputy', password: 'Temporary-password-123', permissions: { sections: ['cases', 'collections'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true, adminPowers: ['staff', 'settings'] } })]);
const deputy = (await rpc('mawatheeq_local_login', ['deputy', 'Temporary-password-123'])).token;
// One account manages keys, named in the settings; none named: nobody.
const ownerId = (await direct("select id from mawatheeq_private.accounts where username='owner'"))[0].id;
await rpc('mawatheeq_office_request', [owner, 'create_member', JSON.stringify({ username: 'second_owner', password: 'Temporary-password-123', permissions: { sections: ['cases'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true } })]);
await direct("update public.mawatheeq_members set role='owner' where user_id=(select id from mawatheeq_private.accounts where username='second_owner')");
const t2 = (await rpc('mawatheeq_local_login', ['second_owner', 'Temporary-password-123'])).token;
await rpc('mawatheeq_local_request', [t2, 'password', JSON.stringify({ currentPassword: 'Temporary-password-123', newPassword: PW })]);
const second = (await rpc('mawatheeq_local_login', ['second_owner', PW])).token;
const refused = (p, re) => assert.rejects(p, e => (re ? re.test(e.message) : true) && (!re ? ['42501', '28000'].includes(e.code) : true));
try {
  assert.equal(await keys('allowed'), false, 'None named: not even an owner');
  await refused(keys('list'));
  await direct("insert into public.mawatheeq_settings(key,value) values('connection_keys_owner',to_jsonb($1::text))", [ownerId]);
  assert.equal(await keys('allowed'), true); assert.equal(await keys('allowed', {}, second), false, 'Another owner does not see it');
  await refused(keys('list', {}, second)); await refused(keys('create', { name: 'x', scopes: ['files.read'] }, second));
  // Only owners make keys; at least one permission, from the list.
  await refused(keys('create', { name: 'مساعد', scopes: ['collections.write'] }, deputy));
  await assert.rejects(keys('create', { name: 'مساعد', scopes: [] }), /اختر ما يُسمح/);
  await assert.rejects(keys('create', { name: 'مساعد', scopes: ['cases.delete'] }), /اختر ما يُسمح/);
  const made = await keys('create', { name: 'مساعد المكتب', scopes: ['files.read', 'collections.write', 'files.read'] });
  assert.match(made.key, /^mwk_[a-f0-9]{64}$/, 'Shown once');
  assert.equal((await direct("select count(*)::int n from mawatheeq_private.connection_keys where key_hash::text like '%' || $1 || '%'", [made.key.slice(4, 20)]))[0].n, 0, 'Never kept in readable form');
  const only = await keys('create', { name: 'قراءة فقط', scopes: ['files.read'] });
  // Its own limited account, shown in the staff list under its name.
  const acct = (await direct("select a.display_name, a.enabled, m.role, ma.permissions from mawatheeq_private.connection_keys k join mawatheeq_private.accounts a on a.id=k.account_id join public.mawatheeq_members m on m.user_id=a.id join mawatheeq_private.member_access ma on ma.user_id=a.id where k.id=$1", [made.id]))[0];
  assert.deepEqual([acct.display_name, acct.enabled, acct.role, acct.permissions.sections, acct.permissions.canEdit, acct.permissions.canExport], ['مساعد المكتب (مفتاح ربط)', true, 'editor', ['files', 'collections'], true, true], 'Papers are an export');
  // The key: who it is, from the request or from the header.
  assert.deepEqual(await connect(made.key, 'whoami'), { name: 'مساعد المكتب', scopes: ['collections.write', 'files.read'], for: 'المالك' });
  await db.exec(`set request.headers = '${JSON.stringify({ 'x-mawatheeq-key': only.key })}'`);
  assert.equal((await connect(null, 'whoami')).name, 'قراءة فقط', 'From the header');
  await db.exec("reset request.headers");
  await refused(connect('mwk_' + 'a'.repeat(64), 'whoami'), /غير صالح/);
  await refused(connect(null, 'whoami'), /غير صالح/);
  // Folders: read only.
  assert.deepEqual((await connect(made.key, 'files', { call: 'bridges' })).bridges, []);
  await refused(connect(made.key, 'files', { call: 'ask', data: { kind: 'rename', root: 'daily', path: 'x.pdf', to: 'y.pdf' } }), /يقرأ فقط/);
  await refused(connect(made.key, 'files', { call: 'create_bridge', data: { name: 'x' } }), /طلب غير صالح/);
  // Papers only: a Word file into a delivery's «حافظة» or «صحيفة دعوى» folder (the office computer then asked; none here).
  const paper = (path, key = made.key, root = 'orders') => connect(key, 'files', { call: 'ask', data: { bridgeId: '44444444-4444-4444-8444-444444444444', kind: 'write', root, path, to: 'skip', data: 'UEsDBA==' } });
  for (const bad of ['تسليم/x.docx', 'تسليم/حافظة/x.pdf', 'تسليم/أخرى/x.docx', 'حافظة/x.docx']) await refused(paper(bad), /في مجلداتهما فقط/);
  await refused(paper('تسليم/حافظة/x.docx', made.key, 'cases'), /في مجلداتهما فقط/);
  await refused(paper('تسليم/حافظة/x.docx', only.key), /في مجلداتهما فقط/);
  await refused(paper('تسليم 1/تسليم زين/صحيفة دعوى/مدين - 251234567 - صحيفة دعوى.docx'), /جهاز المكتب غير موجود/);
  // Collection files: create one (saying who asked for it), then complete it; a key without the permission cannot.
  const id = '33333333-3333-4333-8333-333333333333';
  await connect(made.key, 'collections.save', { record: { id, revision: 0, payload: { company: 'شركة الاتصالات', defendant: 'مدين تجريبي', orderAuto: '251234567', amount: '120.500' } } });
  let list = await connect(made.key, 'collections.files');
  const mine = list.files.find(f => f.id === id);
  assert.equal(mine.payload.orderAuto, '251234567'); assert.match(mine.payload.notes, /أُنشئ بمفتاح الربط «مساعد المكتب» بطلب من المالك/);
  assert.ok(Array.isArray(list.clients));
  await connect(made.key, 'collections.save', { record: { id, revision: mine.revision, payload: { ...mine.payload, civilId: '290010112345', nationality: 'كويتي', address: 'الأحمدي - ق 8', amountWords: 'مائة وعشرون ديناراً', account: '1918745', orderNumber: '521340/2026', demandDate: '2026-03-31' } }, delivery: 'تسليم 1/تسليم زين' });
  assert.equal((await direct('select delivery from mawatheeq_private.collection_deliveries where record_id=$1', [id]))[0].delivery, 'تسليم 1/تسليم زين', 'Its delivery folder');
  list = await connect(made.key, 'collections.files');
  assert.equal(list.files.find(f => f.id === id).payload.civilId, '290010112345');
  await refused(connect(only.key, 'collections.save', { record: { revision: 0, payload: { defendant: 'x' } } }), /لا يملك المفتاح ملفات التحصيل/);
  await refused(connect(only.key, 'collections.files'), /لا يملك المفتاح/);
  // A paper's data, as the files page asks for it.
  const fresh = (await connect(made.key, 'collections.files')).files.find(f => f.id === id);
  const out = await connect(made.key, 'collections.generate', { id, revision: fresh.revision, kind: 'claim' });
  assert.equal(out.templateVersion, 'office-word-v1'); assert.equal(out.data.defendant, 'مدين تجريبي');
  await refused(connect(only.key, 'collections.generate', { id, revision: fresh.revision, kind: 'claim' }), /لا يملك المفتاح/);
  const by = (await direct("select a.display_name from mawatheeq_private.department_records r join mawatheeq_private.accounts a on a.id=r.created_by where r.id=$1", [id]))[0].display_name;
  assert.equal(by, 'مساعد المكتب (مفتاح ربط)', 'Recorded under the key\'s own name');
  assert.equal((await direct('select count(*)::int n from mawatheeq_private.sessions s join mawatheeq_private.connection_keys k on k.account_id=s.user_id'))[0].n, 0, 'No session outlives its request');
  // The list for owners; switched off: refused, and its account disabled.
  const rows = await keys('list');
  assert.equal(rows.length, 2); assert.ok(rows.find(r => r.id === made.id).lastUsedAt);
  await keys('revoke', { id: made.id });
  await refused(connect(made.key, 'whoami'), /أُوقف/);
  assert.equal((await direct('select a.enabled from mawatheeq_private.connection_keys k join mawatheeq_private.accounts a on a.id=k.account_id where k.id=$1', [made.id]))[0].enabled, false);
  assert.ok((await keys('list')).find(r => r.id === made.id).revokedAt);
  for (const name of ['mawatheeq_connect', 'mawatheeq_connection_request']) assert.equal((await direct('select prosecdef from pg_proc where proname=$1', [name]))[0].prosecdef, false);
} finally { await db.close(); }
console.log('Passed connection keys: owners only make and switch them off; a key does only what was ticked, as its own limited account through the app\'s checks, recorded under its name and saying who asked; kept as a fingerprint, from a header or with the request; switched off it stops at once.');
