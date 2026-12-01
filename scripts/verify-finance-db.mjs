// The accountant's additions on the server (owner, 1 December 2026): contracts and payments, staff affairs, cheques,
// the trees of accounts and cost centres, attachments, search and the report figures. Synthetic data only.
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
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)", ['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc = async (name, args) => (await db.query(`select public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) result`, args)).rows[0].result;
const local = (token, action, data = {}) => rpc('mawatheeq_local_request', [token, action, JSON.stringify(data)]);
const office = (token, action, data = {}) => rpc('mawatheeq_office_request', [token, action, JSON.stringify(data)]);
const fin = (token, action, data = {}) => rpc('mawatheeq_finance_request', [token, action, JSON.stringify(data)]);
const login = (username, password = 'Fixture-password-123') => rpc('mawatheeq_local_login', [username, password]);
const admin = await login('admin');
const direct = async (sql, args = []) => { await db.exec('reset role'); try { return (await db.query(sql, args)).rows; } finally { await db.exec('set role anon'); } };
const create = async (username, permissions) => {
  await office(admin.token, 'create_member', { username, password: 'Temporary-password-123', permissions });
  const t = await login(username, 'Temporary-password-123'); await local(t.token, 'password', { currentPassword: 'Temporary-password-123', newPassword: 'Fixture-password-456' });
  return login(username, 'Fixture-password-456');
};
const accountant = await create('accountant_one', { sections: ['accounting'], caseScope: 'all', caseIds: [], canEdit: true, canExport: true, jobRoles: ['accountant'], jobRole: 'accountant' });
const viewer = await create('accounts_viewer', { sections: ['accounting'], caseScope: 'all', caseIds: [], canEdit: false, canExport: false });
const clerk = await create('clerk_two', { sections: ['cases'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false });
const lawyer = await create('lawyer_one', { sections: ['cases'], caseScope: 'all', caseIds: [], canEdit: true, canExport: false, jobRoles: ['lawyer'], jobRole: 'lawyer' });
const T = accountant.token;

// Access: the accounting section with every case; reading without edit rights saves nothing.
await assert.rejects(() => fin(clerk.token, 'load'), e => e.code === '42501', 'Without the accounting section, nothing');
let data = await fin(T, 'load');
assert.equal(data.canEdit, true);
assert.ok(data.people.find(p => p.name === 'lawyer_one').legal, 'Lawyers are marked for the responsible field');
assert.equal((await fin(viewer.token, 'load')).canEdit, false);
await assert.rejects(() => fin(viewer.token, 'save_expense', { expense: { day: '2026-12-01', category: 'بوفيه', amount: '5' } }), e => e.code === '42501', 'Read only');

// The chart as a tree: five levels, every account placed; the two named banks are there with their journals.
const g = code => data.groups.find(x => x.code === code);
assert.equal(g('1111').name, 'البنوك');
assert.equal(g('1111').parentId, g('111').id); assert.equal(g('111').parentId, g('11').id); assert.equal(g('11').parentId, g('1').id);
const setupAccounts = await direct('select id,code from mawatheeq_private.acc_accounts');
assert.ok(setupAccounts.every(a => data.links[a.id]), 'Every account sits in the tree');
const nbk = setupAccounts.find(a => a.code === '101010');
assert.equal(data.links[nbk.id], g('1111').id, 'بنك الكويت الوطني under البنوك');
const lvl4 = await fin(T, 'save_group', { group: { parentId: g('1111').id, name: 'لا يجوز' } }).catch(e => e);
assert.match(String(lvl4.message), /خمسة مستويات/, 'No sixth level');
const newGroup = await fin(T, 'save_group', { group: { parentId: g('111').id, name: 'ودائع' } });
data = await fin(T, 'load');
assert.equal(data.groups.find(x => x.id === newGroup.id).code, '1114', 'Numbered after its parent');
await fin(T, 'link_account', { accountId: nbk.id, groupId: newGroup.id });
await assert.rejects(() => fin(T, 'delete_group', { id: newGroup.id }), /انقل ما تحت/);
await fin(T, 'link_account', { accountId: nbk.id, groupId: g('1111').id });
await fin(T, 'delete_group', { id: newGroup.id });

// Cost centres numbered as a tree.
const top = await fin(T, 'save_cost_centre', { centre: { name: 'القضايا' } });
const child = await fin(T, 'save_cost_centre', { centre: { name: 'قضايا الشركات', parentId: top.id } });
const grand = await fin(T, 'save_cost_centre', { centre: { name: 'شركة تجريبية', parentId: child.id } });
data = await fin(T, 'load');
const cc = id => data.costCentres.find(x => x.id === id);
assert.deepEqual([cc(top.id).code, cc(child.id).code, cc(grand.id).code], ['1', '101', '10101']);
await assert.rejects(() => fin(T, 'save_cost_centre', { centre: { ...cc(top.id), parentId: grand.id } }), /تحت نفسه/);

// A yearly client contract paid monthly, no case behind it.
const schedule = Array.from({ length: 12 }, (_, k) => ({ dueDate: `2026-${String(k + 1).padStart(2, '0')}-01`, amount: k === 11 ? '83.337' : '83.333' }));
const saved = await fin(T, 'save_contract', { contract: { side: 'income', partyKind: 'company', party: 'شركة الاختبار', title: 'عقد أتعاب سنوي', startDate: '2026-01-01', endDate: '2026-12-31', amount: '1000', frequency: 'monthly',
  lawyerId: data.people.find(p => p.name === 'lawyer_one').id, department: 'القضايا', costCentreId: grand.id, phone: '50000000', email: 'x@example.com' }, instalments: schedule });
assert.equal(saved.instalments.length, 12); assert.equal(saved.contract.lawyer, 'lawyer_one'); assert.deepEqual(saved.contract.caseIds, []);
const [jan, feb, mar] = saved.instalments;
// Sent, paid, postponed, and back.
let i = await fin(T, 'set_instalment', { id: jan.id, revision: jan.revision, status: 'sent', date: '2026-01-02' });
assert.equal(i.status, 'sent'); assert.equal(i.sentOn, '2026-01-02');
i = await fin(T, 'set_instalment', { id: jan.id, revision: i.revision, status: 'paid', date: '2026-01-05', method: 'كي نت', reference: 'R-1' });
assert.equal(i.paidAmount, '83.333'); assert.equal(i.method, 'كي نت');
await assert.rejects(() => fin(T, 'set_instalment', { id: jan.id, revision: jan.revision, status: 'pending' }), e => e.code === 'PT409', 'A stale copy is refused');
await assert.rejects(() => fin(T, 'set_instalment', { id: feb.id, revision: feb.revision, status: 'postponed', date: '2026-02-10', postponedTo: '2026-02-01' }), /بعد اليوم/);
i = await fin(T, 'set_instalment', { id: feb.id, revision: feb.revision, status: 'postponed', date: '2026-02-10', postponedTo: '2026-03-15' });
assert.equal(i.dueDate, '2026-03-15'); assert.equal(i.originalDue, '2026-02-01');
// Re-spreading the schedule keeps what was paid or postponed and replaces only what waits.
const again = await fin(T, 'save_contract', { contract: { ...saved.contract, amount: '1200' }, instalments: [{ id: jan.id, dueDate: '2026-01-01', amount: '1' }, { id: feb.id, dueDate: '2026-03-15', amount: '83.333' }, { dueDate: '2026-06-01', amount: '1033.334' }] });
assert.equal(again.instalments.length, 3);
assert.equal(again.instalments.find(x => x.id === jan.id).amount, '83.333', 'A paid instalment keeps its amount');
assert.ok(!again.instalments.some(x => x.id === mar.id), 'Waiting ones not sent are dropped');
await assert.rejects(() => fin(T, 'save_contract', { contract: { ...saved.contract, amount: '9' } }), e => e.code === 'PT409', 'Stale contract');
await assert.rejects(() => fin(T, 'delete_contract', { id: saved.contract.id }), /ملغى/, 'A contract with payments is cancelled, not deleted');
// An office obligation with no case: a debt acknowledgement.
const debt = await fin(T, 'save_contract', { contract: { side: 'expense', partyKind: 'individual', party: 'فرد للاختبار', title: 'إقرار دين', startDate: '2026-12-01', amount: '50', frequency: 'once' }, instalments: [{ dueDate: '2026-12-01', amount: '50' }] });
assert.equal(debt.contract.side, 'expense'); assert.equal(debt.instalments.length, 1);
await fin(T, 'delete_contract', { id: debt.contract.id });

// Staff affairs: an expense; a residency renewed writes its cost as an expense.
const e1 = await fin(T, 'save_expense', { expense: { day: '2026-12-01', category: 'بوفيه', department: 'الإدارة', amount: '12.5', note: 'قهوة' } });
assert.equal(e1.amount, '12.500');
await assert.rejects(() => fin(T, 'save_expense', { expense: { day: '2026-12-01', category: 'بوفيه', amount: '0' } }), /المبلغ/);
const res = await fin(T, 'save_paper', { paper: { kind: 'إقامة', holder: 'موظف تجريبي', number: 'A1', expiryDate: '2026-12-20', cost: '110' } });
const renewed = await fin(T, 'renew_paper', { id: res.id, revision: res.revision, expiryDate: '2027-12-20', day: '2026-12-02' });
assert.equal(renewed.expiryDate, '2027-12-20');
data = await fin(T, 'load');
assert.ok(data.expenses.some(x => x.paperId === res.id && x.category === 'إقامة' && x.amount === '110.000'), 'The renewal is an expense');

// Cheque books: the next number in order; a number never used twice for a bank; out of range refused.
const book = await fin(T, 'save_cheque_book', { book: { bank: 'بنك الكويت الوطني', firstNo: '1001', lastNo: '1050' } });
await assert.rejects(() => fin(T, 'save_cheque_book', { book: { bank: 'بنك الكويت الوطني', firstNo: '1040', lastNo: '1060' } }), /تتداخل/);
const c1 = await fin(T, 'issue_cheque', { cheque: { bookId: book.id, day: '2026-12-01', payee: 'المؤجر', amount: '450' } });
const c2 = await fin(T, 'issue_cheque', { cheque: { bookId: book.id, day: '2026-12-01', payee: 'مورد', amount: '20' } });
assert.deepEqual([c1.number, c2.number], ['1001', '1002']);
await assert.rejects(() => fin(T, 'issue_cheque', { cheque: { bookId: book.id, number: '1002', day: '2026-12-01', payee: 'x', amount: '1' } }), /مسجل من قبل/);
await assert.rejects(() => fin(T, 'issue_cheque', { cheque: { bookId: book.id, number: '2000', day: '2026-12-01', payee: 'x', amount: '1' } }), /خارج أرقام/);
await fin(T, 'cheque_status', { id: c1.id, status: 'void' });
const c3 = await fin(T, 'issue_cheque', { cheque: { bookId: book.id, day: '2026-12-02', payee: 'آخر', amount: '5' } });
assert.equal(c3.number, '1003', 'A voided cheque keeps its number');
const layout = data.layouts.find(l => l.bank === 'بنك بوبيان');
assert.ok(layout.fields.figures, 'Each bank has a layout to measure');
await fin(T, 'save_layout', { layout: { ...layout, widthMm: 175, fields: { ...layout.fields, date: { x: 130, y: 10, w: 40 } } } });

// Staff terms; search in any order and spelling; figures for the reports.
const emp = (await direct("insert into mawatheeq_private.department_records(id,workspace,kind,payload,created_by,updated_by) select gen_random_uuid(),'hr','employee','{\"name\":\"موظف تجريبي\",\"startDate\":\"2020-01-01\"}'::jsonb,id,id from mawatheeq_private.accounts where username='admin' returning id"))[0].id;
assert.equal((await fin(T, 'save_staff_terms', { employeeId: emp, revision: 0, leaveDaysYear: '30', openingBalance: '5', endReason: '' })).revision, 2);
data = await fin(T, 'load');
assert.equal(data.staff.find(s => s.id === emp).startDate, '2020-01-01');
assert.equal(data.staffTerms[emp].openingBalance, '5.00');
const hits = await fin(T, 'search', { q: 'الاختبار شركه' });
assert.ok(hits.some(h => h.kind === 'contract'), 'Words in any order, ة or ه');
assert.ok((await fin(T, 'search', { q: 'اقامه' })).some(h => h.kind === 'paper'), 'إ or ا');
assert.ok((await fin(T, 'search', { q: '450' })).some(h => h.kind === 'cheque'), 'Amounts are found');
const facts = await fin(T, 'facts');
assert.ok(Array.isArray(facts.byClient) && Array.isArray(facts.execution) && Array.isArray(facts.moves));
assert.deepEqual(await fin(T, 'similar_moves', { partnerId: '', amount: '1', date: '2026-12-01', ref: '' }), []);

// Attachments: only for a saved item, the types allowed, ten at most; downloaded under their name.
await assert.rejects(() => fin(T, 'file_upload', { kind: 'expense', ownerId: '00000000-0000-0000-0000-000000000000', name: 'a.pdf', size: 10, mime: 'application/pdf' }), /احفظ العنصر/);
await assert.rejects(() => fin(T, 'file_upload', { kind: 'expense', ownerId: e1.id, name: 'a.exe', size: 10, mime: 'application/x-msdownload' }), /الصور/);
const up = await fin(T, 'file_upload', { kind: 'expense', ownerId: e1.id, name: 'مصروف - بوفيه - 2026-12-01.pdf', size: 10, mime: 'application/pdf' });
assert.match(up.path, /^expense\/.+\.pdf$/);
assert.equal((await fin(viewer.token, 'file_download', { path: up.path })).name, 'مصروف - بوفيه - 2026-12-01.pdf');
await assert.rejects(() => fin(viewer.token, 'file_delete', { path: up.path }), e => e.code === '42501');
await assert.rejects(() => fin(T, 'delete_expense', { id: e1.id }), /مرفقات/);
await fin(T, 'file_delete', { path: up.path });
await fin(T, 'delete_expense', { id: e1.id });
console.log('finance db ok');
