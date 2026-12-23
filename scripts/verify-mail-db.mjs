// Synthetic database test for section mail: shared and personal mailboxes, who sees whose mail, unread counts for the bell,
// claiming mailboxes for fetching, de-duplicating sent mail, replies, assignment and the service-only functions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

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
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file, 'utf8'));
await db.query(`insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name) values
 ('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'المسؤول'),('amal',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'أمل'),
 ('badr',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'بدر'),('salem',extensions.crypt($1,extensions.gen_salt('bf',4)),false,'سالم')`, ['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,case when username='owner' then 'owner' else 'editor' end from mawatheeq_private.accounts");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const login = u => rpc('mawatheeq_local_login', [u, 'Fixture-password-123']);
await db.exec('set role anon');
const owner = await login('owner');
for (const name of ['amal', 'badr', 'salem']) await login(name);
const office = (s, action, data = {}) => rpc('mawatheeq_office_request', [s.token, action, JSON.stringify(data)]);
const mail = (s, action, data = {}) => rpc('mawatheeq_mail_request', [s.token, action, JSON.stringify(data)]);
// The edge function calls the service functions with the service key; the browser (anon) cannot.
const svc = async (s, action, data = {}) => { await db.exec('reset role; set role service_role'); try { return await rpc('mawatheeq_mail_service', [s.token, action, JSON.stringify(data)]); } finally { await db.exec('reset role; set role anon'); } };
const denied = fn => assert.rejects(fn, e => e.code === '42501');
const refused = (fn, text) => assert.rejects(fn, e => e.message.includes(text), text);
const grant = async (u, p) => { const m = (await office(owner, 'context')).members.find(x => x.username === u); await office(owner, 'set_member_access', { id: m.id, revision: m.permissions.revision, permissions: p }); return login(u); };
const amal = await grant('amal', { sections: ['secretary'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false });
const badr = await grant('badr', { sections: ['secretary'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false });
const salem = await grant('salem', { sections: ['accounting'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false });

await assert.rejects(() => rpc('mawatheeq_mail_service', [amal.token, 'due', '{}']), /permission denied/, 'The browser cannot reach the service functions');
const box = (ws, ownerId, address) => ({ workspace: ws, ownerId, label: '', address, displayName: 'مكتب', provider: 'custom', imapHost: 'mail.example.test', imapPort: 993, imapSecurity: 'ssl', smtpHost: 'mail.example.test', smtpPort: 465, username: address });

// Mailboxes: anyone in a section connects their own; shared ones only the administrator.
const shared = await svc(owner, 'save_account', { account: box('secretary', '', 'office@example.test'), password: 'shared-secret' });
assert.equal(shared.ownerId, ''); assert.equal(shared.imapHost, 'mail.example.test'); assert.equal(shared.password, undefined, 'Passwords never come back');
const ctxA = await mail(amal, 'context');
const amalId = ctxA.me;
const own = await svc(amal, 'save_account', { account: box('secretary', amalId, 'amal@example.test'), password: 'amal-secret' });
await denied(() => svc(badr, 'save_account', { account: box('secretary', '', 'other@example.test'), password: 'x' }));
const salemId = (await mail(salem, 'context')).me;
await refused(() => svc(amal, 'save_account', { account: box('secretary', amalId, 'amal2@example.test') }), 'كلمة مرور');
await refused(() => svc(amal, 'save_account', { account: { ...own, revision: 0 }, password: '' }), 'عدّل شخص آخر');
assert.equal((await svc(amal, 'save_account', { account: { ...own, label: 'بريدي' } })).label, 'بريدي');

// Who sees what: one's own mailbox and the shared one of one's section.
const ids = s => mail(s, 'context').then(c => c.accounts.map(a => a.address).sort());
assert.deepEqual(await ids(amal), ['amal@example.test', 'office@example.test']);
assert.deepEqual(await ids(badr), ['office@example.test'], 'A colleague\'s mailbox is hidden by default');
assert.deepEqual(await ids(salem), []);
assert.equal(own.workspace, '', 'A personal mailbox belongs to no section'); assert.equal(own.via, 'own');
assert.deepEqual(await mail(salem, 'list'), []); await denied(() => mail(salem, 'list', { accountId: shared.id }));
assert.equal((await mail(badr, 'context')).admin, false); assert.equal((await mail(owner, 'context')).admin, true);
assert.ok((await mail(owner, 'context')).members.length >= 4);

// Fetching: the person's mailboxes are claimed with their passwords, then left alone for a minute.
const due = await svc(amal, 'due');
assert.deepEqual(due.map(d => d.address).sort(), ['amal@example.test', 'office@example.test']);
assert.equal(due.find(d => d.address === 'amal@example.test').password, 'amal-secret'); assert.equal(due[0].first, true);
assert.deepEqual(await svc(amal, 'due'), [], 'Claimed mailboxes are not fetched twice at once');
assert.deepEqual((await svc(badr, 'due')), [], 'The shared mailbox is already being fetched');
const msg = (uid, extra = {}) => ({ uid, messageId: `<m${uid}@example.test>`, fromName: 'موكل', fromAddr: 'client@example.test', to: [{ address: 'amal@example.test' }], subject: 'رسالة ' + uid, date: '2026-10-19T08:00:00Z', snippet: 'نص', text: 'نص الرسالة', html: '<p>نص</p>', attachments: [], size: 100, ...extra });
await svc(amal, 'ingest', { accountId: own.id, folder: 'inbox', validity: 7, lastUid: 2, messages: [msg(1), msg(2)] });
await svc(amal, 'done', { accountId: own.id });
await svc(amal, 'done', { accountId: shared.id, error: 'رفض الخادم كلمة المرور' });
let counts = await mail(amal, 'counts');
assert.equal(counts.total, 0, 'Mail fetched the first time counts as already read');
assert.equal(counts.errors.length, 0, 'Only the mailbox owner or administrator sees a shared mailbox error');
assert.equal((await mail(owner, 'counts')).errors[0].address, 'office@example.test');
assert.equal((await mail(amal, 'list')).length, 2);
await svc(amal, 'ingest', { accountId: own.id, folder: 'inbox', validity: 7, lastUid: 3, messages: [msg(3, { subject: 'جلسة الغد' }), msg(2)] });
counts = await mail(amal, 'counts');
assert.equal(counts.total, 1); assert.equal(counts.latest[0].subject, 'جلسة الغد');
assert.equal((await mail(amal, 'list', { filter: 'unread' })).length, 1);
assert.equal((await mail(amal, 'list', { q: 'الغد' })).length, 1);
assert.equal((await mail(amal, 'list', { q: '%' })).length, 0, 'Search words are matched literally');
const newest = (await mail(amal, 'list', { filter: 'unread' }))[0];
const opened = await mail(amal, 'get', { id: newest.id });
assert.equal(opened.text, 'نص الرسالة'); assert.equal(opened.readBy[0].name, 'أمل'); assert.equal(opened.canSend, true);
assert.equal((await mail(amal, 'counts')).total, 0);
await mail(amal, 'mark', { ids: [newest.id], read: false });
assert.equal((await mail(amal, 'counts')).total, 1);

// The office's owner may read her mailbox by choosing it, but it is not mixed into their own window or counted on their envelope.
assert.equal((await mail(owner, 'context')).accounts.find(x => x.id === own.id).via, 'admin');
assert.equal((await mail(owner, 'counts')).total, 0); assert.equal((await mail(owner, 'list')).length, 0);
assert.equal((await mail(owner, 'list', { accountId: own.id })).length, 3);
const seenSync = async () => { await db.exec('reset role'); const r = (await db.query('select seen_sync from mawatheeq_private.mail_messages where id=$1', [newest.id])).rows[0].seen_sync; await db.exec('set role anon'); return r; };
const untouched = await seenSync(); await mail(owner, 'get', { id: newest.id }); assert.equal(await seenSync(), untouched, 'Looked at by the office\'s owner, still as it was in her own mailbox');

// People added to a mailbox read its incoming mail only, chosen by its owner or the administrator.
assert.equal((await mail(badr, 'counts')).total, 0);
await denied(() => mail(badr, 'get', { id: newest.id }));
const badrId = (await mail(badr, 'context')).me;
await denied(() => mail(badr, 'set_members', { id: own.id, users: [badrId] }));
assert.deepEqual((await mail(amal, 'set_members', { id: own.id, users: [badrId, amalId] })).members, [badrId], 'The owner is not her own reader');
assert.deepEqual(await ids(badr), ['amal@example.test', 'office@example.test']);
assert.equal((await mail(badr, 'context')).accounts.find(x => x.id === own.id).members, undefined, 'A reader does not see the mailbox\'s settings');
assert.equal((await mail(badr, 'counts')).total, 1, 'A reader is told of new mail');
const read = await mail(badr, 'get', { id: newest.id });
assert.equal(read.canSend, false); assert.equal(await seenSync(), untouched, 'Read by a reader, still unread in her own mailbox');
assert.deepEqual(read.people.map(p => p.name).sort(), ['أمل', 'المسؤول', 'بدر'].sort(), 'Followed up by the people it opens for');
await refused(() => mail(badr, 'set_state', { id: newest.id, assignedTo: salemId }), 'يُفتح له هذا البريد');
assert.equal((await mail(badr, 'list', { folder: 'all', accountId: own.id })).every(m => m.folder === 'inbox'), true);
await denied(() => svc(badr, 'credentials', { accountId: own.id }));
await denied(() => svc(badr, 'upload_path', { accountId: own.id, name: 'a.pdf', size: 10 }));
await mail(owner, 'set_members', { id: own.id, users: [] });
assert.deepEqual(await ids(badr), ['office@example.test'], 'Taken off the list, the mailbox closes');
assert.equal((await mail(amal, 'list', { folder: 'all' })).filter(m => m.accountId === own.id).length, 3);

// The handover: her mail opens with her work only when she asked for it, and only once it is accepted.
const paper = (s, action, data = {}) => rpc('mawatheeq_paper_request', [s.token, action, JSON.stringify(data)]);
const box0 = await paper(amal, 'handovers'); assert.deepEqual(box0.mailboxes, [amalId]); assert.equal(box0.mailAdmin, false);
assert.ok(box0.people.some(p => p.id === badrId), 'Any colleague may take the work over');
await denied(() => paper(badr, 'handover_create', { from: amalId, to: badrId, mail: true }));
const plain = await paper(amal, 'handover_create', { to: badrId, starts: '2026-01-01' }); await paper(badr, 'handover_answer', { id: plain.id, accept: true });
assert.deepEqual(await ids(badr), ['office@example.test'], 'Without the option the mail stays closed'); await paper(amal, 'handover_end', { id: plain.id });
const withMail = await paper(amal, 'handover_create', { to: badrId, starts: '2026-01-01', mail: true });
assert.equal((await paper(badr, 'inbox')).handovers[0].mail, true, 'The colleague sees that the mail comes with it');
assert.deepEqual(await ids(badr), ['office@example.test'], 'Not before the colleague accepts');
await paper(badr, 'handover_answer', { id: withMail.id, accept: true });
assert.equal((await mail(badr, 'context')).accounts.find(x => x.id === own.id).via, 'handover');
assert.deepEqual((await mail(amal, 'context')).accounts.find(x => x.id === own.id).handedTo.map(h => h.name), ['بدر']);
const creds = await svc(badr, 'credentials', { accountId: own.id });
assert.equal(creds.password, 'amal-secret'); assert.equal(creds.sender, 'بدر');
assert.match((await svc(badr, 'upload_path', { accountId: own.id, name: 'عقد الإيجار.pdf', size: 10 })).path, /^outgoing\/[0-9a-f-]+\/[0-9a-f-]+\/_\.pdf$/);
await refused(() => svc(badr, 'upload_path', { accountId: own.id, name: 'big.zip', size: 20000000 }), '15');

// A reply from the stand-in: recorded as sent, the original marked answered by them; the server's copy is matched, not duplicated.
const sent = await svc(badr, 'record_sent', { accountId: own.id, replyToId: newest.id, message: { messageId: '<reply-1@example.test>', inReplyTo: '<m3@example.test>', to: [{ address: 'client@example.test' }], subject: 'رد: جلسة الغد', text: 'تم', snippet: 'تم' } });
assert.equal(sent.folder, 'sent'); assert.equal(sent.sentBy, 'بدر');
const answered = await mail(amal, 'get', { id: newest.id });
assert.equal(answered.repliedBy, 'بدر'); assert.equal(answered.state, 'done');
assert.equal((await mail(badr, 'list', { folder: 'sent' })).length, 1, 'Whoever covers her sees what was answered');
assert.equal((await mail(amal, 'list', { folder: 'sent' })).length, 1);
await svc(amal, 'ingest', { accountId: own.id, folder: 'sent', validity: 3, lastUid: 9, sentFolder: 'Sent', messages: [msg(9, { messageId: '<reply-1@example.test>', subject: 'رد: جلسة الغد' }), msg(10, { messageId: '<web-1@example.test>', subject: 'من بريد الويب' })] });
const sentList = await mail(amal, 'list', { folder: 'sent' });
assert.deepEqual(sentList.map(m => m.subject).sort(), ['رد: جلسة الغد', 'من بريد الويب']);
assert.equal((await mail(badr, 'list', { folder: 'all', accountId: own.id })).length, 5);

// Renumbered folder: matched again by Message-ID.
await svc(amal, 'ingest', { accountId: own.id, folder: 'inbox', validity: 8, lastUid: 1, messages: [msg(1)] });
assert.equal((await mail(amal, 'list', { folder: 'inbox' })).length, 3);

// Follow-up: assign and note; a read-only person cannot.
const st = await mail(badr, 'set_state', { id: newest.id, state: 'open', assignedTo: badrId, note: 'أتصل بالموكل' });
assert.equal(st.assignedName, 'بدر'); assert.equal(st.note, 'أتصل بالموكل');
assert.equal((await mail(badr, 'list', { filter: 'mine' })).length, 1);
await grant('badr', { sections: ['secretary'], caseScope: 'all', caseIds: [], canEdit: false, canExport: false });
const badr2 = await login('badr');
await denied(() => mail(badr2, 'set_state', { id: newest.id, state: 'done' }));

// Pausing and removing: the owner of a personal mailbox or the administrator; removal deletes its mail and password.
await denied(() => mail(badr2, 'delete_account', { id: own.id }));
assert.equal((await mail(amal, 'set_active', { id: own.id, active: false })).active, false);
assert.deepEqual((await svc(amal, 'due', { force: true })).map(d => d.address), ['office@example.test'], 'Paused mailboxes are not fetched');
await mail(amal, 'delete_account', { id: own.id });
assert.deepEqual(await ids(amal), ['office@example.test']);
await db.exec('reset role');
assert.equal((await db.query('select count(*)::int n from mawatheeq_private.mail_messages')).rows[0].n, 0);
assert.equal((await db.query('select count(*)::int n from mawatheeq_private.mail_secrets')).rows[0].n, 1, 'Only the shared mailbox password remains');
// The end of the handover closes it.
{await db.exec('set role anon');await paper(amal,'handover_end',{id:withMail.id});await db.exec('reset role')}
// One's own mailbox follows its owner to every section they open; the section's shared mail and colleagues' mail do not.
{await db.exec('set role anon');
 const wide={caseScope:'all',caseIds:[],canEdit:true,canExport:false},a=await grant('amal',{...wide,sections:['secretary','collections']});
 const box2=await svc(a,'save_account',{account:box('secretary',amalId,'amal@example.test'),password:'amal-secret'});
 await svc(a,'ingest',{accountId:box2.id,folder:'inbox',validity:7,lastUid:1,messages:[msg(1)]});await svc(a,'ingest',{accountId:shared.id,folder:'inbox',validity:7,lastUid:2,messages:[msg(2)]});
 assert.equal((await mail(a,'list')).length,2,'Her own and the shared one together');
 const b=await grant('badr',{...wide,sections:['secretary','collections']});
 assert.deepEqual((await mail(b,'list')).map(m=>m.accountId),[shared.id],'A colleague sees the shared one only');
 // Moved out of the section: her own mailbox stays hers, the section's shared one closes.
 const moved=await grant('amal',{...wide,sections:['collections']});
 assert.deepEqual((await mail(moved,'list')).map(m=>m.accountId),[box2.id]);
 // A shared mailbox for chosen people only.
 const few=await svc(owner,'save_account',{account:box('','','few@example.test'),password:'x'});assert.equal(few.workspace,'');
 assert.equal((await ids(b)).includes('few@example.test'),false);await mail(owner,'set_members',{id:few.id,users:[badrId]});assert.equal((await ids(b)).includes('few@example.test'),true);
 // A handover whose days have passed opens nothing.
 const past=await paper(moved,'handover_create',{to:badrId,starts:'2026-01-01',ends:'2026-01-05',mail:true});await paper(b,'handover_answer',{id:past.id,accept:true});
 assert.equal((await ids(b)).includes('amal@example.test'),false);
 await db.exec('reset role');}
// Mail switched off for an account (its view map hides «ws:mail»): no mailbox opens for it, whatever its sections.
{const off=await grant('amal',{sections:['secretary','collections'],caseScope:'all',caseIds:[],canEdit:true,canExport:false,view:{'ws:mail':'hide'}});
 await denied(()=>mail(off,'list'));
 await db.exec('set role anon');await refused(()=>mail(owner,'set_members',{id:shared.id,users:[amalId]}),'يُفتح له البريد');await db.exec('reset role');
 assert.deepEqual((await mail(off,'context')).accounts.filter(x=>x.rights.length),[],'Her own mailbox closes with mail');
 assert.equal((await db.query("select mawatheeq_private.mail_can_open(id,'secretary') ok from mawatheeq_private.accounts where username='amal'")).rows[0].ok,false,'Mail is closed when switched off');}
console.log('Passed mail DB: personal mailboxes outside the sections, shared ones, readers of incoming mail, mail handed over with the work, the look of the office owner, unread counts, claiming, de-duplication, replies, assignment, removal.');
