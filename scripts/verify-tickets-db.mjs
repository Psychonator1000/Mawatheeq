// «الطلبات» (owner, 17 November 2026): anyone asks; each sees only their own requests and their answers; whoever holds
// the «tickets» power (the owner always, the boss when given it) sees and moves every request. Synthetic accounts only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { askedWhere, ticketCounts, ticketRest, ticketStamp, ticketTitle, ticketWhen } from '../lib/ticket-words.ts';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
const migrations = fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort();
for (const file of migrations) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
// Safe to run again.
await db.exec(fs.readFileSync('supabase/migrations/20261223000000_tickets.sql', 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const login = username => rpc('mawatheeq_local_login', [username, 'Synthetic-password-123']);
const owner = await login('owner');
const ids = {};
async function member(username, permissions) {
  await db.exec('reset role');
  const m = (await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id", [username])).rows[0];
  ids[username] = m.id;
  await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); await db.exec('set role anon');
  await rpc('mawatheeq_office_request', [owner.token, 'set_member_access', JSON.stringify({ id: m.id, revision: 0, permissions })]);
  return login(username);
}
const basic = { sections: ['collections'], caseScope: 'selected', caseIds: [], canEdit: false, canExport: false };
const lawyer = await member('lawyer_a', basic);
const clerk = await member('clerk_b', basic);
const boss = await member('boss_c', { ...basic, adminPowers: ['tickets'] });
const tk = (s, action, data = {}) => rpc('mawatheeq_ticket_request', [s.token, action, JSON.stringify(data)]);
const refused = (p, re) => assert.rejects(p, e => (re ? re.test(e.message) : true));

// The owner holds the new power; it can be given and is checked like the others.
await db.exec('reset role');
assert.ok((await db.query("select mawatheeq_private.admin_powers(id) ? 'tickets' ok from mawatheeq_private.accounts where username='owner'")).rows[0].ok);
assert.ok((await db.query("select mawatheeq_private.admin_powers($1) ? 'tickets' ok", [ids.boss_c])).rows[0].ok, 'Given to the boss');
await db.exec('set role anon');
await refused(rpc('mawatheeq_office_request', [boss.token, 'set_member_access', JSON.stringify({ id: ids.clerk_b, revision: 1, permissions: { ...basic, adminPowers: ['tickets'] } })]), /صلاحية|لا تملك|لا يمكنك|متاحة لمسؤول/);

assert.equal((await tk(lawyer, 'summary')).admin, false);
assert.equal((await tk(boss, 'summary')).admin, true);
assert.equal((await tk(owner, 'summary')).admin, true);

// Asking.
await refused(tk(lawyer, 'create', { body: '   ' }), /اكتب/);
await refused(tk(lawyer, 'create', { body: 'x', kind: 'nonsense' }), /غير صالح/);
const a = await tk(lawyer, 'create', { body: 'الرول يطبع بخط صغير', kind: 'app', context: { page: '#roll', error: 'none' } });
const b = await tk(clerk, 'create', { body: 'الطابعة في الطابق الثاني لا تعمل', kind: 'it', urgent: true });
assert.ok(a.id && b.id);

// Each person sees only their own; the queue sees both.
const mine = await tk(lawyer, 'list');
assert.deepEqual(mine.tickets.map(t => t.id), [a.id]); assert.equal(mine.admin, false);
const queue = await tk(boss, 'list');
assert.deepEqual(queue.tickets.map(t => t.id).sort(), [a.id, b.id].sort());
assert.equal(queue.tickets[0].id, b.id, 'Urgent first');
assert.equal(queue.counts.new, 2);
assert.equal((await tk(boss, 'list', { scope: 'mine' })).tickets.length, 0, 'The boss\'s own requests alone');
await refused(tk(lawyer, 'get', { id: b.id }), /صلاحية/);
await refused(tk(lawyer, 'note', { id: b.id, body: 'hi' }), /صلاحية/);
await refused(tk(lawyer, 'file_upload', { id: b.id, name: 'x.png', size: 10, mime: 'image/png' }), /صلاحية/);

// Where it was asked from is for the queue only.
assert.equal((await tk(lawyer, 'get', { id: a.id })).context.page, undefined);
assert.equal((await tk(boss, 'get', { id: a.id })).context.page, '#roll');
assert.equal((await tk(boss, 'summary')).unread, 1, 'Opening one leaves the other new');

// Moving: only the queue's people; the asker may withdraw their own new request.
await refused(tk(lawyer, 'status', { id: a.id, status: 'done' }), /صلاحية/);
await tk(owner, 'status', { id: a.id, status: 'doing', note: 'أعمل عليه' });
let got = await tk(lawyer, 'get', { id: a.id });
assert.equal(got.status, 'doing'); assert.equal(got.handledBy, 'owner');
assert.deepEqual(got.thread.map(n => [n.kind, n.status, n.body]), [['status', 'doing', 'أعمل عليه']]);
assert.equal((await tk(lawyer, 'summary')).unread, 0, 'Read on opening');
await tk(owner, 'status', { id: a.id, status: 'done' });
assert.equal((await tk(lawyer, 'summary')).unread, 1, 'The asker hears it is done');
assert.equal((await tk(lawyer, 'list')).tickets.length, 0, 'Done leaves the open list');
assert.equal((await tk(lawyer, 'list', { status: 'closed' })).tickets[0].status, 'done');
await refused(tk(clerk, 'status', { id: b.id, status: 'doing' }), /صلاحية/);
const c = await tk(clerk, 'create', { body: 'لا داعي', kind: 'other' });
await tk(clerk, 'status', { id: c.id, status: 'declined' });
assert.equal((await tk(clerk, 'get', { id: c.id })).status, 'declined');

// Replies both ways.
await tk(clerk, 'note', { id: b.id, body: 'ما زالت لا تعمل' });
await tk(boss, 'note', { id: b.id, body: 'سأرسل الفني' });
got = await tk(clerk, 'get', { id: b.id });
assert.deepEqual(got.thread.map(n => [n.by, n.mine]), [['clerk_b', true], ['boss_c', false]]);

// Attachments: types, size, five a request, only to one's own request or the queue's.
await refused(tk(clerk, 'file_upload', { id: b.id, name: 'x.exe', size: 10, mime: 'application/x-msdownload' }), /غير مدعوم/);
await refused(tk(clerk, 'file_upload', { id: b.id, name: 'big.png', size: 6 * 1024 * 1024, mime: 'image/png' }), /5 ميغابايت/);
const up = await tk(clerk, 'file_upload', { id: b.id, name: 'shot.png', size: 1000, mime: 'image/png' });
assert.match(up.path, new RegExp('^tickets/' + b.id + '/'));
assert.equal((await tk(boss, 'file_download', { path: up.path })).path, up.path);
await refused(tk(lawyer, 'file_download', { path: up.path }), /صلاحية/);
for (let i = 0; i < 4; i++) await tk(clerk, 'file_upload', { id: b.id, name: 'p' + i + '.png', size: 1000, mime: 'image/png' });
await refused(tk(clerk, 'file_upload', { id: b.id, name: 'six.png', size: 1000, mime: 'image/png' }), /خمسة/);
await refused(tk(lawyer, 'file_forget', { path: up.path }), /صلاحية/);
await tk(clerk, 'file_forget', { path: up.path });
assert.equal((await tk(boss, 'get', { id: b.id })).attachments.length, 4);

// A switched session carries no queue.
await db.exec('reset role');
await db.query("update mawatheeq_private.sessions set impersonated_by=(select id from mawatheeq_private.accounts where username='owner') where token_hash=extensions.digest($1,'sha256')", [boss.token]);
await db.exec('set role anon');
assert.equal((await tk(boss, 'summary')).admin, false);
await refused(tk(boss, 'get', { id: a.id }), /صلاحية/);

await refused(tk({ token: 'not-a-session' }, 'summary'));
await db.exec('reset role');
for (const table of ['tickets', 'ticket_notes', 'ticket_files', 'ticket_seen']) {
  await assert.rejects(db.query(`set role anon; select * from mawatheeq_private.${table}`), `${table} is closed`);
  await db.exec('reset role');
}
// Every entry point returns «changed elsewhere» once as a conflict instead of letting the API layer retry it without end
// (owner, 19 November 2026: one stale save of a day's report kept the database at full load for hours).
{const open=(await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'mawatheeq\\_%' and pg_get_function_identity_arguments(p.oid) like '%p_action text%' and p.prosrc not like '%serialization_failure%' order by 1")).rows.map(r=>r.proname);
 assert.deepEqual(open, [], 'Entry points without the conflict guard: ' + open.join(', '));}
// What the window says of a request (30 December 2026): its first sentence as the heading, the whole text under it only when there is more.
{const long='الطابعة لا تطبع الحوافظ منذ الصباح. تظهر رسالة خطأ.';assert.deepEqual([ticketTitle(long),ticketRest(long)],['الطابعة لا تطبع الحوافظ منذ الصباح',long]);
 assert.deepEqual([ticketTitle('أحتاج خانة لرقم السيارة.'),ticketRest('أحتاج خانة لرقم السيارة.')],['أحتاج خانة لرقم السيارة',''],'A short one is not written twice');
 assert.equal(ticketTitle('نسخة 2.5 من الكشف\nمع الختم'),'نسخة 2.5 من الكشف');assert.ok(ticketTitle('كلمة '.repeat(60)).length<=91);assert.equal(ticketRest('كلمة '.repeat(60)),'كلمة '.repeat(60).trim());
 assert.equal(ticketCounts({new:2,doing:1,done:0,declined:0}),'طلبان جديدان، وطلب واحد قيد العمل.');assert.equal(ticketCounts({new:0,doing:12,done:3,declined:1}),'12 طلباً قيد العمل. تم: 3 · مرفوض: 1.');assert.equal(ticketCounts({new:0,doing:0,done:0,declined:0}),'لا طلبات مفتوحة.');
 assert.equal(askedWhere({place:'المستندات',page:'#documents'},'القضايا'),'من صفحة «المستندات» في القضايا');assert.equal(askedWhere({page:'#'},'المحاسبة'),'من مساحة المحاسبة');assert.equal(askedWhere({page:'#cases'},'الموارد البشرية'),'من مساحة الموارد البشرية','The address may be left from another workspace');assert.equal(askedWhere({}),'');
 // The days are Kuwait's, whatever the computer's clock is set to.
 const now=new Date('2026-12-31T06:00:00Z');assert.match(ticketStamp('2026-12-31T05:42:00Z',now),/^8:42/);assert.equal(ticketStamp('2026-12-30T21:30:00Z',now).startsWith('12:30'),true);assert.equal(ticketStamp('2026-12-30T20:30:00Z',now),'أمس');assert.equal(ticketStamp('2026-12-28T09:00:00Z',now),'28/12');assert.equal(ticketStamp('2025-12-28T09:00:00Z',now),'28/12/2025');
 assert.match(ticketWhen('2026-12-31T05:42:00Z',now),/^اليوم 8:42/);assert.match(ticketWhen('2026-12-28T09:00:00Z',now),/^28\/12 12:00/);}
console.log('Passed tickets: own requests only, the queue for the tickets power, status by the queue, replies, five checked attachments, switched sessions excluded, tables closed.');
