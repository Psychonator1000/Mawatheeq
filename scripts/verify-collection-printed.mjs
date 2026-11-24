// Printed papers of collection files (owner, 23 November 2026: «already printed pages have their own section … so that
// it's easier to know which files didn't print yet»): marked when downloaded or printed, or by hand; taken back; checked.
import fs from 'node:fs';import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
for (const f of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
// Safe to run again.
await db.exec(fs.readFileSync('supabase/migrations/20261230000000_collection_printed.sql','utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (n, a) => (await db.query(`select public.${n}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a)).rows[0].r;
const s = await rpc('mawatheeq_local_login', ['owner', 'Synthetic-password-123']);
const d = (action, data) => rpc('mawatheeq_department_request', [s.token, action, JSON.stringify({ workspace: 'collections', ...data })]);
const id = crypto.randomUUID();
await d('save_record', { record: { id, workspace: 'collections', kind: 'file', caseId: '', subjectId: '', revision: 0, payload: { code: 'X-1', company: 'شركة', defendant: 'خصم', amount: '1' } } });
assert.equal((await d('mark_printed', { items: [{ id, kind: 'bundle' }] })).marked, 1);
let r = (await d('records_page', {})).find(x => x.id === id);
assert.ok(r.printed.bundle.at && r.printed.bundle.by === 'owner' && !r.printed.claim, JSON.stringify(r.printed));
await d('mark_printed', { items: [{ id, kind: 'bundle' }], printed: false });
r = (await d('records_page', {})).find(x => x.id === id);
assert.deepEqual(r.printed, {});
await assert.rejects(d('mark_printed', { items: [{ id, kind: 'nope' }] }));
// The delivery each file came in (owner, 24 November 2026: the folders of «أوامر الأداء» as sections of التحصيل): set
// where none is recorded, kept when set again, changed only when asked; the file's own revision untouched.
await db.exec('reset role');await db.exec(fs.readFileSync('supabase/migrations/20270105000000_collection_deliveries.sql','utf8'));await db.exec('set role anon'); // safe to run again
const other = crypto.randomUUID();
await d('save_record', { record: { id: other, workspace: 'collections', kind: 'file', caseId: '', subjectId: '', revision: 0, payload: { code: 'X-2', company: 'شركة', defendant: 'خصم آخر', amount: '2' } } });
const before = (await d('records_page', {})).find(x => x.id === id).revision;
assert.equal(r.delivery, '', 'None yet');
assert.equal((await d('set_delivery', { items: [id, other], delivery: 'تسليم عدد 2 امر اداء 13-10-2026' })).set, 2);
assert.equal((await d('set_delivery', { items: [id], delivery: 'تسليم آخر' })).set, 0, 'Kept: set already');
r = (await d('records_page', {})).find(x => x.id === id);
assert.equal(r.delivery, 'تسليم عدد 2 امر اداء 13-10-2026'); assert.equal(r.revision, before, 'The file itself is not changed');
assert.equal((await d('set_delivery', { items: [id], delivery: 'تسليم آخر', replace: true })).set, 1, 'Changed when asked');
assert.equal((await d('records_page', {})).find(x => x.id === id).delivery, 'تسليم آخر');
await assert.rejects(d('set_delivery', { items: [id], delivery: '  ' }), /اسم التسليم/);
await assert.rejects(d('set_delivery', { items: [crypto.randomUUID()], delivery: 'x' }));
console.log('Passed printed marks: each paper marked printed with when and by whom, taken back, bad kinds refused; each file\'s delivery recorded once, changed only when asked.');
