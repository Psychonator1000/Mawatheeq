// «السيد» or «السيدة» (owner, 23 November 2026: «Mr and Mrs is a must in the app everywhere») and the boss's own claim
// as the template («same exact font, same exact size, same exact literally everything»). Synthetic data only.
import fs from 'node:fs';import assert from 'node:assert/strict';import { createRequire } from 'node:module';
import { PGlite } from '@electric-sql/pglite';import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { genderUnsure, guessGender, partyGender, genderWords, genderLine, nationalityPhrase, paperAddress, civilIdSex, extractFields, numericReadings, looksLikeCard } from '../lib/document-fields.ts';

// The debtor's civil ID card at the end of each payment order (owner, 24 November 2026, learnt from 189 orders): its
// machine-readable line, «Sex», or «الجنس» on the Kuwait Mobile ID screen; readings as the reader gives them (synthetic).
assert.equal(civilIdSex('IDKWT0000000000290010100123<<<\n9001015F2101174KWT12345678<<<0\nTEST<<SAMPLE'), 'f', 'The machine-readable line');
assert.equal(civilIdSex('A328824562284022801156<<< B6F2610139KWT21386686<<<8'), 'f', 'Its birth date lost, the M or F still there');
assert.equal(civilIdSex('9903171M2408224KVT16346384<<<2'), 'm', 'W read as V');
assert.equal(civilIdSex('8801012M2701019IND12345678<<<1'), 'm', 'A holder of another nationality');
assert.equal(civilIdSex('STATE OF KUWAIT CIVIL ID CARD Name TEST Sex F Nationality KWT'), 'f', 'The card\'s front');
assert.equal(civilIdSex('الجنسية\nكويتي\nالجنس\nذكر'), 'm', 'The Kuwait Mobile ID screen');
assert.equal(civilIdSex('الجنس : أنثى'), 'f');
assert.equal(civilIdSex('الجنسية : كويتية ذكر'), '', '«الجنسية» is not «الجنس»');
assert.equal(civilIdSex('تم التطعيم ذكر كويتي'), '', 'A value alone is not taken from a whole order…');
assert.equal(civilIdSex('تم التطعيم ذكر كويتي', true), 'm', '…but is from the card\'s page alone');
assert.equal(civilIdSex('Female', true), 'f'); assert.equal(civilIdSex('ذكر انثى', true), '', 'Both: neither');
assert.equal(civilIdSex('المبلغ المذكور أعلاه', true), '', 'Not inside another word');
assert.ok(looksLikeCard('الرقم المدني 290010100123 مسلسل آخر بطاقة') && looksLikeCard('IDKWT<<<') && !looksLikeCard('توكيل خاص أنا الموقع أدناه'), 'A card\'s page, not the power of attorney after it');
assert.match(numericReadings('B6F2610139KWT21386686<<<8 and 2026/11/24'), /B6F2610139KWT/, 'Kept by the numbers pass');
assert.equal(extractFields('الصفحة 1\nطلب استصدار أمر أداء\nضد: نجاه سالم\n\nالصفحة 9\n9211052F2101174KWT17753498<<<0').defendantGender, 'f', 'The order\'s reading carries it');
assert.equal(extractFields('الصفحة 1\nطلب استصدار أمر أداء\nضد: محمد سالم').defendantGender, undefined, 'No card read: left to the file');

