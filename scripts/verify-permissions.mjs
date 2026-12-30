import {createHash} from 'node:crypto';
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
for (const file of fs.readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()) await db.exec(fs.readFileSync('supabase/migrations/' + file,'utf8'));
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('admin',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Fixture-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const local=(token,action,data={})=>rpc('mawatheeq_local_request',[token,action,JSON.stringify(data)]);
const office=(token,action,data={})=>rpc('mawatheeq_office_request',[token,action,JSON.stringify(data)]);
const client=(token,action,data={})=>rpc('mawatheeq_client_request',[token,action,JSON.stringify(data)]);
const login=(username,password='Fixture-password-123')=>rpc('mawatheeq_local_login',[username,password]);
const denied=fn=>assert.rejects(fn,e=>e.code==='42501');
const admin=await login('admin');
const full=(await office(admin.token,'context')).permissions;
const noAccess={sections:[],caseScope:'selected',caseIds:[],canEdit:false,canExport:false};
const entityId='31000000-0000-4000-8000-000000000001',visibleContact='41000000-0000-4000-8000-000000000001',hiddenContact='41000000-0000-4000-8000-000000000002';
await client(admin.token,'save',{client:{id:entityId,name:'Fixture Organization',kind:'organization',sector:'other',contacts:[{id:visibleContact,name:'Allowed contact',phone:'private phone',notes:'private contact note'},{id:hiddenContact,name:'Secret contact'}],aliases:['Secret source spelling'],notes:'Secret entity note',needsReview:false,revision:0}});
let visible=await local(admin.token,'save_case',{case:{id:'allowed-case',client:'Fixture Organization',clientGroup:'Fixture Organization',clientEntityId:entityId,clientContactId:visibleContact,code:'ALLOWED',autoNumber:'123',opponent:'Visible Opponent',date:'2026-01-01',type:'حكم أول درجة',outcome:'لصالحنا',ruling:'Synthetic judgment',procedures:[],revision:0}});
const hidden=await local(admin.token,'save_case',{case:{...visible,id:'secret-case',clientContactId:hiddenContact,code:'SECRET',opponent:'Secret Opponent',revision:0}});
const other=await local(admin.token,'save_case',{case:{...visible,id:'other-case',client:'Hidden organization',clientGroup:'Hidden organization',clientEntityId:'',clientContactId:'',code:'OTHER',revision:0}});
const scoped={...noAccess,sections:['cases','clients','analytics','verification','work','conflicts'],caseIds:[visible.id]};
async function create(username,permissions){const m=await office(admin.token,'create_member',{username,password:'Temporary-password-123',...(permissions?{permissions}:{})});const session=await login(username,'Temporary-password-123');await local(session.token,'password',{currentPassword:'Temporary-password-123',newPassword:'Fixture-password-123'});return {...session,member:m};}
const reader=await create('reader',scoped),editor=await create('editor',{...scoped,canEdit:true,canExport:true}),empty=await create('no_access');
assert.deepEqual((await local(empty.token,'access')).sections,[],'creation without explicit grants is deny by default');
await denied(()=>local(empty.token,'cases_page'));
await denied(()=>office(empty.token,'work_page'));
const readerContext=await office(reader.token,'context');
assert.equal(readerContext.canManage,false);assert.equal(readerContext.members.some(m=>m.permissions),false,'staff cannot enumerate others grants');
for(const action of ['create_member','reset_member_password','set_member_enabled','set_member_access','access_history','export_page'])await denied(()=>office(reader.token,action,{id:reader.user.id,username:'escalate',password:'Bad-forged-password-123',permissions:full,revision:1,enabled:true,kind:'case_changes',role:'owner'}));
await denied(()=>office(admin.token,'set_member_access',{id:admin.user.id,permissions:noAccess,revision:0}));
await assert.rejects(()=>office(admin.token,'create_member',{username:'invalid_grant',password:'Temporary-password-123',permissions:{...scoped,sections:['settings']}}));
assert.ok((await login('invalid_grant','Temporary-password-123')).error,'invalid initial permissions roll back account creation');
await assert.rejects(()=>office(admin.token,'create_member',{username:'invalid_case',password:'Temporary-password-123',permissions:{...scoped,caseIds:['missing-case']}}));
await assert.rejects(()=>office(admin.token,'create_member',{username:'invalid_doc',password:'Temporary-password-123',permissions:{...scoped,sections:['documents']}}));
assert.deepEqual((await local(reader.token,'cases_page')).map(c=>c.id),[visible.id]);
assert.deepEqual(await local(reader.token,'cases_page',{offset:500}),[]);
const directory=(await client(reader.token,'list')).clients;
assert.equal(directory.length,1);assert.equal(directory[0].name,'Fixture Organization');assert.deepEqual(directory[0].contacts.map(p=>p.id),[visibleContact]);
assert.equal(directory[0].contacts[0].phone,'');assert.equal(directory[0].notes,'');assert.deepEqual(directory[0].aliases,[]);
assert.doesNotMatch(JSON.stringify(directory),/Secret|Hidden|private phone|private contact note/);
await denied(()=>client(editor.token,'save',{client:{...directory[0],name:'Changed shared entity'}}));
await denied(()=>local(reader.token,'save_case',{case:{...visible,notes:'read-only bypass'}}));
await denied(()=>local(editor.token,'save_case',{case:{...hidden,notes:'hidden write'}}));
await denied(()=>local(editor.token,'save_case',{case:{...visible,id:'restricted-new',revision:0}}));
await denied(()=>local(editor.token,'save_case',{case:{...visible,clientContactId:hiddenContact}}));
await denied(()=>local(editor.token,'save_case',{case:{...visible,clientGroup:'Changed global alias'}}));
await denied(()=>local(editor.token,'save_case',{case:{...visible,clientEntityId:other.clientEntityId}}));
const {clientContactId,clientGroup,...omittedLinks}=visible;
visible=await local(editor.token,'save_case',{case:{...omittedLinks,notes:'Allowed note'}});
assert.equal(visible.clientContactId,visibleContact,'omitting protected links cannot clear them');assert.equal(visible.clientGroup,'Fixture Organization');
for(const action of ['import_cases','save_rules'])await denied(()=>local(editor.token,action,{cases:[hidden],rules:{}}));
await denied(()=>local(reader.token,'check_export'));
assert.deepEqual(await local(editor.token,'check_export'),{});
for(const action of ['case_file','case_history','review','link_evidence'])await denied(()=>office(editor.token,action,{caseId:hidden.id,caseRevision:hidden.revision,scope:'judgment',decision:'needs_review',notes:'forged'}));
await denied(()=>office(reader.token,'review',{caseId:visible.id,caseRevision:visible.revision,scope:'judgment',decision:'needs_review',notes:'read-only bypass'}));
await office(editor.token,'review',{caseId:visible.id,caseRevision:visible.revision,scope:'judgment',decision:'needs_review',notes:'Request administrator check'});
await office(admin.token,'review',{caseId:hidden.id,caseRevision:hidden.revision,scope:'judgment',decision:'needs_review',notes:'Secret review note'});
assert.deepEqual((await office(reader.token,'reviews_page')).map(r=>r.caseId),[visible.id]);
const caseFile=await office(reader.token,'case_file',{caseId:visible.id});assert.ok(caseFile.history.length>0);assert.doesNotMatch(JSON.stringify(caseFile),/Secret review|Secret Opponent/);
const documentId='51000000-0000-4000-8000-000000000001';
const upload=await local(admin.token,'file_upload',{id:documentId});
await db.exec('reset role');await db.query("insert into storage.objects(bucket_id,name) values('mawatheeq-documents',$1)",[upload.path]);await db.exec('set role anon');
const document=await local(admin.token,'save_document',{id:documentId,payload:{purpose:'case-evidence'},filename:'Allowed-source.pdf',fileKey:upload.path,revision:0});
let evidence=await office(admin.token,'link_evidence',{caseId:visible.id,documentId,kind:'judgment',reference:'Synthetic source',pages:'1',revision:0});
assert.equal((await local(reader.token,'file_download',{id:documentId})).path,upload.path);
for(const action of ['documents_page','file_upload','file_cleanup','save_document'])await denied(()=>local(editor.token,action,{id:documentId,path:upload.path,payload:{},revision:document.revision}));
await office(admin.token,'review',{caseId:visible.id,caseRevision:visible.revision,scope:'judgment',decision:'verified',confirmed:true,notes:'Fixture reviewed',sourceType:'court_record',sourceReference:'Fixture source',evidenceIds:[evidence.id],evidenceVersions:{[evidence.id]:{linkRevision:evidence.revision,documentRevision:document.revision}}});
assert.equal((await office(reader.token,'case_file',{caseId:visible.id})).evidence.length,1);
await office(admin.token,'link_evidence',{caseId:hidden.id,documentId,kind:'judgment',reference:'Hidden shared source',pages:'2',revision:0});
await denied(()=>local(reader.token,'file_download',{id:documentId}));
const redacted=await office(reader.token,'case_file',{caseId:visible.id});assert.deepEqual(redacted.evidence,[]);assert.equal(redacted.reviews.every(r=>r.evidence.length===0),true);
assert.equal((await office(reader.token,'reviews_page')).every(r=>r.evidence.length===0),true,'review snapshots cannot reveal shared hidden attachments');
const work=(id,caseId,assigneeId)=>({id,caseId,title:'Fixture work',kind:'task',dueDate:'2026-10-08',dueTime:'',assigneeId,priority:'normal',status:'open',location:'',notes:'Synthetic note',completionNote:'',revision:0});
let task=await office(editor.token,'save_work',{item:work('61000000-0000-4000-8000-000000000001',visible.id,reader.user.id)});
const secretWork=await office(admin.token,'save_work',{item:{...work('61000000-0000-4000-8000-000000000002',hidden.id,admin.user.id),notes:'Secret work note'}});
const general=await office(admin.token,'save_work',{item:work('61000000-0000-4000-8000-000000000003','',admin.user.id)});
assert.deepEqual((await office(reader.token,'work_page')).map(w=>w.id),[task.id]);
// «الملفات»: the section can be given, and its holder reads the cases their access allows (here: the one case picked).
{const filer=await create('filer',{...noAccess,sections:['files'],caseIds:[visible.id]});
 const dept=(token,action,data={})=>rpc('mawatheeq_department_request',[token,action,JSON.stringify(data)]);
 assert.deepEqual((await dept(filer.token,'cases_page',{workspace:'files'})).map(c=>c.id),[visible.id],'The file room lists the cases its holder may see');
 await denied(()=>dept(reader.token,'cases_page',{workspace:'files'}));}
// «التقويم» for everyone: each account gets only the work assigned to it, even one that opens no page at all.
{const mine=await office(reader.token,'my_schedule',{from:'2026-10-01',to:'2026-10-31'});assert.deepEqual(mine.map(w=>w.id),[task.id],'Only my own work');assert.match(mine[0].caseRef,/./,'The case named when I may open it');
 assert.equal(JSON.stringify(mine).includes('Synthetic note'),false,'Notes are not part of the schedule');
 assert.deepEqual(await office(empty.token,'my_schedule',{from:'2026-10-01',to:'2026-10-31'}),[],'An account with no pages gets its own (empty) schedule');
 assert.deepEqual((await office(admin.token,'my_schedule',{from:'2026-10-01',to:'2026-10-31'})).map(w=>w.id).sort(),[secretWork.id,general.id].sort());
 await assert.rejects(()=>office(reader.token,'my_schedule',{from:'2026-01-01',to:'2026-12-31'}),/نطاق التاريخ/,'At most two months at a time');}
// Anyone can be given a general task, even an account without the tasks page; a case's task only to whoever may open it.
{const errand=await office(admin.token,'save_work',{item:work('61000000-0000-4000-8000-000000000009','',empty.user.id)});
 assert.deepEqual((await office(empty.token,'my_schedule',{from:'2026-10-01',to:'2026-10-31'})).map(w=>w.id),[errand.id],'A general task reaches an account with no pages');
 await denied(()=>office(admin.token,'save_work',{item:work('61000000-0000-4000-8000-00000000000a',hidden.id,empty.user.id)}));}
await denied(()=>office(editor.token,'save_work',{item:{...secretWork,caseId:visible.id,assigneeId:editor.user.id}}));
await denied(()=>office(editor.token,'save_work',{item:{...task,caseId:hidden.id}}));
await denied(()=>office(admin.token,'save_work',{item:{...secretWork,assigneeId:reader.user.id}}));
await denied(()=>office(reader.token,'save_work',{item:{...task,status:'done',completionNote:'Reader attempt'}}));
await denied(()=>office(reader.token,'work_history',{id:secretWork.id}));
await denied(()=>office(reader.token,'work_history',{id:general.id}));
const moved=await office(admin.token,'save_work',{item:{...secretWork,caseId:visible.id,notes:'Now visible',assigneeId:reader.user.id}});
assert.deepEqual(await office(reader.token,'work_history',{id:moved.id}),[],'moving work must not expose history from its old hidden case');
const withHistory=await office(editor.token,'save_work',{item:{...moved,notes:'Updated visible note'}});
assert.equal((await office(reader.token,'work_history',{id:withHistory.id})).length,1);
const caseOnly=await create('case_only',{...scoped,sections:['cases']});
await denied(()=>client(caseOnly.token,'list'));assert.equal((await client(caseOnly.token,'lookup')).clients.length,1);
for(const action of ['reviews_page','work_page','case_file'])await denied(()=>office(caseOnly.token,action,{caseId:visible.id}));
await denied(()=>local(caseOnly.token,'file_download',{id:documentId}));
const allCases=await create('all_cases',{...full,canEdit:false});
await local(admin.token,'save_case',{case:{...visible,id:'future-case',revision:0}});
assert.equal((await local(allCases.token,'cases_page')).length,4,'all-case scope includes future records');
{// Only what changed: a refresh returns the cases changed since the last look and a fingerprint of everything visible.
 const fp=rows=>createHash('sha256').update([...rows].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(r=>`${r.id}:${r.revision}`).join(',')).digest('hex');
 const all=await local(allCases.token,'cases_page'),first=await local(allCases.token,'cases_changes',{});
 assert.equal(first.count,4);assert.equal(first.fingerprint,fp(all),'The fingerprint covers every visible case and revision');assert.deepEqual(first.rows,[],'No «since» returns no rows');
 await db.exec("reset role;alter table public.mawatheeq_cases disable trigger mawatheeq_cases_touch;update public.mawatheeq_cases set updated_at=now()-interval '1 hour';alter table public.mawatheeq_cases enable trigger mawatheeq_cases_touch;set role anon");
 const quiet=await local(allCases.token,'cases_changes',{since:new Date().toISOString()});assert.deepEqual(quiet.rows,[],'Nothing changed, nothing sent');
 const saved=await local(admin.token,'save_case',{case:{...(await local(admin.token,'cases_page')).find(c=>c.id==='future-case').payload,id:'future-case',revision:all.find(c=>c.id==='future-case').revision}});
 const after=await local(allCases.token,'cases_changes',{since:new Date(Date.now()-5000).toISOString()});
 assert.deepEqual(after.rows.map(r=>r.id),['future-case'],'Only the saved case comes back');assert.equal(after.fingerprint,fp(await local(allCases.token,'cases_page')));
 const scoped=await local(reader.token,'cases_changes',{since:'2000-01-01T00:00:00Z'});
 assert.deepEqual(scoped.rows.map(r=>r.id),[visible.id],'A reader is only sent the cases they may see');assert.equal(scoped.count,1);
 await denied(()=>local(empty.token,'cases_changes',{}));void saved;}
await denied(()=>local(allCases.token,'save_document',{id:documentId,payload:{},revision:document.revision}));
await denied(()=>client(allCases.token,'save',{client:{...directory[0],name:'Readonly change'}}));
// No authenticated/JWT or private legacy shortcut can skip the local session/ACL.
await db.exec('reset role;set role authenticated');
for(const table of ['public.mawatheeq_cases','public.mawatheeq_documents','public.mawatheeq_members','public.mawatheeq_audit','mawatheeq_private.member_access','mawatheeq_private.access_changes'])await assert.rejects(()=>db.query('select * from '+table),/permission denied/);
for(const name of ['local_request_impl','office_request_impl','client_request_impl'])await assert.rejects(()=>db.query(`select mawatheeq_private.${name}($1,'rules','{}')`,[reader.token]),/permission denied/);
await assert.rejects(()=>db.query("select mawatheeq_private.mawatheeq_save_case('{}')"),/permission denied/);
assert.equal((await db.query("select count(*)::int n from storage.objects where bucket_id='mawatheeq-documents'")).rows[0].n,0);
await assert.rejects(()=>db.query("insert into storage.objects(bucket_id,name) values('mawatheeq-documents','documents/forged.pdf')"),/row-level security/);
await db.exec('reset role;set role anon');
const changed=await office(admin.token,'set_member_access',{id:reader.user.id,permissions:{...scoped,caseIds:[hidden.id]},revision:reader.member.permissions.revision});
await assert.rejects(()=>local(reader.token,'cases_page'),e=>e.code==='28000');
await assert.rejects(()=>local(reader.token,'password',{currentPassword:'Fixture-password-123',newPassword:'Stale-password-123'}),e=>e.code==='28000');
const readerAgain=await login('reader');assert.deepEqual((await local(readerAgain.token,'cases_page')).map(c=>c.id),[hidden.id]);
await assert.rejects(()=>office(admin.token,'set_member_access',{id:reader.user.id,permissions:scoped,revision:reader.member.permissions.revision}),e=>e.code==='PT409');
assert.equal((await office(admin.token,'access_history',{id:reader.user.id})).length,2);
await office(admin.token,'reset_member_password',{id:reader.user.id,password:'Reset-password-123'});
await assert.rejects(()=>local(readerAgain.token,'password',{currentPassword:'Fixture-password-123',newPassword:'Stale-password-123'}),e=>e.code==='28000');
const reset=await login('reader','Reset-password-123');assert.equal(reset.user.mustChangePassword,true);
await local(reset.token,'password',{currentPassword:'Reset-password-123',newPassword:'Fixture-password-123'});
assert.equal((await local(reset.token,'access')).revision,changed.revision);
await office(admin.token,'set_member_enabled',{id:reader.user.id,enabled:false});
await assert.rejects(()=>local(reset.token,'access'),e=>e.code==='28000');
assert.equal((await office(admin.token,'context')).canManage,true,'admin remains fully functional');
// Account names and directly set passwords: owner only, audited, sessions revoked on password changes.
for(const action of ['rename_member','set_member_password','account_history'])await denied(()=>office(editor.token,action,{id:editor.user.id,username:'escalated',password:'Forged-password-123',mustChange:false}));
await assert.rejects(()=>office(admin.token,'rename_member',{id:editor.user.id,username:'admin'}),/مستخدم بالفعل/);
await assert.rejects(()=>office(admin.token,'rename_member',{id:editor.user.id,username:'x'}),/3 إلى 32/);
assert.equal((await office(admin.token,'rename_member',{id:editor.user.id,username:'Legal.Editor'})).username,'legal.editor');
assert.equal((await local(editor.token,'access')).canEdit,true,'renaming keeps the current session');
assert.equal((await login('editor')).token,undefined,'the old username no longer signs in');const renamed=await login('legal.editor');assert.equal(renamed.user.username,'legal.editor');
assert.equal((await office(admin.token,'rename_member',{id:admin.user.id,username:'office.owner'})).username,'office.owner');
assert.equal((await login('office.owner')).user.role,'owner');
await assert.rejects(()=>office(admin.token,'set_member_password',{id:admin.user.id,password:'Owner-direct-123',mustChange:false}),/قائمة الحساب/);
await assert.rejects(()=>office(admin.token,'set_member_password',{id:editor.user.id,password:'short',mustChange:false}),/12 حرفاً/);
await assert.rejects(()=>office(admin.token,'set_member_password',{id:editor.user.id,password:'Permanent-password-123'}),/عند الدخول/);
assert.equal((await office(admin.token,'set_member_password',{id:editor.user.id,password:'Permanent-password-123',mustChange:false})).mustChangePassword,false);
await assert.rejects(()=>local(renamed.token,'access'),e=>e.code==='28000');
const permanent=await login('legal.editor','Permanent-password-123');assert.equal(permanent.user.mustChangePassword,false);assert.equal((await local(permanent.token,'access')).canEdit,true);
await office(admin.token,'set_member_password',{id:editor.user.id,password:'Temporary-again-123',mustChange:true});
assert.equal((await login('legal.editor','Temporary-again-123')).user.mustChangePassword,true);
assert.deepEqual((await office(admin.token,'account_history',{id:editor.user.id})).map(h=>h.change),['password','password','rename']);
assert.equal((await office(admin.token,'context')).canManage,true);
// Display names and owner-only switching to a staff account without its password.
await office(admin.token,'set_display_name',{id:editor.user.id,displayName:'  ا/ محامٍ   تجريبي '});
// Kept plain, without the courtesy title (owner, 11 November 2026): «أ/» is added where names are shown.
assert.equal((await office(admin.token,'context')).members.find(m=>m.id===editor.user.id).displayName,'محامٍ تجريبي');
await assert.rejects(()=>office(admin.token,'switch_user',{id:editor.user.id}),/كلمة مرور مؤقتة/,'a pending temporary password blocks switching');
await office(admin.token,'set_member_password',{id:editor.user.id,password:'Permanent-password-123',mustChange:false});
const fresh=await login('legal.editor','Permanent-password-123');
for(const action of ['switch_user','set_display_name'])await denied(()=>office(fresh.token,action,{id:editor.user.id,displayName:'x'}));
await assert.rejects(()=>office(admin.token,'switch_user',{id:admin.user.id}),/الموظفين فقط/);
const switched=await office(admin.token,'switch_user',{id:editor.user.id});
assert.equal(switched.user.username,'legal.editor');assert.match(switched.token,/^[a-f0-9]{64}$/);
const asEditor=await office(switched.token,'context');assert.equal(asEditor.canManage,false);assert.equal(asEditor.user.id,editor.user.id);assert.equal(asEditor.switchedBy,'office.owner');
await denied(()=>office(switched.token,'switch_user',{id:editor.user.id}));await denied(()=>office(switched.token,'set_member_access',{id:editor.user.id,permissions:full,revision:99}));
assert.deepEqual((await local(switched.token,'cases_page')).map(c=>c.id).sort(),(await local(fresh.token,'cases_page')).map(c=>c.id).sort(),'a switched session has exactly the employee permissions');
assert.equal((await office(admin.token,'context')).canManage,true,'the owner session stays valid while switched');
assert.equal((await office(admin.token,'context')).switchedBy,null);
await office(admin.token,'set_member_enabled',{id:editor.user.id,enabled:false});await assert.rejects(()=>local(switched.token,'access'),e=>e.code==='28000');
await assert.rejects(()=>office(admin.token,'switch_user',{id:editor.user.id}),/موقوف/);
assert.deepEqual((await office(admin.token,'account_history',{id:editor.user.id})).slice(0,3).map(h=>h.change),['switch','password','display_name']);
// "His own cases": lawyer names follow the cases' lawyer field, including cases added or reassigned later.
{const lawyerScope={...noAccess,sections:['cases','work'],canEdit:true,lawyerNames:['  المحامي المثال ']};
 await assert.rejects(()=>office(admin.token,'create_member',{username:'bad_lawyers',password:'Temporary-password-123',permissions:{...lawyerScope,lawyerNames:'not a list'}}),/غير صالحة/);
 const own=await create('own_lawyer',lawyerScope);
 // Stored trimmed and without the courtesy title (owner, 11 November 2026); the case's «المحامى  المثال» below is the same lawyer.
 assert.deepEqual((await local(own.token,'access')).lawyerNames,['المثال'],'Names are stored trimmed, without the title');
 assert.deepEqual(await local(own.token,'cases_page'),[],'No case carries the name yet');
 const mine=await local(admin.token,'save_case',{case:{...visible,id:'lawyer-case',code:'MINE',lawyer:'المحامى  المثال',revision:0}});
 await local(admin.token,'save_case',{case:{...visible,id:'lawyer-other',code:'NOT-MINE',lawyer:'محامٍ آخر',revision:0}});
 assert.deepEqual((await local(own.token,'cases_page')).map(c=>c.id),['lawyer-case'],'A new case with his name (any spelling variant) appears; others stay hidden');
 await denied(()=>local(own.token,'save_case',{case:{...visible,id:'lawyer-other',code:'TAKE',lawyer:'المحامي المثال',revision:1}}));
 const edited=await local(own.token,'save_case',{case:{...mine,notes:'own edit'}});assert.equal(edited.notes,'own edit','He can edit his own case');
 await local(admin.token,'save_case',{case:{...edited,lawyer:'محامٍ آخر'}});
 assert.deepEqual(await local(own.token,'cases_page'),[],'Reassigning the case removes it');
 const ctx=await office(admin.token,'context');const m=ctx.members.find(x=>x.username==='own_lawyer');
 await office(admin.token,'set_member_access',{id:m.id,revision:m.permissions.revision,permissions:{...m.permissions,caseScope:'all',lawyerNames:['المحامي المثال']}});
 const again=await login('own_lawyer');assert.equal((await local(again.token,'access')).lawyerNames,undefined,'All-case scope drops the names');
 const history=await office(admin.token,'access_history',{id:m.id});assert.ok(history.some(h=>JSON.stringify(h).includes('lawyerNames')),'The audit records the names');}
// Job roles label the account and travel with its permissions; they grant nothing by themselves.
{await assert.rejects(()=>office(admin.token,'create_member',{username:'bad_role',password:'Temporary-password-123',permissions:{...noAccess,jobRole:'owner'}}),/دور الموظف/);
 const clerk=await create('role_clerk',{...noAccess,jobRole:'secretary'});
 const access=await local(clerk.token,'access');assert.equal(access.jobRole,'secretary');assert.deepEqual(access.sections,[],'A role alone opens no page');
 await denied(()=>local(clerk.token,'cases_page'));
 const ctx=await office(admin.token,'context');const m=ctx.members.find(x=>x.username==='role_clerk');assert.equal(m.permissions.jobRole,'secretary');
 await office(admin.token,'set_member_access',{id:m.id,revision:m.permissions.revision,permissions:{...m.permissions,jobRole:'lawyer',sections:['cases'],lawyerNames:['المحامي المثال']}});
 const history=await office(admin.token,'access_history',{id:m.id});assert.equal(history[0].after.jobRole,'lawyer','The audit records the role');assert.deepEqual(history[0].after.lawyerNames,['المثال'],'Names still stored with a role (without the title)');
 // Newer roles are labels too; changing only the role keeps the pages and is audited.
 for(const role of ['counsel','callCenter','courier','sessionsClerk','officeAdmin','executionClerk','archivist']){
  const cur=(await office(admin.token,'context')).members.find(x=>x.username==='role_clerk').permissions;
  const saved=await office(admin.token,'set_member_access',{id:m.id,revision:cur.revision,permissions:{...cur,jobRole:role}});
  const now=(await office(admin.token,'context')).members.find(x=>x.username==='role_clerk').permissions;
  assert.equal(now.jobRole,role,role+' is stored');assert.deepEqual(now.sections,['cases'],'Changing the role alone keeps the pages');assert.deepEqual(now.lawyerNames,['المثال']);
  assert.equal((await office(admin.token,'access_history',{id:m.id}))[0].after.jobRole,role,'The audit records '+role);void saved;
 }
 const cur=(await office(admin.token,'context')).members.find(x=>x.username==='role_clerk').permissions;
 await assert.rejects(()=>office(admin.token,'set_member_access',{id:m.id,revision:cur.revision,permissions:{...cur,jobRole:'boss'}}),/دور الموظف/,'Unknown roles are still rejected');
 // Several jobs per employee: stored in order without repeats, the first is the main job, audited; jobs grant nothing.
 {const now=()=>office(admin.token,'context').then(c=>c.members.find(x=>x.username==='role_clerk').permissions);
  let p=await now();
  await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,jobRoles:['officeBoy','driver','officeBoy','networkEngineer']}});
  p=await now();assert.deepEqual(p.jobRoles,['officeBoy','driver','networkEngineer']);assert.equal(p.jobRole,'officeBoy','The first job is the main one');
  assert.deepEqual(p.sections,['cases'],'Jobs alone change no pages');
  assert.deepEqual((await office(admin.token,'access_history',{id:m.id}))[0].after.jobRoles,['officeBoy','driver','networkEngineer'],'The audit records every job');
  assert.deepEqual((await local((await login('role_clerk')).token,'access')).jobRoles,['officeBoy','driver','networkEngineer'],'The account sees its jobs');
  for(const role of ['traineeLawyer','legalResearcher','translator','receptionist','dataEntry','representative','developer','itSupport','engineer']){
   p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,jobRole:role,jobRoles:undefined}});
   p=await now();assert.equal(p.jobRole,role,role+' alone is stored');assert.deepEqual(p.jobRoles,[role]);}
  p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,jobRole:'lawyer',jobRoles:['lawyer','counsel']}});
  p=await now();assert.deepEqual(p.jobRoles,['lawyer','counsel'],'Earlier jobs combine too');assert.equal(p.jobRole,'lawyer');
  await assert.rejects(async()=>{const q=await now();await office(admin.token,'set_member_access',{id:m.id,revision:q.revision,permissions:{...q,jobRoles:['lawyer','boss']}})},/دور الموظف/,'Unknown jobs in the list are rejected');
  // What the account sees, down to each field: stored after the jobs, audited, returned to the account; bad values rejected.
  p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,accountKind:'counsel',view:{'tab:finance':'hide','card:contract':'read','field:contractFee':'hide'}}});
  p=await now();assert.deepEqual(p.view,{'tab:finance':'hide','card:contract':'read','field:contractFee':'hide'});assert.equal(p.accountKind,'counsel');assert.deepEqual(p.jobRoles,['lawyer','counsel'],'The jobs stay');
  assert.deepEqual((await office(admin.token,'access_history',{id:m.id}))[0].after.view,p.view,'The audit records the view');
  assert.deepEqual((await local((await login('role_clerk')).token,'access')).view,p.view,'The account receives its view');
  for(const bad of [{view:{'tab:finance':'maybe'}},{view:{'drop table':'hide'}},{accountKind:'boss'},{clientEntityIds:['x']}])
   await assert.rejects(async()=>{const q=await now();await office(admin.token,'set_member_access',{id:m.id,revision:q.revision,permissions:{...q,...bad}})},/راجع/,'Rejected: '+JSON.stringify(bad));
  // A new page shown to a restricted account keeps its «show» (lib/view-map.ts: new pages start hidden for them).
  p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,view:{'page:roll':'hide','page:future':'show'}}});
  p=await now();assert.deepEqual(p.view,{'page:roll':'hide','page:future':'show'},'«show» is stored for a new page');
  p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,view:{}}});
  p=await now();assert.deepEqual(p.view,{},'Everything shown again');assert.equal(p.accountKind,'counsel','The kind is kept');
  await assert.rejects(async()=>{const q=await now();await office(admin.token,'set_member_access',{id:m.id,revision:q.revision,permissions:{...q,jobRoles:'lawyer'}})},/دور الموظف/);
  p=await now();await office(admin.token,'set_member_access',{id:m.id,revision:p.revision,permissions:{...p,jobRole:undefined,jobRoles:[]}});
  p=await now();assert.equal(p.jobRole,undefined,'Jobs can be cleared');assert.equal(p.jobRoles,undefined);}}
