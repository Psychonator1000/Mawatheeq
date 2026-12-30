// Alerts on a phone while the app is closed (owner, 30 December 2026): who is told what and when, from the real database
// functions; the sealing against the standard's own example (RFC 8291, appendix A); and the round that sends them.
import fs from 'node:fs';import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { deliver, fromBase64Url, knownService, makeKeys, round, seal, signature, toBase64Url } from '../supabase/functions/push/core.ts';

// ---- The sealing ----
{
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', b = fromBase64Url(pub), curve = { name: 'ECDH', namedCurve: 'P-256' };
  const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(b.slice(1, 33)), y: toBase64Url(b.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', ext: true };
  const own = { publicKey: await crypto.subtle.importKey('raw', b, curve, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk, curve, true, ['deriveBits']) };
  const sealed = await seal({ p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, 'When I grow up, I want to be a watermelon', own, fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'));
  assert.equal(toBase64Url(sealed), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'Sealed as the standard seals it');
  const keys = await makeKeys(), said = await signature('https://fcm.googleapis.com/fcm/send/x', keys, 'https://app.mawatheeq.net'), [head, body, sign] = said.match(/t=([^,]+)/)[1].split('.');
  const k = await crypto.subtle.importKey('raw', fromBase64Url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, fromBase64Url(sign), new TextEncoder().encode(head + '.' + body)), 'Signed with the office\'s key');
  assert.equal(JSON.parse(Buffer.from(body, 'base64url')).aud, 'https://fcm.googleapis.com');
  for (const [url, ok] of [['https://web.push.apple.com/abc', true], ['https://updates.push.services.mozilla.com/wpush/v2/x', true], ['https://jmt17.google.com/fcm/send/x', true], ['https://evil.example/fcm.googleapis.com', false], ['http://fcm.googleapis.com/x', false], ['https://fcm.googleapis.com.evil.example/x', false]]) assert.equal(knownService(url), ok, url);
}

// ---- The office ----
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security; grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;`);
const DIR = 'supabase/migrations/', files = fs.readdirSync(DIR).filter(x => x.endsWith('.sql')).sort();
for (const f of files) await db.exec(fs.readFileSync(DIR + f, 'utf8'));
await db.exec(fs.readFileSync(DIR + files.find(f => f.endsWith('_phone_alerts.sql')), 'utf8')); // Safe to run again.
const people = [['owner', 'مدير المكتب', 'owner'], ['salem', 'سالم التجربة', 'editor'], ['badr', 'بدر التجربة', 'editor'], ['clerk', 'كاتب التجربة', 'editor']];
for (const [u, name] of people) await db.query(`insert into mawatheeq_private.accounts(username,display_name,password_hash,must_change_password) values($1,$2,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)`, [u, name]);
for (const [u, , role] of people) await db.query('insert into public.mawatheeq_members(user_id,role) select id,$2 from mawatheeq_private.accounts where username=$1', [u, role]);
for (const u of ['salem', 'badr', 'clerk']) await db.query(`insert into mawatheeq_private.member_access(user_id,permissions) select id,'{"sections":["overview","cases","deadlines","work","daily"],"caseScope":"all","caseIds":[],"canEdit":true}' from mawatheeq_private.accounts where username=$1`, [u]);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0], all = async (sql, args = []) => (await db.query(sql, args)).rows;
const id = Object.fromEntries((await all('select username,id from mawatheeq_private.accounts')).map(r => [r.username, r.id]));
const as = async (role, fn, args) => { await db.exec('set role ' + role); try { return (await db.query(`select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) r`, args)).rows[0].r; } finally { await db.exec('reset role'); } };
const token = {}; for (const [u] of people) token[u] = (await as('anon', 'mawatheeq_local_login', [u, 'Synthetic-password-123'])).token;
const ask = (u, action, data = {}) => as('anon', 'mawatheeq_push_request', [token[u], action, JSON.stringify(data)]);
const phone = async n => { const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + n, p256dh: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), auth: toBase64Url(crypto.getRandomValues(new Uint8Array(16))), name: n }; };

// ---- A phone turned on, its choices, and what is refused ----
const p1 = await phone('salem-1'), p2 = await phone('badr-1');
let s = await ask('salem', 'get'); assert.equal(s.here, false); assert.deepEqual(s.choices, { tomorrow: true, tomorrowAt: '19:00', unrecorded: true, unrecordedAt: '15:00', assigned: true, deadline: true });
s = await ask('salem', 'add', p1); assert.equal(s.here, true); assert.equal((await ask('salem', 'get')).here, false, 'Answers for the phone that asks');
await ask('badr', 'add', p2);
await assert.rejects(ask('salem', 'add', { ...p1, endpoint: 'https://evil.example/x' }), /تعذر تشغيل/, 'Only the browsers\' own services');
await assert.rejects(ask('salem', 'choose', { tomorrowAt: '25:00' }), /الوقت/); await assert.rejects(as('anon', 'mawatheeq_push_request', ['0'.repeat(64), 'get', '{}']), /انتهت الجلسة/);
await assert.rejects(as('anon', 'mawatheeq_push_service', ['take', '{}']), /permission denied/); await assert.rejects(as('service_role', 'mawatheeq_push_service', ['take', '{"secret":"x"}']), /غير مسموح/);

// ---- Cases and the calendar ----
const D = '2027-02-10', T = '2027-02-11';
const addCase = (cid, code, lawyer, procedures = [], more = {}) => db.query('insert into public.mawatheeq_cases(id,payload) values($1,$2)', [cid, JSON.stringify({ id: cid, code, client: 'موكل سري', opponent: 'خصم سري', lawyer, procedures, ...more })]);
await addCase('a1', '5382', 'سالم التجربة'); await addCase('a2', '5421', 'سالم التجربة'); await addCase('a3', '5265', 'بدر التجربة'); await addCase('a4', '6001', 'سالم التجربة', [{ id: 'x', kind: 'جلسة تأجيل', date: '2027-01-20', followup: T, nextTime: '10:00', court: 'حولي · الدور 2 · غرفة 9' }]);
const hearing = (caseId, dueDate, over = {}) => ({ kind: 'hearing', title: 'جلسة', caseId, status: 'open', dueDate, dueTime: '', location: '', assigneeId: '', ...over });
const addWork = async (payload, by = 'owner') => (await one('insert into mawatheeq_private.work_items(id,payload,created_by,updated_by) values(gen_random_uuid(),$1,$2,$2) returning id', [JSON.stringify(payload), id[by]])).id;
const box = async u => all('select b.* from mawatheeq_private.push_box b join mawatheeq_private.push_devices d on d.id=b.device_id where d.user_id=$1 order by b.id', [id[u]]);
const fill = at => db.query('select mawatheeq_private.push_fill($1::timestamp)', [at]), clear = () => db.exec('delete from mawatheeq_private.push_box; delete from mawatheeq_private.push_given; update mawatheeq_private.push_choices set tomorrow_day=null,unrecorded_day=null,deadline_day=null');
const now = await addWork(hearing('a1', D, { dueTime: '09:00', location: 'الرقعى · الدور 3 · غرفة 54' }), 'owner'); // Nobody named: the case's lawyer goes.
await addWork(hearing('a2', T, { dueTime: '08:30', location: 'الأحمدى · الدور 1 · غرفة 8', assigneeId: id.salem }));
await addWork(hearing('a3', T, { dueTime: '11:00', assigneeId: id.salem })); await clear();
assert.equal((await one('select (select count(*) from public.mawatheeq_cases)::int n')).n, 4);

// The evening before, once, within its time.
await fill(D + ' 18:59'); assert.equal((await box('salem')).length, 0); await fill(D + ' 19:00'); await fill(D + ' 19:01');
let b = await box('salem'); assert.equal(b.length, 1); assert.equal(b[0].title, 'غداً 3 جلسات'); assert.equal(b[0].body, 'أولها 8:30 ص في الأحمدي، الدور 1، مكتب 8'); assert.equal((await box('badr')).length, 0, 'Another is named on 5265\'s sitting'); 
// Without an hour for each, the first is the one the day's page lists first: by courthouse, floor and office, the experts last.
await db.query("update mawatheeq_private.work_items set payload=payload||'{\"dueTime\":\"\"}' where payload->>'caseId'='a2'"); await addCase('a5', '7001', 'سالم التجربة'); await addWork(hearing('a5', T, { location: 'الأحمدى · الدور 10 · غرفة 2', assigneeId: id.salem })); await addCase('a6', '7002', 'سالم التجربة'); await addWork(hearing('a6', T, { dueTime: '09:30', location: 'إدارة الخبراء · خبراء الأحمدى · الدور 1', assigneeId: id.salem }));
await clear(); await fill(D + ' 19:00'); b = await box('salem'); assert.deepEqual([b[0].title, b[0].body], ['غداً 5 جلسات', 'أولها في الأحمدي، الدور 1، مكتب 8']);
assert.deepEqual((await all('select code from mawatheeq_private.push_sittings($1,$2)', [id.salem, T])).map(x => x.code), ['5421', '7001', '6001', '5265', '7002']);
await clear(); await fill(D + ' 22:30'); assert.equal((await box('salem')).length, 0, 'Not hours late');
await ask('salem', 'choose', { tomorrowAt: '22:00' }); await fill(D + ' 21:59'); assert.equal((await box('salem')).length, 0); await fill(D + ' 22:01'); assert.equal((await box('salem')).length, 1, 'A late hour chosen is kept, though its time runs past midnight'); await ask('salem', 'choose', { tomorrowAt: '19:00' });

// The day's sitting without a result.
await clear(); await fill(D + ' 15:00'); b = await box('salem'); assert.deepEqual([b.length, b[0].title, b[0].body], [1, 'جلسة اليوم بلا نتيجة', 'القضية 5382. اضغط لتسجيل قرارها']);
await clear(); await db.query(`update mawatheeq_private.work_items set payload=payload||'{"status":"done"}' where id=$1`, [now]); await fill(D + ' 15:00'); assert.equal((await box('salem')).length, 0, 'Recorded');

// Given to someone: at once, together, and never what one gives oneself.
await clear(); const g1 = await addWork(hearing('a2', '2027-02-14', { assigneeId: id.badr, location: 'الرقعى · الدور 5 · غرفة 54' })); await addWork(hearing('a3', '2027-02-15', { assigneeId: id.badr }), 'badr');
await fill(D + ' 12:00'); assert.equal((await box('badr')).length, 0, 'The hand that gives rests first'); const settle = () => db.exec("update mawatheeq_private.push_given set at=at-interval '1 minute'"); await settle(); await fill(D + ' 12:00');
b = await box('badr'); assert.deepEqual(b.map(x => [x.title, x.body]), [['أُسندت إليك جلسة', 'القضية 5421 · الأحد 14/2 · الرقعي، الدور 5، مكتب 54']]);
await clear(); await db.query(`update mawatheeq_private.work_items set payload=payload||jsonb_build_object('clerkId',$2::text),updated_by=$3 where id=$1`, [g1, id.salem, id.owner]); await addWork({ kind: 'task', title: 'سر', status: 'open', dueDate: '2027-02-12', assigneeId: id.salem }); await settle(); await fill(D + ' 12:01');
b = await box('salem'); assert.deepEqual(b.map(x => [x.title, x.body]), [['أُسندت إليك متابعة قرار جلسة ومهمة', 'أقربها الجمعة 12/2']]); assert.equal((await box('badr')).length, 0, 'Already theirs');

// An appeal date ten, five and one days ahead, to the case's lawyer.
await clear(); for (const [c, d, left] of [['a3', '2027-02-15', 5], ['a1', '2027-02-11', 1], ['a2', '2027-02-14', 4]]) await db.query("update mawatheeq_private.case_list set state=coalesce(state,'{}')||jsonb_build_object('due',$2::text,'remaining',$3::int) where id=$1", [c, d, left]);
await fill(D + ' 08:59'); assert.equal((await box('badr')).length, 0); await fill(D + ' 09:00');
assert.deepEqual((await box('badr')).map(x => [x.title, x.body]), [['مهلة طعن تقترب', 'القضية 5265 · بقي 5 أيام']]); assert.deepEqual((await box('salem')).map(x => x.body), ['القضية 5382 · آخر يوم غداً']);

// Turned off: that kind stays silent; nothing anywhere carries a name.
await clear(); await ask('salem', 'choose', { tomorrow: false, deadline: false, unrecordedAt: '16:00' }); await fill(D + ' 19:00'); await fill(D + ' 09:00'); assert.equal((await box('salem')).length, 0);
await ask('salem', 'choose', { tomorrow: true, deadline: true }); await fill(D + ' 19:00'); await fill(D + ' 09:00'); assert.ok(!(await all('select title,body from mawatheeq_private.push_box')).some(x => /سري|خصم|موكل|سر$/.test(x.title + x.body)), 'No client on a locked screen');

// Once full access is from the office only, a phone is told what its person may see outside, here nothing.
await db.exec('update mawatheeq_private.device_settings set enforce=true'); await clear(); await fill(D + ' 21:30'); assert.equal((await box('salem')).length, 0);
await db.exec('update mawatheeq_private.device_settings set enforce=false'); await clear(); await fill(D + ' 21:30'); assert.equal((await box('salem')).length, 1);

// ---- The round that sends ----
const secret = (await one('select secret from mawatheeq_private.push_office')).secret, rpc = (a, d) => as('service_role', 'mawatheeq_push_service', [a, JSON.stringify(d)]), again = () => db.exec("update mawatheeq_private.push_box set taken_at=taken_at-interval '1 minute'");
let seen = [], answer = 201; const send = async (url, o) => { seen.push([url, o]); return new Response(null, { status: typeof answer === 'function' ? answer(url) : answer }); };
await clear(); await fill(D + ' 21:30'); answer = 500; let r = await round(rpc, secret, 'https://app.mawatheeq.net', send); assert.deepEqual(r, { sent: 0, gone: 0, failed: 1 });
assert.equal((await round(rpc, secret, 'x', send)).failed, 0, 'Not taken twice at once'); await again(); answer = 201; r = await round(rpc, secret, 'https://app.mawatheeq.net', send); assert.equal(r.sent, 1, 'Tried again');
assert.equal(seen.at(-1)[0], p1.endpoint); assert.equal(seen.at(-1)[1].headers['Content-Encoding'], 'aes128gcm'); assert.match(seen.at(-1)[1].headers.Authorization, /^vapid t=/);
const key = (await ask('salem', 'get')).key; assert.match(key, /^B[\w-]{86}$/); assert.ok(!JSON.stringify(await ask('salem', 'get')).includes('"d"'), 'The private half never leaves');
await again(); assert.deepEqual(await round(rpc, secret, 'x', send), { sent: 0, gone: 0, failed: 0 }); assert.equal((await ask('salem', 'get')).key, key, 'One pair for good');
await ask('salem', 'try', { endpoint: p1.endpoint }); answer = 410; assert.equal((await round(rpc, secret, 'https://app.mawatheeq.net', send)).gone, 1); assert.equal((await ask('salem', 'get')).devices.length, 0, 'A phone that turned them off is forgotten');
assert.equal(await deliver({ endpoint: 'https://evil.example/x', p256dh: p1.p256dh, auth: p1.auth }, { title: '', body: '', view: '', tag: '' }, await makeKeys(), 'x', () => { throw new Error('written to'); }), 'gone');

// A phone tells one person: whoever turned the alerts on last. A closed account and a client's are told nothing.
await ask('salem', 'add', p1); await ask('badr', 'add', p1); assert.equal((await ask('salem', 'get')).devices.length, 0); assert.equal((await ask('badr', 'get')).devices.length, 2);
await ask('badr', 'remove', { endpoint: p1.endpoint }); assert.equal((await ask('badr', 'get')).devices.length, 1);
await clear(); await db.query('update mawatheeq_private.accounts set enabled=false where id=$1', [id.badr]); await fill(D + ' 09:00'); assert.equal((await box('badr')).length, 0);
await db.query('select mawatheeq_private.push_tick()');
console.log('Phone alerts: verified');