// Names: women by «ة/ه» or known names; men otherwise, «عبدالله», «حمزة», «طه» included.
for (const n of ['بثينه زيد', 'فاطمة علي', 'عائشه', 'مريم', 'موضي', 'عذاري', 'مها', 'هيا', 'ماري', 'السيدة/ هند سالم', 'شيماء']) assert.equal(guessGender(n), 'f', n);
for (const n of ['أفراح سالم', 'هناء', 'انوار', 'المها خالد']) assert.equal(guessGender(n), 'f', n + ' (learnt from the civil ID cards)');
assert.equal(guessGender('فجرى عامر'), 'm', 'فجري is a man');
for (const n of ['محمد', 'عبدالله سالم', 'حمزة', 'أسامة', 'طه', 'مشاري', 'مصطفى', 'على', 'نصر الله', '', 'Ahmed']) assert.equal(guessGender(n), 'm', n);
assert.equal(partyGender('m', 'فاطمة'), 'm', 'The choice on the file wins'); assert.equal(partyGender('', 'فاطمة'), 'f'); assert.equal(partyGender('x', 'محمد'), 'm');
assert.deepEqual([genderWords('f').title, genderWords('m').title, genderWords('f', true).title], ['السيدة/', 'السيد/', 'السادة/']);
assert.equal(genderWords('f').heRefused, 'أنها امتنعت'); assert.equal(genderWords('m').toHim, 'إليه');
// Nationality: «كويتي الجنسية» for him, «كويتية الجنسية» for her.
assert.equal(nationalityPhrase('كويتي الجنسية', 'f'), 'كويتية الجنسية'); assert.equal(nationalityPhrase('مصر', 'f'), 'مصرية الجنسية');
assert.equal(nationalityPhrase('الصومال'), 'صومالي الجنسية'); assert.equal(nationalityPhrase('ارتيريا'), 'إريتري الجنسية');
assert.equal(nationalityPhrase('غير محدد الجنسية', 'f'), 'غير محددة الجنسية'); assert.equal(nationalityPhrase('الكويت'), 'كويتي الجنسية');
assert.equal(nationalityPhrase('المقيمين بصورة غير قانونية', 'f'), 'من المقيمين بصورة غير قانونية');
// The suggested papers' lines: «المدعى عليه/عليها», both ways, «للمدعى عليه» too.
assert.equal(genderLine('صورة البطاقة المدنية للمدعى عليه س، بتوقيع المدعى عليه.', 'f'), 'صورة البطاقة المدنية للمدعى عليها س، بتوقيع المدعى عليها.');
assert.equal(genderLine('للمدعى عليها', 'm'), 'للمدعى عليه');
// Addresses as the boss writes them.
assert.equal(paperAddress('خيطان - قطعة 5 - شارع 46 - قسيمة 162 - منزل 20 - الدور الأرضي - الرقم الآلي للوحدة 12203841'), 'خيطان، قطعة (5)، شارع (46)، قسيمة (162)، منزل (20). الدور الأرضي، الرقم الآلي للوحدة 12203841');
assert.equal(paperAddress('منطقة - قطعة 8 - شارع 873 - قسيمة 80 - منزل 11 - الرقم الآلي للعنوان 93425621 - الرقم الآلي للوحدة 18646547'), 'منطقة، قطعة (8)، شارع (873)، قسيمة (80)، منزل (11). الرقم الآلي للوحدة 18646547', 'The unit\'s number replaces the address\'s');
assert.equal(paperAddress('المحافظة - المنطقة - ق 3 - ش 11 - ج 2 - م 6039 - الرقم الآلي للعنوان: 13524559'), 'المحافظة، المنطقة، قطعة (3)، شارع (11)، جادة (2)، منزل (6039). الرقم الآلي للعنوان 13524559');
assert.equal(paperAddress('المنطقة - ق 5 - ش حمد الخال - م 35 - ش . - طابق 0 - شقة ب13'), 'المنطقة، قطعة (5)، شارع حمد الخال، منزل (35). الدور الأرضي، شقة (ب13)');
assert.equal(paperAddress('عنوان حر بلا أجزاء'), 'عنوان حر بلا أجزاء.'); assert.equal(paperAddress(''), '');

// The claim template: the boss's document with fields in place of his data; nothing of the real file left in it.
{const PizZip = createRequire(import.meta.url)('pizzip'), t = JSON.parse(fs.readFileSync('lib/data/templates.json', 'utf8'));
 const zip = new PizZip(t.claim, { base64: true }), xml = zip.file('word/document.xml').asText(), text = [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
 const fields = [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]))].sort();
 assert.deepEqual(fields, ['account', 'amount', 'amountWords', 'carries', 'civilId', 'company', 'companyAddress', 'companyCivil', 'companyRegister', 'court', 'defendant', 'demandDate', 'email', 'fullAddress', 'handedHim', 'heRefused', 'hearingCircuit', 'hearingCourt', 'hearingDate', 'hearingDay', 'informedHim', 'nationality', 'obligeHim', 'orderNumber', 'pays', 'rejectedDate', 'servedAt', 'summonedHim', 'title', 'toHim']);
 for (const w of ['{{title}} {{defendant}}', '{{nationality}}، {{carries}} بطاقة مدنية رقم ({{civilId}})', '{{servedAt}} في: {{fullAddress}}', '{{informedHim}} بالآتي', 'محكمة {{hearingCourt}} بجلستها', 'في يوم {{hearingDay}} الموافق {{hearingDate}} الدائرة ({{hearingCircuit}})', 'الكائن في: الصالحية، برج القبلة سكوير، الدور (24)']) assert.ok(text.includes(w), w);
 assert.equal(/\d{6,}|السيدة|إليها|كويتية|@/.test(text) || xml.includes('<w:hyperlink'), false, 'No data, no woman\'s words fixed, no link left from the boss\'s file');
 assert.equal(/[ء-ي]/.test(zip.file('word/footer1.xml').asText().replace(/<[^>]+>/g, '')), false, 'No initials in the footer');
 assert.match(zip.file('docProps/core.xml').asText(), /<cp:lastModifiedBy>Mawatheeq</, 'No employee\'s name in the file');}