// Delegated admins: specific powers, granted only by holders, never over the owner, oneself or a stronger admin.
{const pw='Temporary-password-123',ready=async(u)=>{const t=await login(u,pw);await local(t.token,'password',{currentPassword:pw,newPassword:'Fixture-password-123'});return login(u)};
 const id=async u=>(await office(admin.token,'context')).members.find(m=>m.username===u);
 await assert.rejects(()=>office(admin.token,'create_member',{username:'bad_powers',password:pw,permissions:{...noAccess,adminPowers:['everything']}}),/صلاحيات الإدارة غير صالحة/);
 await office(admin.token,'create_member',{username:'deputy',password:pw,permissions:{...full,adminPowers:['staff','chat']}});
 await office(admin.token,'create_member',{username:'keeper',password:pw,permissions:{...noAccess,adminPowers:['backup','settings']}});
 await office(admin.token,'create_member',{username:'recorder',password:pw,permissions:{...full,adminPowers:['records']}});
 assert.deepEqual((await id('recorder')).permissions.adminPowers,['records'],'Editing and removing sessions and procedures is its own power');
 const deputy=await ready('deputy'),keeper=await ready('keeper');
 assert.deepEqual((await local(deputy.token,'access')).adminPowers,['chat','staff']);
 const dctx=await office(deputy.token,'context');assert.equal(dctx.canManage,true,'Staff power opens account management');assert.ok(dctx.members.some(m=>m.permissions),'and the grants list');
 // The deputy runs the staff list on the owner's behalf.
 await office(deputy.token,'create_member',{username:'helper',password:pw,permissions:{...scoped,adminPowers:['staff']}});
 const helper=await ready('helper');assert.deepEqual((await local(helper.token,'access')).adminPowers,['staff'],'An admin delegates powers they hold');
 await denied(()=>office(deputy.token,'create_member',{username:'too_much',password:pw,permissions:{...noAccess,adminPowers:['settings']}}));
 let h=await id('helper');await office(deputy.token,'set_member_access',{id:h.id,revision:h.permissions.revision,permissions:{...h.permissions,adminPowers:[]}});
 assert.equal((await local((await login('helper')).token,'access')).adminPowers,undefined,'An admin removes another admin\'s powers');
 await assert.rejects(()=>local(helper.token,'access'),e=>e.code==='28000','Changing powers ends the sessions');
 h=await id('helper');await office(deputy.token,'set_member_access',{id:h.id,revision:h.permissions.revision,permissions:{...h.permissions,canEdit:false}});
 assert.equal((await id('helper')).permissions.adminPowers,undefined,'Omitting adminPowers keeps none');
 // Never oneself, the owner, or an admin with powers the actor lacks.
 const d=await id('deputy'),k=await id('keeper');
 await denied(()=>office(deputy.token,'set_member_access',{id:d.id,revision:d.permissions.revision,permissions:{...d.permissions,adminPowers:['staff','chat','backup']}}));
 for(const [action,extra] of [['set_member_enabled',{enabled:false}],['rename_member',{username:'hijack'}],['set_display_name',{displayName:'x'}],['set_member_password',{password:'Another-password-123',mustChange:false}],['switch_user',{}]]){
  await denied(()=>office(deputy.token,action,{id:admin.user.id,...extra}));await denied(()=>office(deputy.token,action,{id:k.id,...extra}));}
 await denied(()=>office(deputy.token,'set_member_access',{id:k.id,revision:k.permissions.revision,permissions:{...k.permissions,adminPowers:[]}}));
 // Powers stay within their area.
 await denied(()=>local(deputy.token,'save_rules',{rules:{first:30,appeal:30,objection:8,execution:30,warning:7}}));
 await denied(()=>office(deputy.token,'export_page',{kind:'cases'}));
 await denied(()=>office(keeper.token,'create_member',{username:'nope',password:pw}));
 // The full backup is the owner's alone: an account holding the backup power is refused it too.
 await assert.rejects(()=>office(keeper.token,'export_page',{kind:'cases'}),/لحساب مالك التطبيق فقط/);
 assert.equal((await office(keeper.token,'context')).canManage,false);
 const rules=await local(admin.token,'rules');await local(keeper.token,'save_rules',{rules});assert.deepEqual(await local(admin.token,'rules'),rules,'The settings power saves office rules');
 // The sittings of a degree the case has left: changed, moved and removed by whoever holds the power; nothing else of it (30 December 2026).
 {const recorder=await ready('recorder'),S=(id,date,decision)=>({id,date,kind:'جلسة',venue:'المحكمة',decision,text:decision}),other={id:'st-n',date:'2026-02-03',kind:'حكم / إجراء',text:'أمر أداء'};
  let c=await local(admin.token,'save_case',{case:{id:'closed-sittings',client:'عميل الدرجات',opponent:'خصم',code:'CLS-1',autoNumber:'771',date:'2026-01-01',type:'حكم أول درجة',outcome:'لصالحنا',caseNumber:'2026/71',procedures:[]}});
  const stage={id:'st-1',level:'ابتدائي',caseNumber:'2026/71',autoNumber:'771',date:'2026-01-01',type:'حكم أول درجة',outcome:'لصالحنا',procedures:[S('st-a','2026-01-02','للاطلاع'),other,S('st-b','2026-11-08','تأجيل إداري')]};
  c=await local(admin.token,'save_case',{case:{...c,stage:'استئناف',type:'حكم استئناف',date:'',stages:[stage]}});const kept=c.stages[0],put=(token,procedures,more={},now=c.procedures)=>local(token,'save_case',{case:{...c,procedures:now,stages:[{...kept,...more,procedures}]}});
  const edited=[S('st-a','2026-01-02','للحكم'),other,kept.procedures[2]],shut=run=>assert.rejects(run,/مغلقة/);
  await shut(()=>put(deputy.token,edited));
  for(const [list,more] of [[edited,{outcome:'غير صالحنا'}],[[edited[0],{...other,text:'غيره'},edited[2]]],[[edited[0],edited[2]]],[[...edited,S('st-x','','للحكم')]],[[...edited,{...other,id:'st-y'}]]])await shut(()=>put(recorder.token,list,more));
  await shut(()=>local(recorder.token,'save_case',{case:{...c,stages:[]}}));
  const as=await office(admin.token,'switch_user',{id:(await id('recorder')).id});await shut(()=>put(as.token,edited));
  c=await put(recorder.token,edited);assert.equal(c.stages[0].procedures[0].decision,'للحكم');assert.deepEqual([c.stages[0].closedAt,c.stages[0].closedBy],[kept.closedAt,kept.closedBy]);
  // Moved to the degree it was held in, and one of that degree removed.
  c=await put(recorder.token,edited.slice(0,2),{},[edited[2]]);assert.deepEqual([c.procedures.map(p=>p.id),c.stages[0].procedures.map(p=>p.id)],[['st-b'],['st-a','st-n']]);
  c=await put(recorder.token,[other]);assert.deepEqual(c.stages[0].procedures,[other]);}
 // A switched session never carries admin powers, even the owner's switch into an admin.
 const sw=await office(admin.token,'switch_user',{id:d.id});await denied(()=>office(sw.token,'create_member',{username:'via_switch',password:pw}));
 assert.equal((await office(sw.token,'context')).canManage,false);
 const history=await office(admin.token,'access_history',{id:d.id});assert.deepEqual(history[0].after.adminPowers,['chat','staff'],'The audit records the powers');}
