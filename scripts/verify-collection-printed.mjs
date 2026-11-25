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
// A delivery's orders read by several office computers at once (owner, 25 November 2026: «faster to work with … if
// you're going to sacrifice quality then I'd rather not»): each order taken by one computer at a time, the next one to
// the next computer; given back, or left by a computer that stopped answering, it is free again; told as read or not.
await db.exec('reset role');await db.exec(fs.readFileSync('supabase/migrations/20270106000000_order_readings.sql','utf8'));await db.exec('set role anon'); // safe to run again
const deliv = 'تسليم عدد 3 امر اداء 25-11-2026';
assert.equal((await d('reading_add', { delivery: deliv, files: ['111111111.pdf', '222222222.pdf', '333333333.pdf'] })).added, 3);
assert.equal((await d('reading_add', { delivery: deliv, files: ['111111111.pdf'] })).added, 0, 'Not added twice');
await assert.rejects(d('reading_add', { delivery: deliv, files: ['../x.pdf'] }), /اسم أمر/);
await assert.rejects(d('reading_add', { delivery: deliv, files: ['x.docx'] }), /اسم أمر/);
await assert.rejects(d('reading_take', {}), /جهاز/);
const a1 = await d('reading_take', { device: 'pc-a' }), b1 = await d('reading_take', { device: 'pc-b' }), a2 = await d('reading_take', { device: 'pc-a' });
assert.deepEqual([a1.file, b1.file, a2.file], ['111111111.pdf', '222222222.pdf', '333333333.pdf'], 'Each order to one computer');
assert.equal((await d('reading_take', { device: 'pc-c' })).id, null, 'Nothing left to take');
let st = (await d('reading_state', {})).deliveries.find(x => x.delivery === deliv);
assert.deepEqual([st.waiting, st.reading, st.computers, st.done, st.failed], [0, 3, 2, 0, 0]);
await d('reading_done', { id: a1.id, outcome: 'made' });
await d('reading_done', { id: b1.id, error: 'لم يُقرأ شيء من هذا الملف.' });
await d('reading_release', { id: a2.id });
await assert.rejects(d('reading_done', { id: a2.id, outcome: 'nope' }), /نتيجة/);
st = (await d('reading_state', { delivery: deliv }));
assert.deepEqual(st.files.map(f => [f.file, f.status]), [['111111111.pdf', 'done'], ['222222222.pdf', 'failed'], ['333333333.pdf', 'waiting']]);
assert.equal(st.files[1].error, 'لم يُقرأ شيء من هذا الملف.');
// Read by another computer meanwhile: a late report changes nothing.
await d('reading_done', { id: a1.id, error: 'late' });
assert.equal((await d('reading_state', { delivery: deliv })).files[0].status, 'done');
// One not read is tried again when added again; one read is not.
assert.equal((await d('reading_add', { delivery: deliv, files: ['111111111.pdf', '222222222.pdf'] })).added, 1);
// Left by a computer that stopped answering: free again once its time runs out, and after three such tries, told as not read.
await db.exec('reset role');await db.exec(`update mawatheeq_private.order_readings set status='taken',device='gone',taken_until=now()-interval '1 minute',tries=1 where file_name='333333333.pdf'`);await db.exec('set role anon');
assert.equal((await d('reading_take', { device: 'pc-b', delivery: deliv })).file, '333333333.pdf', 'Taken over from the computer that left (the oldest first)');
assert.equal((await d('reading_take', { device: 'pc-a', delivery: deliv })).file, '222222222.pdf', 'Then the order added again');
await db.exec('reset role');await db.exec(`update mawatheeq_private.order_readings set taken_until=now()-interval '1 minute',tries=3 where file_name='333333333.pdf'`);await db.exec('set role anon');
assert.equal((await d('reading_take', { device: 'pc-b', delivery: deliv })).id, null);
assert.equal((await d('reading_state', { delivery: deliv })).files[2].status, 'failed', 'Three tries: told as not read');
// Only who may change collection files.
await db.exec('reset role');await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('viewer',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)");await db.exec('set role anon');
const v = await rpc('mawatheeq_local_login', ['viewer', 'Synthetic-password-123']);
await assert.rejects(rpc('mawatheeq_department_request', [v.token, 'reading_take', JSON.stringify({ workspace: 'collections', device: 'x' })]));
console.log('Passed printed marks: each paper marked printed with when and by whom, taken back, bad kinds refused; each file\'s delivery recorded once, changed only when asked; a delivery\'s orders shared between computers, one each, taken over when one stops, told as read or not.');