// The server keeps the choice, refuses anything else, and keeps each further party's.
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
await db.exec(fs.readFileSync('supabase/migrations/20270101000000_party_gender.sql', 'utf8')); // Safe to run again.
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false)");
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts; set role anon");
const rpc = async (n, a) => (await db.query(`select public.${n}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a)).rows[0].r;
const s = await rpc('mawatheeq_local_login', ['owner', 'Synthetic-password-123']);
const d = (action, data) => rpc('mawatheeq_department_request', [s.token, action, JSON.stringify({ workspace: 'collections', ...data })]);
const id = crypto.randomUUID(), file = (payload, revision = 0) => ({ record: { id, workspace: 'collections', kind: 'file', caseId: '', subjectId: '', revision, payload: { code: 'G-1', company: 'شركة', defendant: 'خصم', amount: '1', ...payload } } });
await d('save_record', file({ defendantGender: 'f', defendants: [{ id: crypto.randomUUID(), name: 'آخر', gender: 'm' }] }));
let r = (await d('records_page', {})).find(x => x.id === id);
assert.equal(r.payload.defendantGender, 'f'); assert.equal(r.payload.defendants[0].gender, 'm');
await assert.rejects(d('save_record', file({ defendantGender: 'x' }, r.revision)), /ذكر/);
await assert.rejects(d('save_record', file({ defendants: [{ id: crypto.randomUUID(), name: 'آخر', gender: 'x' }] }, r.revision)), /ذكر/);
await d('save_record', file({}, r.revision));
r = (await d('records_page', {})).find(x => x.id === id);
assert.ok(!r.payload.defendantGender, 'Not chosen: left to the name');
// «make sure mrs is accurate» (owner, 25 November 2026): names the guess missed, titles, and names that do not tell.
for (const [name, want] of [['خلود سالم احمد', 'f'], ['سناء سالم احمد', 'f'], ['لاشيني راجا', 'f'], ['الدكتور منصور سالم', 'm'], ['الدكتورة نور سالم', 'f'], ['المهندسة سارة احمد', 'f']])
  assert.equal(guessGender(name), want, name);
for (const name of ['وعد سالم احمد', 'نور سالم احمد', 'دمشق سالم احمد']) assert.ok(genderUnsure(name, ''), name + ': a person chooses');
for (const name of ['محمد سالم', 'عبدالله سالم', 'حنان سالم', 'المها سالم', 'فاطمه سالم', 'سلامه سالم', 'الدكتور منصور سالم', 'الدكتورة نور سالم']) assert.ok(!genderUnsure(name, ''), name);
assert.ok(!genderUnsure('وعد سالم احمد', 'f'), 'chosen on the file');
assert.ok(!genderUnsure('', ''), 'no name: the name is what is missing');
{const ts=(await import('typescript')).default,compile=(file,rep={})=>{let c=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;for(const [a,b] of Object.entries(rep))c=c.replaceAll(a,b);return 'data:text/javascript;base64,'+Buffer.from(c).toString('base64')};
 const fieldsURL=compile('lib/document-fields.ts',{"'./kuwait-areas.ts'":"'"+compile('lib/kuwait-areas.ts')+"'"});
 const {missingDocumentFields,GENDER_UNSURE}=await import(compile('lib/collection-documents.ts',{"'./document-fields'":"'"+fieldsURL+"'"}));
 const data={defendant:'خصم اختبار',defendantGender:'',evidence:[]};
 assert.ok(missingDocumentFields(data,'claim').includes(GENDER_UNSURE),'The claim waits for a choice');
 assert.ok(!missingDocumentFields({...data,defendantGender:'m'},'claim').includes(GENDER_UNSURE),'Chosen: it prints');
 assert.ok(!missingDocumentFields({...data,defendant:'محمد سالم'},'claim').includes(GENDER_UNSURE),'A name that tells');}
console.log('Passed «السيد/السيدة»: women\'s and men\'s first names, the choice on the file first, «كويتية الجنسية», «المدعى عليها», the boss\'s address style, his claim as the template with fields only (no data, no initials, no names), and the server keeping the choice and refusing anything else.');

// A date the file does not have leaves its «بتاريخ» out of the claim (owner, 7 December 2026: «if there is a date then
// type it and if there is not then don't bother typing the line of the date to begin with»).
{ const { withoutMissingDates } = await import('../lib/document-fields.ts');
  const line = 'وقضي فيه بالرفض بتاريخ {{rejectedDate}}، مما حدا بها';
  assert.equal(withoutMissingDates(line, { rejectedDate: '' }), 'وقضي فيه بالرفض، مما حدا بها', 'No date: no «بتاريخ»');
  assert.equal(withoutMissingDates(line, { rejectedDate: '2026-10-01' }), line, 'A date: kept for the merge to fill');
  assert.equal(withoutMissingDates('أرسل بتاريخ {{demandDate}} وفقاً', {}), 'أرسل وفقاً', 'The demand letter too');
  assert.equal(withoutMissingDates('في يوم {{hearingDay}} الموافق {{hearingDate}}', {}), 'في يوم {{hearingDay}} الموافق {{hearingDate}}', 'The hearing\'s handwritten blanks stay'); }
console.log('withoutMissingDates ok');