// Light case lists: older sessions stay on the server, the whole case is read on demand, and a light copy is never saved.
{const day=n=>{const d=new Date();d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const old=i=>({id:'old'+i,kind:'جلسة',date:`2020-01-${String(i+1).padStart(2,'0')}`,text:'قديمة '+i,decision:'تأجيل'});
 const procedures=[...Array.from({length:8},(_,i)=>old(i)),{id:'j1',kind:'حكم / إجراء',date:'2019-05-01',text:'حكم ابتدائي'},{id:'recent',kind:'جلسة',date:day(-10),text:'حديثة'}];
 await local(admin.token,'save_case',{case:{...visible,id:'heavy-case',code:'HEAVY',clientContactId:'',revision:0,procedures}});
 const whole=(await local(admin.token,'cases_page',{})).find(r=>r.id==='heavy-case');
 assert.equal(whole.payload.procedures.length,10,'Without «light» the list is whole');assert.equal('proceduresTrimmed' in whole.payload,false);
 const light=(await local(admin.token,'cases_page',{light:true})).find(r=>r.id==='heavy-case');
 assert.deepEqual(light.payload.procedures.map(p=>p.id),['old6','old7','j1','recent'],'Judgments, recent entries and the last three sessions stay, in order');
 assert.deepEqual([light.payload.proceduresTrimmed,light.payload.proceduresTotal,light.payload.proceduresKept],[true,10,['old6','old7','j1','recent']]);
 assert.equal((await local(admin.token,'cases_page',{light:true})).find(r=>r.id===visible.id).payload.proceduresTrimmed,undefined,'A short history is left as it is');
 const changes=await local(admin.token,'cases_changes',{light:true,since:'2000-01-01T00:00:00Z'});assert.equal(changes.rows.find(r=>r.id==='heavy-case').payload.proceduresTrimmed,true,'Changes come light too');
 await assert.rejects(()=>local(admin.token,'save_case',{case:{...light.payload,id:'heavy-case',revision:light.revision}}),/مختصرة/,'A light copy is never saved');
 await assert.rejects(()=>local(admin.token,'import_cases',{cases:[light.payload]}),/مختصرة/);
 const full=await local(admin.token,'case_full',{id:'heavy-case'});assert.equal(full.payload.procedures.length,10,'The whole case on demand');
 await assert.rejects(()=>local(reader.token,'case_full',{id:'heavy-case'}),'Only cases the reader may see');
 const {restoreHistory,isTrimmed}=await import('../lib/case-trim.ts');
 const edited={...light.payload,procedures:[...light.payload.procedures.filter(p=>p.id!=='old7'),{id:'new',kind:'جلسة',date:day(0),text:'جديدة'}]};
 const back=restoreHistory(edited,full.payload);
 assert.deepEqual(back.procedures.map(p=>p.id),['old0','old1','old2','old3','old4','old5','old6','j1','recent','new'],'Older entries come back; edits to the shown ones stand');
 assert.equal(isTrimmed(back),false);assert.equal('proceduresKept' in back,false);
 const saved=await local(admin.token,'save_case',{case:{...back,id:'heavy-case',revision:light.revision}});assert.equal(saved.revision,light.revision+1);}
// Client accounts and what an account may see, enforced by the server.
{
 const caseOf=async(token,id)=>(await local(token,'case_full',{id})).payload;
 let cur=await local(admin.token,'case_full',{id:'allowed-case'});
 await local(admin.token,'save_case',{case:{...cur.payload,contractFee:'500',notes:'internal note',revision:cur.revision,
  procedures:[{id:'pv-1',kind:'جلسة',date:'2026-01-01',text:'session'},{id:'pv-2',kind:'إجراء',date:'2026-01-02',text:'internal step'}]}});
 // Asked for every page, all cases, editing and export: a client account gets its own cases, read only, the cases pages only.
 const cl=await create('client_view',{sections:['overview','cases','accounting','clients'],caseScope:'all',caseIds:[],
  canEdit:true,canExport:true,adminPowers:['staff'],accountKind:'client',clientEntityIds:[entityId],view:{'field:contractFee':'hide','card:classify':'hide','tab:history':'hide'}}),acc=await local(cl.token,'access');
 assert.equal(acc.accountKind,'client');assert.equal(acc.canEdit,false);assert.equal(acc.canExport,false);assert.equal(acc.caseScope,'selected');
 assert.deepEqual([...acc.sections].sort(),['cases','overview']);const own=(await local(admin.token,'cases_page',{offset:0})).filter(r=>r.payload.clientEntityId===entityId).map(r=>r.id).sort();
 assert.ok(own.includes('allowed-case')&&!own.includes('other-case'));assert.deepEqual([...acc.caseIds].sort(),own,'Exactly the cases of its client file');assert.deepEqual(acc.adminPowers||[],[]);
 const page=await local(cl.token,'cases_page',{offset:0});
 assert.deepEqual(page.map(r=>r.id).sort(),own,'Its case list is those cases');
 const seen=page.find(r=>r.id==='allowed-case').payload;
 assert.equal(seen.contractFee,undefined,'A hidden field never reaches the client');assert.equal(seen.notes,undefined,'A hidden card never reaches the client');
 assert.deepEqual(seen.procedures.map(p=>p.id),['pv-1'],'With the history tab hidden, only the sessions');
 assert.equal((await caseOf(cl.token,'allowed-case')).contractFee,undefined);
 await assert.rejects(()=>local(cl.token,'case_full',{id:'other-case'}),/غير متاحة/,'Another client\'s case is refused');
 await assert.rejects(()=>local(cl.token,'save_case',{case:{...seen,opponent:'changed'}}),'A client account cannot save');
 for(const fn of ['mawatheeq_comment_request','mawatheeq_chat_request','mawatheeq_mail_request','mawatheeq_department_request','mawatheeq_case_file_request'])
  await assert.rejects(()=>rpc(fn,[cl.token,'list',JSON.stringify({})]),/حساب الموكل/,fn+' refuses a client account');
 // The office's papers and the handover of work too: no draft, no name of the staff, and nothing written (owner, 26 December 2026).
 const paperOf=(token,action,data={})=>rpc('mawatheeq_paper_request',[token,action,JSON.stringify(data)]);
 const draft=await paperOf(admin.token,'save',{paper:{kind:'memo',caseId:'allowed-case',title:'office draft',fields:{}}});
 for(const [action,data] of [['settings',{}],['list',{caseId:'allowed-case'}],['get',{id:draft.id}],['first_sitting',{caseId:'allowed-case'}],['inbox',{}],['handovers',{}],['save',{paper:{kind:'note',caseId:'allowed-case',fields:{}}}],['delete',{id:draft.id}]])
  await assert.rejects(()=>paperOf(cl.token,action,data),/حساب الموكل/,'The papers refuse a client account: '+action);
 assert.equal((await paperOf(admin.token,'list',{caseId:'allowed-case'})).papers.length,1,'The office has them as before');await paperOf(admin.token,'delete',{id:draft.id});
 // A new case of the same client file joins the account's cases; moved to another client, it leaves.
 await local(admin.token,'save_case',{case:{...cur.payload,id:'client-new-case',code:'9901',autoNumber:'990000001',revision:0}});
 assert.ok((await local(cl.token,'access')).caseIds.includes('client-new-case'),'A new case of the client file is visible');
 cur=await local(admin.token,'case_full',{id:'client-new-case'});
 const secondEntity='31000000-0000-4000-8000-000000000099';
 await client(admin.token,'save',{client:{id:secondEntity,name:'Second Organization',kind:'organization',sector:'other',contacts:[],aliases:[],notes:'',needsReview:false,revision:0}});
 await local(admin.token,'save_case',{case:{...cur.payload,clientEntityId:secondEntity,clientContactId:'',client:'Second Organization',clientGroup:'Second Organization',revision:cur.revision}});
 assert.ok(!(await local(cl.token,'access')).caseIds.includes('client-new-case'),'Moved to another client, it is gone');
 await assert.rejects(()=>office(admin.token,'create_member',{username:'client_none',password:'Fixture-password-123',permissions:{sections:['cases'],caseScope:'all',caseIds:[],canEdit:false,canExport:false,accountKind:'client'}}),/ملف الموكل/,'A client account needs its client file');
 // Staff with hidden and read-only fields: neither is sent nor changed through a save.
 const st=await create('locked_staff',{sections:['cases'],caseScope:'all',caseIds:[],canEdit:true,canExport:false,view:{'field:contractFee':'read','field:notes':'hide'}});
 cur=await local(st.token,'case_full',{id:'allowed-case'});
 assert.equal(cur.payload.notes,undefined,'Hidden from staff too');assert.equal(cur.payload.contractFee,'500','Read-only is sent');
 await local(st.token,'save_case',{case:{...cur.payload,contractFee:'999',notes:'overwritten',opponent:'Changed opponent',revision:cur.revision}});
 const after=(await local(admin.token,'case_full',{id:'allowed-case'})).payload;
 assert.equal(after.contractFee,'500','A read-only field keeps its value');assert.equal(after.notes,'internal note','A hidden field keeps its value');
 assert.equal(after.opponent,'Changed opponent','Other fields save normally');
}
// The office code is fixed: an editor keeps it, only an admin changes it.
{const coder=await create('code_editor',{sections:['cases'],caseScope:'all',caseIds:[],canEdit:true,canExport:false});
 let lockCase=await local(admin.token,'save_case',{case:{...visible,id:'lock-case',code:'LOCK-1',opponent:'Lock Opponent',revision:0}});
 await assert.rejects(()=>local(coder.token,'save_case',{case:{...lockCase,code:'LOCK-2'}}),e=>e.code==='42501','An editor cannot change the office code');
 lockCase=await local(coder.token,'save_case',{case:{...lockCase,opponent:'Lock Opponent 2'}});assert.equal(lockCase.code,'LOCK-1','Saving with the same code still works');
 lockCase=await local(admin.token,'save_case',{case:{...lockCase,code:'LOCK-9'}});assert.equal(lockCase.code,'LOCK-9','An admin changes the code');}
// A filter the account cannot step out of (owner, 30 November 2026): «قضايا الخبراء فقط», the cases ever with the experts.
{const expertCase=await local(admin.token,'save_case',{case:{...visible,id:'expert-case',code:'EXP-1',revision:0,procedures:[{id:'e1',kind:'جلسة خبراء',date:'2026-11-01',venue:'الخبراء',decision:'لسداد امانه الخبير',text:'لسداد امانه الخبير'}]}});
 const lawyerOwn=await local(admin.token,'save_case',{case:{...visible,id:'lawyer-own',code:'OWN-1',lawyer:'محامٍ تجريبي',revision:0,procedures:[]}});
 const expert=await create('expert_only',{...scoped,sections:['cases'],caseScope:'all',caseIds:[],lawyerNames:['محامٍ تجريبي'],caseFilter:'experts'});
 const ids=async()=>(await local(expert.token,'cases_page')).map(c=>c.id).sort();
 assert.deepEqual(await ids(),[expertCase.id],'Only the expert cases, whatever else was chosen (all cases, lawyer names)');
 assert.deepEqual((await local(expert.token,'access')).caseFilters,{experts:'yes'},'The experts-only choice of before is the fixed filter {experts: yes}');
 await assert.rejects(()=>local(expert.token,'case_full',{id:lawyerOwn.id}),/غير متاحة|صلاحية/,'Another case is not opened');
 // A case that goes to the experts later joins by itself, and stays after.
 const later=await local(admin.token,'save_case',{case:{...lawyerOwn,procedures:[{id:'e2',kind:'جلسة',date:'2026-11-20',venue:'المحكمة',decision:'للحكم (احاله الي الخبراء)',text:'للحكم (احاله الي الخبراء)'}]}});
 assert.deepEqual(await ids(),[expertCase.id,later.id].sort(),'Joined when sent to the experts');
 // Its history is what says it was with the experts («ever»); an expert entry removed as a mistake takes it out again.
 await local(admin.token,'save_case',{case:{...later,procedures:[]}});
 assert.deepEqual(await ids(),[expertCase.id],'A mistaken expert entry removed: it leaves');
}
await db.close();
console.log('Passed permissions: client accounts (own client files only, kept in step, read only, hidden fields never sent, no documents/chat/mail/departments), hidden and read-only fields kept on save, light case lists (older sessions on demand, light copies never saved), refreshes send only changed cases with a fingerprint of everything visible, several jobs per employee (ordered, audited, granting nothing), delegated admin powers (grant only held powers, no self/owner/stronger targets, area limits, switched sessions powerless, audited), job roles incl. counsel/call centre/courier/sessions/office/execution/archive (label only, audited), lawyer-name scope (future and reassigned cases, spelling variants, no takeover), admin-only account management, atomic deny-default creation, selected/future cases, hidden sections, read-only writes, client/contact redaction, evidence/history/work isolation, direct API/storage bypass denial, audited revisioned grants and session/password revocation, owner-only account renames, direct passwords, display names and audited switching to staff accounts.');
