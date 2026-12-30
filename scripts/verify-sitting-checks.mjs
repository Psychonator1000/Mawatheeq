// «مطابقة الجلسات»: three working days after a sitting, what the case says of it is held against the court. Only whoever
// holds the right sees it; a mistake is put right in the case and on the calendar, and whoever entered it is told until
// they read it; nobody else reads whose it was. Then the page's own rules. Synthetic data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { byPerson, counts, datesIn, lastCheckable, ofDay, placeOf, standing, unfinished, warningFor, whoseMistake } from '../lib/sitting-checks.ts';
import { buildNotices } from '../lib/notifications.ts';
import { liveTopicOf } from '../lib/live-topics.ts';

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to anon,authenticated,service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated;
`);
for (const f of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const office = (p, action, data = {}) => rpc('mawatheeq_office_request', [p.token, action, JSON.stringify(data)]);
const daily = (p, action, data = {}) => rpc('mawatheeq_daily_request', [p.token, action, JSON.stringify(data)]);
const login = username => rpc('mawatheeq_local_login', [username, 'Synthetic-password-123']);
const asRoot = async (q, args) => { await db.exec('reset role'); try { return (await db.query(q, args)).rows; } finally { await db.exec('set role anon'); } };
const denied = fn => assert.rejects(fn, e => e.code === '42501'), stale = fn => assert.rejects(fn, e => e.code === 'PT409');
const owner = await login('owner');
async function member(username, extra = {}) {
  const [m] = await asRoot("insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false,$2) returning id", [username, extra.name || username]);
  await asRoot("insert into public.mawatheeq_members(user_id,role) values($1,'editor')", [m.id]); delete extra.name;
  await office(owner, 'set_member_access', { id: m.id, revision: 0, permissions: { sections: ['cases', 'work', 'daily'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false, ...extra } });
  return { id: m.id, token: (await login(username)).token };
}
const access = async p => (await rpc('mawatheeq_local_request', [p.token, 'access', '{}'])).adminPowers || [];
const checker = await member('checker', { adminPowers: ['check'] }), reader = await member('reader', { canEdit: false, adminPowers: ['check'] }), manager = await member('manager', { adminPowers: ['settings', 'staff', 'roll'] });
const talal = await member('talal', { name: 'طلال فهد' }), noura = await member('noura', { name: 'نورة سالم' });
assert.deepEqual(await access(checker), ['check']); assert.ok(!(await access(manager)).includes('check'), 'The office settings do not bring it');

// ── A day of sittings ──
const [{ today }] = await asRoot("select (now() at time zone 'Asia/Kuwait')::date::text today"), plus = (d, n) => { const x = new Date(d + 'T12:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const day = plus(today, -9), after = n => plus(day, n);
const said = (id, over = {}) => ({ id, date: day, kind: 'جلسة', venue: 'المحكمة', court: '', decision: 'تأجيل للاطلاع والرد', text: 'تأجيل للاطلاع والرد — للتعقيب', followup: '', nextTime: '', recordedBy: 'طلال فهد', source: 'إدخال يدوي', ...over });
const put = c => rpc('mawatheeq_local_request', [owner.token, 'save_case', JSON.stringify({ case: { autoNumber: '', client: 'موكل تجريبي', clientGroup: 'موكل تجريبي', opponent: 'خصم تجريبي', type: '', outcome: 'غير محدد', date: '', archived: false, procedures: [], ...c } })]);
const kase = async id => (await asRoot('select payload from public.mawatheeq_cases where id=$1', [id]))[0].payload;
const booked = async (caseId, dueDate, made, over = {}) => { const id = crypto.randomUUID(), w = { id, caseId, title: 'جلسة · أول درجة', kind: 'hearing', dueDate, dueTime: '', assigneeId: '', priority: 'normal', status: 'open', location: 'الرقعى · ت كلى / 26 · قاعة 51 · الدور 12', notes: '', completionNote: '', remindDays: 1, checklist: [], ...over };
  await asRoot("insert into mawatheeq_private.work_items(id,payload,revision,created_by,updated_by,created_at) values($1,$2,1,$3,$3,($4||' 12:00+03')::timestamptz)", [id, JSON.stringify(w), talal.id, made]); return id; };
const roll = 'من رول الجلسات · الغرض: للتعقيب';
await put({ id: 'c-1', code: '8001', autoNumber: '270008001', procedures: [said('p1', { followup: after(12) })] }); const [wrongRow] = [await booked('c-1', after(12), after(1))]; await booked('c-1', after(19), after(2), { notes: roll });
await put({ id: 'c-2', code: '8002', autoNumber: '270008002' }); const open2 = await booked('c-2', day, after(-20), { assigneeId: noura.id }); await booked('c-2', after(20), after(2), { notes: 'من رول الجلسات · الغرض: للحكم · رقم الدور: 7' });
await put({ id: 'c-3', code: '8003', autoNumber: '270008003', procedures: [said('p3', { followup: after(14), recordedBy: 'رول الجلسات', source: 'رول الجلسات' })] });
// Known to the roll before the sitting: another appointment, and no word on what was decided.
await put({ id: 'c-4', code: '8004', autoNumber: '270008004', procedures: [said('p4', { decision: '', text: 'القرار آخر الجلسة' })] }); await booked('c-4', after(30), after(-5), { notes: roll });
// Before the court again since: the next date is that later sitting's.
await put({ id: 'c-5', code: '8005', autoNumber: '270008005', procedures: [said('p5', { followup: after(3) }), said('p5b', { date: after(3), followup: after(40) })] }); await booked('c-5', after(40), after(4), { notes: roll });
// In court and before the experts on one day; only the calendar says what came of the second.
await put({ id: 'c-6', code: '8006', autoNumber: '270008006', procedures: [said('p6', { followup: after(15) })] }); await booked('c-6', day, after(-9), { status: 'done' }); await booked('c-6', day, after(-9), { title: 'جلسة خبراء · أول درجة', location: 'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3', status: 'done', completionNote: 'قُدمت المستندات' });
// Awaited by the case alone, with no line on the calendar; and a judgment that is in the case without its sitting.
await put({ id: 'c-7', code: '8007', autoNumber: '270008007', lawyer: 'نورة سالم', procedures: [said('p7', { date: after(-14), followup: day })] });
await put({ id: 'c-8', code: '8008', autoNumber: '270008008', date: day, outcome: 'لصالحنا', type: 'حكم أول درجة' }); await booked('c-8', day, after(-9));
await put({ id: 'c-9', code: '8009', autoNumber: '270008009' }); await booked('c-9', day, after(-9), { status: 'cancelled' });

const few = await member('few', { adminPowers: ['check'], caseScope: 'selected', caseIds: ['c-1'] });
const span = { from: after(-4), to: after(1) };
for (const p of [manager, talal]) await denied(() => office(p, 'check_days', span));
await assert.rejects(() => office(checker, 'check_days', { from: after(-90), to: day }), /نطاق التاريخ/);
const read = async (p = checker) => { const d = await office(p, 'check_days', span); return { ...d, at: Object.fromEntries(d.rows.map(r => [r.code + (r.venue === 'experts' ? 'x' : ''), r])) }; };
let d = await read();
assert.deepEqual(Object.keys(d.at).sort(), ['8001', '8002', '8003', '8004', '8005', '8006', '8006x', '8007', '8008'], 'Every sitting of the day once, whichever way it is known; a cancelled one is not');
assert.deepEqual(['8001', '8002', '8003', '8004', '8005'].map(c => d.at[c].next?.date || ''), [after(19), after(20), '', '', ''], 'Only what the roll gave after the sitting, and before the case was in court again');
assert.equal(d.at['8002'].next.said, 'للحكم'); assert.equal(d.at['8006x'].entry.text, 'قُدمت المستندات'); assert.equal(d.at['8006x'].entry.state, 'closed'); assert.equal(d.at['8008'].entry.state, 'judged'); assert.equal(d.at['8007'].entry, null);
assert.deepEqual(Object.fromEntries(Object.entries(d.at).map(([c, r]) => [c, standing(r)])), { 8001: 'differs', 8002: 'missing', 8003: 'roll', 8004: 'open', 8005: 'open', 8006: 'open', '8006x': 'open', 8007: 'missing', 8008: 'open' });
assert.deepEqual([whoseMistake(d.at['8001'], d.people), whoseMistake(d.at['8002'], d.people), whoseMistake(d.at['8007'], d.people)], [talal.id, noura.id, noura.id]); assert.equal(d.since, null);
assert.deepEqual((await read(few)).rows.map(r => r.code), ['8001'], 'Only the cases this account opens'); assert.equal((await read(reader)).rows.length, 9);

// ── One press: put right in the case and on the calendar, and told to whoever entered it ──
const send = (r, over = {}) => ({ caseId: r.caseId, day: r.day, venue: r.venue, state: 'wrong', kind: 'date', userId: talal.id, note: 'سُجل الموعد خطأً. يُرجى عدم التكرار.', checkId: r.check?.id || '', recorded: { id: r.entry?.state === 'in' ? r.entry.id : '', decision: r.entry?.decision || '', text: r.entry?.text || '', next: r.entry?.next || '' }, court: r.next || {}, ...over });
const right = send(d.at['8001'], { fix: { decision: 'تأجيل للاطلاع والرد', text: 'تأجيل للاطلاع والرد — للتعقيب', followup: after(19) } });
for (const p of [reader, manager, talal]) await denied(() => office(p, 'check_save', right));
await denied(() => office(few, 'check_save', send(d.at['8002'], { kind: 'missing' })));
await assert.rejects(() => office(checker, 'check_save', { ...right, note: ' ' }), /اكتب نص التنبيه/); await assert.rejects(() => office(checker, 'check_save', { ...right, kind: '' }), /اختر الخلل/);
await assert.rejects(() => office(checker, 'check_save', { ...right, userId: '99999999-9999-4999-8999-999999999999' }), /موظفاً فعالاً/); await assert.rejects(() => office(checker, 'check_save', { ...right, day: today }), /لم يمضِ/);
await assert.rejects(() => office(checker, 'check_save', { ...right, fix: { ...right.fix, followup: after(-1) } }), /بعد يوم الجلسة/); await stale(() => office(checker, 'check_save', { ...right, recorded: { ...right.recorded, next: after(13) } }));
assert.equal((await kase('c-1')).procedures[0].followup, after(12), 'Nothing written by a refused one');
const one = await office(checker, 'check_save', right); assert.equal(one.fixed, true);
const c1 = await kase('c-1'); assert.deepEqual([c1.procedures.length, c1.procedures[0].followup, c1.procedures[0].recordedBy, c1.procedures[0].id], [1, after(19), 'طلال فهد', 'p1'], 'The date alone changes; who entered it stays');
assert.equal((await asRoot("select actor_id from mawatheeq_private.case_changes where case_id='c-1' order by id desc limit 1"))[0].actor_id, checker.id, 'The case says who put it right');
const [moved] = await asRoot('select payload from mawatheeq_private.work_items where id=$1', [wrongRow]); assert.equal(moved.payload.status, 'cancelled', 'The wrong date leaves the calendar, since the right one is on it');
const mine = async p => (await daily(p, 'ping')).checks; let told = await mine(talal); assert.equal(told.length, 1); assert.deepEqual([told[0].code, told[0].day, told[0].kind, told[0].note], ['8001', day, 'date', 'سُجل الموعد خطأً. يُرجى عدم التكرار.']);
assert.deepEqual([await mine(noura), await mine(checker)], [[], []], 'Told to its person alone');
d = await read(); assert.equal(d.at['8001'].check.state, 'wrong'); assert.equal(standing(d.at['8001']), 'wrong'); assert.equal(d.since, day); assert.deepEqual(d.mistakes.map(m => [m.userId, m.code]), [[talal.id, '8001']]);
assert.equal(d.at['8001'].next.date, after(19), 'The court\'s date is still beside it');
await stale(() => office(checker, 'check_save', right)); await office(noura, 'check_seen', { id: one.id }); assert.equal((await mine(talal)).length, 1, 'Nobody reads it for another');
assert.deepEqual(await office(talal, 'check_seen', { id: one.id }), { checks: [] }); assert.deepEqual(await mine(talal), []); d = await read(); assert.ok(d.at['8001'].check.seen); assert.equal(d.mistakes.length, 1, 'Read, and still counted');
await assert.rejects(() => office(checker, 'check_undo', { id: one.id }), /اطّلع/);

// A sitting that was never entered: written into the case, its line on the calendar closed.
const two = await office(checker, 'check_save', send(d.at['8002'], { kind: 'missing', userId: noura.id, note: 'جلسة الرقعي لم تُرحَّل.', fix: { decision: 'حجز للحكم', text: 'حجز للحكم — للحكم', followup: after(20), court: 'الرقعى' } })); assert.equal(two.fixed, true);
const c2 = await kase('c-2'); assert.deepEqual([c2.procedures.length, c2.procedures[0].date, c2.procedures[0].kind, c2.procedures[0].decision, c2.procedures[0].followup, c2.procedures[0].source], [1, day, 'جلسة', 'حجز للحكم', after(20), 'مطابقة الجلسات']);
assert.equal((await asRoot('select payload from mawatheeq_private.work_items where id=$1', [open2]))[0].payload.status, 'done'); assert.equal((await mine(noura)).length, 1);
await stale(() => office(checker, 'check_save', send(d.at['8002'], { kind: 'missing', checkId: two.id, fix: { decision: 'حجز للحكم', text: '', followup: '' } })));
// Told without a correction; taken back before it is read; and what matches is one press.
const three = await office(checker, 'check_save', send(d.at['8007'], { kind: 'missing', userId: noura.id, note: 'لم تُرحَّل.' })); assert.equal(three.fixed, false); assert.equal((await kase('c-7')).procedures.length, 1); assert.equal((await mine(noura)).length, 2);
await office(checker, 'check_undo', { id: three.id }); assert.equal((await mine(noura)).length, 1);
const four = await office(checker, 'check_save', { ...send(d.at['8004']), state: 'ok', kind: '', userId: '', note: '' }); d = await read(); assert.equal(standing(d.at['8004']), 'ok'); assert.equal(d.at['8004'].check.by, 'checker');
await office(checker, 'check_save', send(d.at['8004'], { kind: 'other', checkId: four.id, note: 'اكتب القرار بنصه.' })); d = await read(); assert.equal(d.at['8004'].check.kind, 'other'); assert.equal(d.at['8004'].check.id, four.id);
// A sitting entered in a degree closed since is put right there, and the date it had put on the calendar moves with it.
await asRoot("update public.mawatheeq_cases set payload=payload||jsonb_build_object('procedures','[]'::jsonb,'stages',jsonb_build_array(jsonb_build_object('id','s1','level','ابتدائي','closedAt',$1::text,'closedBy','owner','procedures',payload->'procedures'))) where id='c-6'", [day]); const later = await booked('c-6', after(15), after(1)); d = await read();
await office(checker, 'check_save', send(d.at['8006'], { fix: { decision: 'تأجيل للاطلاع والرد', text: 'تأجيل للاطلاع والرد — للتعقيب', followup: after(16) } }));
const c6 = await kase('c-6'); assert.deepEqual([(c6.procedures || []).length, c6.stages[0].procedures[0].followup, c6.stages[0].procedures.length], [0, after(16), 1]); assert.equal((await asRoot('select payload from mawatheeq_private.work_items where id=$1', [later]))[0].payload.dueDate, after(16));
d = await read(); assert.equal(standing(d.at['8006x']), 'open', 'The experts\' sitting of that day is checked by itself');
// Someone looking through another's account does not read it in their place.
await asRoot("update mawatheeq_private.sessions set impersonated_by=$1 where user_id=$2", [checker.id, noura.id]); const [n] = await asRoot("select id from mawatheeq_private.sitting_checks where user_id=$1", [noura.id]); await office(noura, 'check_seen', { id: n.id }); assert.equal((await asRoot('select seen_at from mawatheeq_private.sitting_checks where id=$1', [n.id]))[0].seen_at, null);
console.log('sitting checks: the server');

// ── The page's own rules ──
assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-03', '2027-01-02'].map(lastCheckable), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-28'], 'Friday and Saturday do not count');
assert.deepEqual(datesIn('حافظة و نصمم — حكم 24-1', '2026-12-27'), ['2027-01-24']); assert.deepEqual(datesIn('17/1/2027 للاعلان', '2026-12-27'), ['2027-01-17']); assert.deepEqual(datesIn('نقدم حافظة — حكم ٢٤ -١', '2026-12-27'), ['2027-01-24']); assert.deepEqual(datesIn('قضية 1234/2026 تجاري 5', '2026-12-27'), []); assert.deepEqual(datesIn('حجز 28/12', '2026-12-27'), ['2026-12-28']);
const people = [{ id: 'T', name: 'أ/ طلال فهد', login: 'talal', lawyerNames: [] }, { id: 'N', name: 'نورة سالم', login: 'noura', lawyerNames: ['نورة'] }, { id: 'B', name: 'بدر حمد', login: 'badr', lawyerNames: [] }];
const row = (over = {}, entry = {}) => ({ caseId: 'x', day: '2026-12-27', venue: 'court', code: '1', client: '', opponent: '', court: '', time: '', attend: '', clerk: '', lawyer: '', next: null, check: null, ...over, entry: entry && { id: 'e', decision: '', text: '', next: '', by: '', source: '', state: 'in', ...entry } });
const court = { next: { date: '2027-01-17', said: '' } };
assert.deepEqual([standing(row(court, { next: '2027-01-17' })), standing(row(court, { next: '2027-01-10' })), standing(row(court, { text: 'أجلت 17/1' })), standing(row(court, { text: 'نصمم' })), standing(row({}, { next: '2027-01-10' })), standing(row({}, { state: 'waiting' })), standing(row(court, null))],
  ['same', 'differs', 'same', 'open', 'open', 'waiting', 'missing'], 'Words without a date are no mistake by themselves');
assert.deepEqual([standing(row({}, { next: '2027-01-10' }), '2027-01-17'), standing(row({}, { next: '2027-01-10' }), '2027-01-10'), standing(row({}, { text: 'نصمم' }), '2027-01-17')], ['differs', 'same', 'differs'], 'A date typed by whoever checks is the court\'s');
assert.deepEqual([whoseMistake(row({}, { by: 'طلال فهد' }), people), whoseMistake(row({}, { by: 'noura' }), people), whoseMistake(row({ attend: 'T' }, { by: 'رول الجلسات' }), people), whoseMistake(row({ attend: 'T', clerk: 'B' }, null), people), whoseMistake(row({ lawyer: 'نورة' }, null), people), whoseMistake(row({ attend: 'gone' }, null), people)], ['T', 'N', '', 'B', 'N', '']);
assert.equal(warningFor('date', { recordedNext: '2027-01-10', next: '2027-01-17' }), 'سُجل الموعد 10/01 والصحيح 17/01. يُرجى عدم التكرار.'); assert.equal(warningFor('date', { recordedNext: '2026-12-30', next: '2027-01-17' }), 'سُجل الموعد 30/12/2026 والصحيح 17/01/2027. يُرجى عدم التكرار.');
assert.equal(warningFor('missing', { place: 'الرقعي' }), 'جلسة الرقعي لم تُرحَّل. يُرجى عدم التكرار.'); assert.equal(warningFor('decision', { recorded: 'حجز للحكم', decision: 'شطب الدعوى' }), 'سُجل القرار «حجز للحكم» والصحيح «شطب الدعوى». يُرجى عدم التكرار.'); assert.equal(warningFor('other', {}), '');
assert.deepEqual([placeOf({ venue: 'court', court: 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1' }), placeOf({ venue: 'experts', court: 'إدارة الخبراء · خبراء الرقعى · قاعة 510 · الدور 3' }), placeOf({ venue: 'experts', court: 'إدارة الخبراء' }), placeOf({ venue: 'court', court: 'إدارة علاقات العمل · قاعة 3' }), placeOf({ venue: 'court', court: '' })], ['الأحمدي', 'خبراء الرقعي', 'إدارة الخبراء', 'إدارة علاقات العمل', '—']);
const list = [row({ code: 'a', venue: 'experts', court: 'إدارة الخبراء · خبراء الرقعى' }), row({ code: 'b', court: 'الرقعى · ت كلى / 2 · قاعة 5 · الدور 2' }), row({ code: 'c', court: 'الأحمدى · ت جزئى / 7 · قاعة 8 · الدور 1' }), row({ code: 'd', day: '2026-12-24' }, null)];
assert.deepEqual(ofDay(list, '2026-12-27').map(r => r.code), ['c', 'b', 'a'], 'As on the roll: the courts, then the experts');
assert.deepEqual(counts([row({ check: { state: 'ok' } }), row({}, { source: 'رول الجلسات' }), row({ check: { state: 'wrong' } }), row({}, null), row({}, { state: 'waiting' })]), { all: 5, pending: 1, ok: 2, wrong: 1 });
assert.deepEqual(unfinished(list, '2026-12-24', '2026-12-27'), [{ day: '2026-12-24', n: 1 }]); assert.deepEqual(unfinished(list, '2026-12-25', '2026-12-27'), [], 'Nothing is asked of the days before checking began');
assert.deepEqual(byPerson([{ userId: 'N' }, { userId: 'T' }, { userId: 'T' }], people).map(p => [p.id, p.rows.length]), [['T', 2], ['N', 1]]);
const [note] = buildNotices({ cases: [], stateOf: () => ({}), work: [], userId: 'T', today: '2026-12-30', showDeadlines: false, showWork: false, reports: { waiting: 0, returned: [], checks: [{ id: 'k', caseId: 'x', day: '2026-12-27', code: '5343', note: 'سُجل الموعد 10/01 والصحيح 17/01.' }] } });
assert.deepEqual([note.checkId, note.caseId, note.title, note.detail], ['k', 'x', 'تنبيه: خلل في جلسة 5343 يوم 27/12/2026', 'سُجل الموعد 10/01 والصحيح 17/01.']);
assert.deepEqual(['check_days', 'check_seen', 'check_save', 'check_undo'].map(a => liveTopicOf('mawatheeq_office_request', a, {})), [null, null, 'office', 'office']);
console.log('sitting checks: the page');
