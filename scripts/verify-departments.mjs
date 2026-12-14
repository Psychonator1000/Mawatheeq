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
await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values('owner',extensions.crypt($1,extensions.gen_salt('bf',4)),false)",['Synthetic-password-123']);
await db.exec("insert into public.mawatheeq_members(user_id,role) select id,'owner' from mawatheeq_private.accounts;set role anon");
const rpc=async(name,args)=>(await db.query(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) result`,args)).rows[0].result;
const local=(token,action,data={})=>rpc('mawatheeq_local_request',[token,action,JSON.stringify(data)]);
const office=(token,action,data={})=>rpc('mawatheeq_office_request',[token,action,JSON.stringify(data)]);
const dept=(token,workspace,action,data={})=>rpc('mawatheeq_department_request',[token,action,JSON.stringify({...data,workspace})]);
const login=(username,password='Synthetic-password-123')=>rpc('mawatheeq_local_login',[username,password]);
const denied=fn=>assert.rejects(fn,e=>e.code==='42501');
const owner=await login('owner');
let visible=await local(owner.token,'save_case',{case:{id:'workspace-visible',code:'WS-1',code2:'658',code2Letter:'و',autoNumber:'1001',client:'Synthetic Client',clientGroup:'Synthetic Client',opponent:'Synthetic Opponent',date:'2026-10-01',procedures:[],revision:0}});
const hidden=await local(owner.token,'save_case',{case:{...visible,id:'workspace-hidden',code:'WS-2',opponent:'Hidden Opponent',revision:0}});
const grants=sections=>({sections,caseScope:'selected',caseIds:[visible.id],canEdit:true,canExport:true});
// Synthetic account provisioning avoids repeatedly benchmarking bcrypt in WASM.
// Production account creation/defaults/rotation are covered by test:permissions/local-auth.
async function member(username,permissions){
 await db.exec('reset role');
 const m=(await db.query("insert into mawatheeq_private.accounts(username,password_hash,must_change_password) values($1,extensions.crypt('Synthetic-password-123',extensions.gen_salt('bf',4)),false) returning id",[username])).rows[0];
 await db.query("insert into public.mawatheeq_members(user_id,role) values($1,'editor')",[m.id]);await db.exec('set role anon');
 await office(owner.token,'set_member_access',{id:m.id,revision:0,permissions});return {...await login(username),member:m};
}
const secretary=await member('secretary',grants(['secretary']));
const collector=await member('collector',grants(['collections']));
const accountant=await member('accountant',grants(['accounting']));
const hr=await member('hr_staff',grants(['hr']));
const legal=await member('legal_staff',grants(['cases','work']));
const reader=await member('dept_reader',{...grants(['collections','accounting','hr','secretary']),canEdit:false,canExport:false});
for(const [user,workspace] of [[secretary,'secretary'],[collector,'collections'],[accountant,'accounting']]){
 const cases=await dept(user.token,workspace,'cases_page');assert.equal(cases.length,1);assert.equal(cases[0].id,visible.id);assert.equal('ruling' in cases[0],false);assert.equal('notes' in cases[0],false);
 assert.deepEqual([cases[0].code2,cases[0].code2Letter],['658','و'],'The Wafi number, for filing scans by it');
 await denied(()=>local(user.token,'cases_page'));await denied(()=>local(user.token,'documents_page'));
}
await denied(()=>dept(hr.token,'hr','cases_page'));
await denied(()=>dept(legal.token,'accounting','cases_page'));
await denied(()=>dept(secretary.token,'collections','cases_page'));
await denied(()=>dept(reader.token,'accounting','check_export'));
let work=await office(secretary.token,'save_work',{item:{id:'51000000-0000-4000-8000-000000000001',caseId:visible.id,title:'Shared secretary hearing',kind:'hearing',dueDate:'2026-10-20',dueTime:'10:30',assigneeId:secretary.user.id,priority:'normal',status:'open',notes:'',location:'Synthetic court',completionNote:'',revision:0}});
assert.equal((await office(legal.token,'work_page')).some(w=>w.id===work.id),true);
await denied(()=>office(secretary.token,'save_work',{item:{...work,caseId:hidden.id}}));
await denied(()=>office(reader.token,'save_work',{item:{...work,title:'Denied edit'}}));
const uuid=n=>'52000000-0000-4000-8000-'+String(n).padStart(12,'0');
const record=(workspace,kind,payload,caseId='',subjectId='')=>({id:uuid(++counter),workspace,kind,payload,caseId,subjectId,revision:0});
let counter=0;
const save=(user,workspace,r)=>dept(user.token,workspace,'save_record',{record:r});
const action=(user,workspace,op,r,data={})=>dept(user.token,workspace,op,{id:r.id,revision:r.revision,...data});
const collectionData={company:'Synthetic Co',defendant:'Synthetic Defendant',civilId:'200000000001',nationality:'Synthetic nationality',address:'Synthetic address',amount:'125.125',amountWords:'مبلغ تجريبي',account:'SYN-ACCOUNT',phone:'50000000',orderNumber:'1/2026',court:'Synthetic Court',rejectedDate:'2026-10-01',demandDate:'2026-09-01',statementDate:'2026-08-01',companyCivil:'SYN-CIVIL',companyRegister:'SYN-REGISTER',hearingCourt:'Synthetic Court',hearingDate:'2026-11-01',hearingDay:'الأحد',hearingCircuit:'1',lawsuitNumber:'1',lawsuitYear:'2026',sourceReference:'Synthetic original contract 1',notes:'Sensitive collection note',evidence:[{id:'e1',included:true,date:'2026-09-01',description:'Synthetic contract',pages:2}]};
let file=await save(collector,'collections',record('collections','file',collectionData,visible.id));
const hiddenFile=await save(owner,'collections',record('collections','file',{...collectionData,defendant:'Hidden collection'},hidden.id));
assert.equal((await dept(collector.token,'collections','records_page')).length,1);
assert.equal((await dept(collector.token,'collections','records_page',{offset:1})).length,0);
// Several collection files may lead to one case (13 October 2026); see the linking checks below.
await denied(()=>action(collector,'collections','history',hiddenFile));
await denied(()=>save(reader,'collections',{...file,payload:{...file.payload,notes:'Denied'}}));
await denied(()=>action(hr,'collections','history',file));
await denied(()=>action(collector,'accounting','history',file));
// Papers no longer wait for a source review (owner, 11 November 2026); only a stale copy of the file is refused.
await assert.rejects(()=>action(collector,'collections','generate',{...file,revision:file.revision+1},{kind:'claim',outputId:uuid(100)}),e=>e.code==='PT409');
await assert.rejects(()=>action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:false}));
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
assert.equal(file.review.reviewer,'collector');assert.equal(file.review.recordRevision,file.revision);
const output=await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(100)});
assert.equal(output.data.civilId,collectionData.civilId);
assert.deepEqual(await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(100)}),output,'Idempotent output retry');
await denied(()=>action(reader,'collections','generate',file,{kind:'bundle',outputId:uuid(101)}));
let staleFile=file;file=await save(collector,'collections',{...file,payload:{...file.payload,address:'Reviewed correction'}});
assert.equal(file.review,null);
await assert.rejects(()=>save(collector,'collections',staleFile),e=>e.code==='PT409');
assert.equal((await action(collector,'collections','outputs',file)).length,1);
await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(110)});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
visible=await local(owner.token,'save_case',{case:{...visible,notes:'Changed main case'}});
await action(collector,'collections','generate',file,{kind:'bundle',outputId:uuid(102)});
await assert.rejects(()=>action(collector,'collections','review_file',file,{caseRevision:visible.revision-1,attested:true}),e=>e.code==='PT409');
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
// Papers are prepared before the lawsuit is filed («تحت الرفع»): no lawsuit number, court, circuit or hearing date yet.
file=await save(collector,'collections',{...file,payload:{...file.payload,lawsuitNumber:'',lawsuitYear:'',hearingCourt:'',hearingCircuit:'',hearingDate:'',hearingDay:''}});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(106)});
await action(collector,'collections','generate',file,{kind:'bundle',outputId:uuid(107)});
// The claim no longer carries the subscription line (owner, 17 November 2026): a file without the number still gets its claim.
file=await save(collector,'collections',{...file,payload:{...file.payload,phone:''}});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(195)});
file=await save(collector,'collections',{...file,payload:{...file.payload,phone:'50000000، 50000001'}});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
// Not in the office's own claims, so not required (owner, 11 November 2026): the identity numbers are left as a dotted
// blank; the parties, address, amounts, contract, payment order and demand date still are.
await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(105)});
file=await save(collector,'collections',{...file,payload:{...file.payload,civilId:'',companyCivil:'',companyRegister:'',court:'',rejectedDate:'',statementDate:''}});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
await action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(103)});
file=await save(collector,'collections',{...file,payload:{...file.payload,address:''}});
file=await action(collector,'collections','review_file',file,{caseRevision:visible.revision,attested:true});
await assert.rejects(()=>action(collector,'collections','generate',file,{kind:'claim',outputId:uuid(108)}),/address/);
file=await action(collector,'collections','archive_record',file,{archived:true});
await denied(()=>action(collector,'collections','generate',file,{kind:'bundle',outputId:uuid(104)}));
file=await action(collector,'collections','archive_record',file,{archived:false});
assert.equal(file.archived,false);assert.equal(file.review,null);
assert.ok((await action(collector,'collections','history',file)).some(h=>h.before?.review));
// Exact money, immutable originals, retry protection and case scope.
const entry={type:'fee',date:'2026-10-09',currency:'KWD',amount:'0.125',reference:'SYN-FEE-1',party:'Synthetic payer',notes:''};
let fee=await save(accountant,'accounting',record('accounting','entry',entry,visible.id));
assert.equal(fee.payload.amountMinor,'125');
await assert.rejects(()=>save(accountant,'accounting',{...fee,revision:0}),e=>e.code==='PT409');
await assert.rejects(()=>save(accountant,'accounting',{...fee,payload:{...fee.payload,amount:'99'}}),/ثابت/);
await denied(()=>save(accountant,'accounting',record('accounting','entry',entry)));
await denied(()=>save(accountant,'accounting',record('accounting','entry',entry,hidden.id)));
const hiddenFee=await save(owner,'accounting',record('accounting','entry',entry,hidden.id));
await denied(()=>action(accountant,'accounting','history',hiddenFee));
await denied(()=>action(collector,'accounting','history',fee));
await denied(()=>action(reader,'accounting','void_record',fee,{reason:'Denied'}));
await assert.rejects(()=>save(accountant,'accounting',record('accounting','entry',{...entry,currency:'USD',amount:'1.001'},visible.id)));
await assert.rejects(()=>save(accountant,'accounting',record('accounting','entry',{...entry,date:'2026-02-30'},visible.id)));
await assert.rejects(()=>save(accountant,'accounting',record('accounting','entry',{...entry,amount:'-1'},visible.id)));
await assert.rejects(()=>action(accountant,'accounting','void_record',fee,{reason:''}));
fee=await action(accountant,'accounting','void_record',fee,{reason:'Synthetic correction'});
assert.equal(fee.payload.amountMinor,'125');assert.equal(fee.payload.status,'void');assert.equal(fee.payload.voidReason,'Synthetic correction');
assert.equal((await action(accountant,'accounting','history',fee)).length,2);
assert.equal((await dept(accountant.token,'accounting','records_page')).length,1);
// HR authority is independent of cases and never grants login administration.
let employee=await save(hr,'hr',record('hr','employee',{employeeNumber:'SYN-1',name:'Synthetic Employee',title:'Assistant',department:'Office',phone:'',startDate:'2026-01-01',status:'active',notes:'Sensitive employee note'}));
await assert.rejects(()=>save(hr,'hr',record('hr','employee',employee.payload)),e=>e.code==='23505');
// Every account can have one linked HR file; HR sees active accounts (names only), other departments do not.
const staffList=await dept(hr.token,'hr','staff_accounts');assert.ok(staffList.some(a=>a.username==='hr_staff'));assert.equal(Object.keys(staffList[0]).sort().join(),'displayName,id,role,username');
await denied(()=>dept(accountant.token,'accounting','staff_accounts'));await denied(()=>dept(accountant.token,'hr','staff_accounts'));
const accountantId=staffList.find(a=>a.username==='accountant').id;
const linked=await save(hr,'hr',record('hr','employee',{employeeNumber:'SYN-ACC',name:'accountant',title:'',department:'',phone:'',startDate:'',status:'active',notes:'',accountId:accountantId}));
assert.equal(linked.payload.accountId,accountantId);
await assert.rejects(()=>save(hr,'hr',record('hr','employee',{employeeNumber:'SYN-ACC2',name:'Duplicate',status:'active',accountId:accountantId})),e=>e.code==='23505','one HR file per account');
await assert.rejects(()=>save(hr,'hr',record('hr','employee',{employeeNumber:'SYN-ACC3',name:'Ghost',status:'active',accountId:'00000000-0000-4000-8000-000000000000'})),/غير موجود/);
assert.equal((await save(hr,'hr',record('hr','employee',{employeeNumber:'SYN-NOACC',name:'Unlinked',status:'active'}))).payload.accountId,'','the account link stays optional');
await denied(()=>dept(legal.token,'hr','records_page'));
await denied(()=>action(accountant,'hr','history',employee));
await denied(()=>office(hr.token,'create_member',{username:'forbidden',password:'Synthetic-password-123'}));
let leave=await save(hr,'hr',record('hr','leave',{type:'سنوية',fromDate:'2026-11-01',toDate:'2026-11-03',status:'pending',notes:'',decisionNote:''},'',employee.id));
leave=await save(hr,'hr',{...leave,payload:{...leave.payload,status:'approved',decisionNote:'Synthetic approval'}});
await assert.rejects(()=>save(hr,'hr',record('hr','leave',{...leave.payload,fromDate:'2026-11-03',toDate:'2026-11-05'},'',employee.id)),/تتداخل/);
await assert.rejects(()=>save(hr,'hr',{...leave,payload:{...leave.payload,toDate:'2026-10-01'}}));
await assert.rejects(()=>save(hr,'hr',{...leave,payload:{...leave.payload,status:'rejected',decisionNote:''}}));
await denied(()=>save(reader,'hr',{...employee,payload:{...employee.payload,name:'Denied'}}));
employee=await action(hr,'hr','archive_record',employee,{archived:true});assert.equal(employee.archived,true);
await assert.rejects(()=>save(hr,'hr',record('hr','leave',{...leave.payload,fromDate:'2026-12-01',toDate:'2026-12-03'},'',employee.id)));
assert.equal((await action(hr,'hr','history',leave)).length,2);
// Direct data/helper access stays closed; opaque API is the sole entry point.
for(const table of ['department_records','department_changes','department_outputs'])await denied(()=>db.query('select * from mawatheeq_private.'+table));
await denied(()=>db.query("select mawatheeq_private.department_visible($1,'hr',null)",[hr.user.id]));
await denied(()=>dept(hr.token,'hr','backup_page',{kind:'records'}));
// Collections follow-up: file status fields, statements and payments linked to the file.
{let f=(await dept(collector.token,'collections','records_page')).find(r=>r.kind==='file');
 await assert.rejects(()=>save(collector,'collections',{...f,payload:{...f.payload,fileStatus:'حالة مكتوبة يدوياً'}}),/حالة الملف/);
 await assert.rejects(()=>save(collector,'collections',{...f,payload:{...f.payload,orderFee:'abc'}}),/راجع المبلغ/);
 f=await save(collector,'collections',{...f,payload:{...f.payload,fileStatus:'تحصيل ودي',executionStatus:'لم يُفتح',orderFee:'3.750',delayDays:'12',batchNumber:'B-7',tag1:'نادر',arrivalDate:'2026-02-16'}});
 assert.equal(f.payload.fileStatus,'تحصيل ودي');assert.equal(f.payload.batchNumber,'B-7');
 // Follow-up fields keep a valid source review; source data changes clear it.
 f=await action(collector,'collections','review_file',f,{caseRevision:(await local(owner.token,'cases_page')).find(c=>c.id===visible.id).revision,attested:true});
 f=await save(collector,'collections',{...f,payload:{...f.payload,fileStatus:'تقسيط',assignedTo:'collector',tag2:'متابعة'}});
 assert.ok(f.review&&f.review.recordRevision===f.revision,'Changing status or assignee keeps the review');
 f=await save(collector,'collections',{...f,payload:{...f.payload,address:'Changed source address'}});assert.equal(f.review,null,'Source data changes clear the review');
 const reviewedBefore=f.revision;
 const st=(n,extra)=>({...record('collections','statement',{category:'calls',action:'اتصال بالخصم',reviewDate:'2026-10-13',status:'notDone',text:'لم يرد',phone:'66838048',contactParty:'defendant',method:'phone',...extra},visible.id,f.id)});
 const s1=await save(collector,'collections',st(1));assert.equal(s1.createdBy,'collector','The statement records who wrote it');
 await assert.rejects(()=>save(collector,'collections',st(2,{status:'maybe'})),/اختر نوع الإفادة/);
 await assert.rejects(()=>save(collector,'collections',st(3,{phone:'call me'})),/أرقام فقط/);
 await assert.rejects(()=>save(collector,'collections',{...st(4),subjectId:hiddenFile.id,caseId:hidden.id}),e=>e.code==='42501'||/ملف تحصيل/.test(e.message),'No statement on a file outside the case scope');
 await assert.rejects(()=>save(collector,'collections',{...st(5),caseId:hidden.id}),/ملف تحصيل|42501/,'Statement case must be the file case');
 const s2=await save(collector,'collections',{...s1,payload:{...s1.payload,status:'done'}});assert.equal(s2.payload.status,'done','Statements can be corrected');
 await action(collector,'collections','archive_record',s2,{archived:true});
 await denied(()=>save(reader,'collections',st(6)));
 const pay=(n,extra)=>record('collections','payment',{type:'payment',date:'2026-10-13',amount:'50.500',method:'نقداً',reference:'R-'+n,notes:'',...extra},visible.id,f.id);
 const p1=await save(collector,'collections',pay(1));assert.equal(p1.payload.amountMinor,'50500');assert.equal(p1.payload.status,'posted');
 await assert.rejects(()=>save(collector,'collections',{...p1,payload:{...p1.payload,amount:'1'}}),/ثابتة/,'Posted payments are never edited');
 await assert.rejects(()=>action(collector,'collections','archive_record',p1,{archived:true}),/ألغِ/,'Payments are cancelled, not deleted');
 await assert.rejects(()=>save(collector,'collections',pay(2,{amount:'0'})),/موجباً/);
 await assert.rejects(()=>action(collector,'collections','void_record',p1,{reason:''}),/سبب/);
 await denied(()=>action(reader,'collections','void_record',p1,{reason:'x'}));
 const v=await action(collector,'collections','void_record',p1,{reason:'قيد مكرر'});assert.equal(v.payload.status,'void');assert.equal(v.payload.voidReason,'قيد مكرر');
 await assert.rejects(()=>action(collector,'collections','void_record',v,{reason:'again'}),/ملغاة/);
 await assert.rejects(()=>action(collector,'collections','generate',s1,{kind:'claim',outputId:uuid(200)}),/لملف التحصيل/);
 const after=(await dept(collector.token,'collections','records_page')).find(r=>r.id===f.id);assert.equal(after.revision,reviewedBefore,'Statements and payments do not change or unreview the file');
 assert.ok((await action(collector,'collections','history',v)).length>=2,'Payment history keeps the cancellation');}
// Collection files before a case exists, imported statuses, many files per case, and linking from either side.
{const office=await member('collect_office',{...grants(['collections']),caseScope:'all'});
 const file=(n,extra={})=>record('collections','file',{...collectionData,code:'COL-'+n,evidence:[],sourceReference:'',notes:'',fileStatus:'سوفت',customerId:'5109347'+n,fileAutoNumber:'هولد',defendantJob:'خارج البلاد',...extra});
 await denied(()=>save(collector,'collections',file(1)),'A file without a case needs all-case scope');
 let f1=await save(office,'collections',file(1));assert.equal(f1.caseId,'');assert.equal(f1.payload.fileStatus,'تحصيل ودي','سوفت is saved as تحصيل ودي');assert.equal(f1.payload.customerId,'51093471');assert.equal(f1.payload.fileAutoNumber,'هولد');
 await assert.rejects(()=>save(office,'collections',file(1)),/duplicate|unique|department_collection_code/,'File numbers are unique');
 await assert.rejects(()=>save(office,'collections',file(9,{fileStatus:'حالة مخترعة'})),/حالة الملف/);
 const st=await save(office,'collections',record('collections','statement',{category:'calls',action:'اتصال',reviewDate:'2026-10-20',status:'notDone',text:'لم يرد',phone:'',contactParty:'',method:''},'',f1.id));
 const pay=await save(office,'collections',record('collections','payment',{type:'payment',date:'2026-10-10',amount:'10.500',method:'نقدي',reference:'',notes:'رصيد منقول'},'',f1.id));
 await assert.rejects(()=>save(office,'collections',{...pay,payload:{...pay.payload,amount:'1'}}),/ثابتة/,'Payments stay immutable on files without a case');
 await assert.rejects(()=>save(office,'collections',record('collections','statement',st.payload,visible.id,f1.id)),/فعالاً/,'A statement carries its file\'s case');
 // Link to a case: the file, its statement and payment move under that case's scope.
 await denied(()=>dept(collector.token,'collections','link_case',{id:f1.id,revision:f1.revision,caseId:visible.id}),'Selected-scope staff cannot see the unlinked file');
 f1=await dept(office.token,'collections','link_case',{id:f1.id,revision:f1.revision,caseId:visible.id});assert.equal(f1.caseId,visible.id);
 const seen=await dept(collector.token,'collections','records_page');assert.ok(seen.some(r=>r.id===f1.id)&&seen.some(r=>r.id===st.id)&&seen.some(r=>r.id===pay.id),'Linked records follow the case scope');
 assert.ok((await dept(office.token,'collections','history',{id:f1.id})).length>=2,'The link is in the file history');
 const f2=await save(office,'collections',file(2));
 assert.deepEqual((await dept(collector.token,'collections','find_files',{q:'COL-'})).map(r=>r.id),[f1.id],'Search stays within case scope');
 assert.equal((await dept(office.token,'collections','find_files',{q:'51093472'}))[0].id,f2.id,'Search by the customer number');
 // A file is also found by its payment order's automatic number and by an extra defendant.
 {const fresh=file(7),numbered=await save(office,'collections',{...fresh,payload:{...fresh.payload,fileAutoNumber:'244935050',defendants:[{id:'x1',name:'Extra Debtor Name'}]}});
  assert.equal((await dept(office.token,'collections','find_files',{q:'244935050'}))[0].id,numbered.id,'Search by the order automatic number');
  assert.equal((await dept(office.token,'collections','find_files',{q:'Extra Debtor'}))[0].id,numbered.id,'Search by an extra defendant');}
 await dept(office.token,'collections','link_case',{id:f2.id,revision:f2.revision,caseId:visible.id});
 assert.equal((await dept(collector.token,'collections','case_files',{caseId:visible.id})).filter(r=>r.payload.code?.startsWith('COL-')).length,2,'One case can come from several files');
 await denied(()=>dept(collector.token,'collections','case_files',{caseId:hidden.id}));
 await denied(()=>dept(collector.token,'collections','link_case',{id:f1.id,revision:f1.revision,caseId:''}),'Detaching needs all-case scope');
 await assert.rejects(()=>dept(office.token,'collections','link_case',{id:f1.id,revision:f1.revision-1,caseId:''}),e=>e.code==='PT409');
 const back=await dept(office.token,'collections','link_case',{id:f1.id,revision:f1.revision,caseId:''});assert.equal(back.caseId,'');
 await denied(()=>dept(legal.token,'collections','case_files',{caseId:visible.id}),'The legal section alone does not open collection files');}
// Collection files linked to client profiles: picker for all-case staff, entity files within scope, review kept.
{const office=await member('collect_clients',{...grants(['collections']),caseScope:'all'});
 await db.exec('reset role');
 const ent=(await db.query("insert into mawatheeq_private.client_entities(payload) values('{\"name\":\"Synthetic Telecom\",\"kind\":\"organization\",\"aliases\":[],\"contacts\":[]}') returning id::text")).rows[0].id;
 const gone=(await db.query("insert into mawatheeq_private.client_entities(payload,merged_into) values('{\"name\":\"Merged Telecom\"}',$1) returning id::text",[ent])).rows[0].id;
 await db.exec('set role anon');
 assert.ok((await dept(office.token,'collections','client_options')).some(e=>e.id===ent&&e.name==='Synthetic Telecom'));
 assert.ok(!(await dept(office.token,'collections','client_options')).some(e=>e.id===gone),'Merged entities are not offered');
 await denied(()=>dept(collector.token,'collections','client_options'),'The client list needs all-case scope');
 await denied(()=>dept(legal.token,'collections','client_options'),'The client list needs the collections section');
 let cf=await save(office,'collections',record('collections','file',{...collectionData,code:'CLI-1',evidence:[],sourceReference:'Synthetic order CLI-1',notes:''},visible.id));
 await assert.rejects(()=>save(office,'collections',{...cf,payload:{...cf.payload,clientEntityId:gone}}),/موكلاً محفوظاً/,'Only a current client entity can be linked');
 await assert.rejects(()=>save(office,'collections',{...cf,payload:{...cf.payload,clientEntityId:'not-an-id'}}),/موكلاً محفوظاً/);
 cf=await action(office,'collections','review_file',cf,{caseRevision:(await local(owner.token,'cases_page')).find(c=>c.id===visible.id).revision,attested:true});
 cf=await save(office,'collections',{...cf,payload:{...cf.payload,clientEntityId:ent}});
 assert.equal(cf.payload.clientEntityId,ent);assert.ok(cf.review&&cf.review.recordRevision===cf.revision,'Linking the client keeps the source review');
 // The client's own claim details («بيانات الصحيفة» on its profile) go into every claim for it, in place of the file's
 // own (owner, 11 November 2026); a file not linked to a client takes the profile with its creditor's name.
 await db.exec('reset role');
 await db.query(`update mawatheeq_private.client_entities set payload=payload||'{"claimDetails":{"companyAddress":"Synthetic HQ","email":"claims@synthetic.test","companyCivil":"1111111","companyRegister":"22222"}}' where id=$1`,[ent]);await db.exec('set role anon');
 {const out=await action(office,'collections','generate',cf,{kind:'claim',outputId:uuid(300)});
  assert.deepEqual([out.data.companyAddress,out.data.email,out.data.companyCivil,out.data.companyRegister],['Synthetic HQ','claims@synthetic.test','1111111','22222'],'The claim carries the client\'s details');
  await db.exec('reset role');
  const by=async q=>(await db.query('select mawatheeq_private.claim_details($1::jsonb) v',[JSON.stringify(q)])).rows[0].v;
  assert.equal((await by({company:' Synthetic  Telecom '})).email,'claims@synthetic.test','An unlinked file finds the client by name');
  assert.deepEqual(await by({company:'Unknown Co'}),{},'No client, no details');await db.exec('set role anon');}
 // Several parties: extra plaintiffs and defendants are kept with their details; an extra plaintiff may link to a client file.
 {const many=await save(office,'collections',{...cf,payload:{...cf.payload,plaintiffs:[{id:'p1',name:' Second plaintiff ',civilId:'280010100001',clientEntityId:ent}],defendants:[{id:'d1',name:'Second defendant',phone:'99990000',clientEntityId:ent},{id:'d2',name:'Third defendant'}]}});
  assert.deepEqual(many.payload.plaintiffs.map(x=>[x.name,x.clientEntityId]),[['Second plaintiff',ent]],'Extra plaintiffs are trimmed and keep their client link');
  assert.deepEqual(many.payload.defendants.map(x=>[x.name,x.phone,x.clientEntityId]),[['Second defendant','99990000',''],['Third defendant','','']],'Defendants never carry a client link');
  await assert.rejects(()=>save(office,'collections',{...many,payload:{...many.payload,defendants:[{id:'x',name:''}]}}),/اسم كل طرف/);
  await assert.rejects(()=>save(office,'collections',{...many,payload:{...many.payload,plaintiffs:[{id:'x',name:'A',clientEntityId:gone}]}}),/موكلاً محفوظاً/);
  await assert.rejects(()=>save(office,'collections',{...many,payload:{...many.payload,defendants:Array.from({length:21},(_,i)=>({id:'d'+i,name:'D'+i}))}}),/20 طرفاً/);
  await assert.rejects(()=>save(office,'collections',{...many,payload:{...many.payload,plaintiffs:'nope'}}),/قائمة الأطراف/);
  cf=await save(office,'collections',{...many,payload:{...many.payload,plaintiffs:[],defendants:[]}});assert.deepEqual([cf.payload.plaintiffs,cf.payload.defendants],[[],[]]);}
 const hiddenClientFile=await save(owner,'collections',record('collections','file',{...collectionData,code:'CLI-2',evidence:[],sourceReference:'',notes:'',clientEntityId:ent},hidden.id));
 assert.deepEqual((await dept(office.token,'collections','entity_files',{entityId:ent})).map(r=>r.id).sort(),[cf.id,hiddenClientFile.id].sort());
 assert.deepEqual((await dept(collector.token,'collections','entity_files',{entityId:ent})).map(r=>r.id),[cf.id],'Entity files follow case scope');
 // Merging a duplicate client file moves its collection files (main client and extra plaintiffs) and keeps their review.
 {await db.exec('reset role');
  const dup=(await db.query("insert into mawatheeq_private.client_entities(payload) values('{\"name\":\"Synthetic Telecomm\",\"kind\":\"organization\",\"sector\":\"telecom\",\"needsReview\":false,\"aliases\":[],\"contacts\":[]}') returning id::text")).rows[0].id;
  await db.query(`update mawatheeq_private.client_entities set payload=payload||jsonb_build_object('id',id::text,'sector','telecom','needsReview',false) where id in ($1,$2)`,[ent,dup]);
  await db.exec('set role anon');
  let df=await save(office,'collections',record('collections','file',{...collectionData,code:'CLI-3',evidence:[],sourceReference:'Synthetic order CLI-3',notes:'',clientEntityId:dup,plaintiffs:[{id:'p1',name:'Partner',clientEntityId:dup},{id:'p2',name:'Other',clientEntityId:''}]},visible.id));
  df=await action(office,'collections','review_file',df,{caseRevision:(await local(owner.token,'cases_page')).find(c=>c.id===visible.id).revision,attested:true});
  await db.exec('reset role');
  const rev=async id=>(await db.query('select revision from mawatheeq_private.client_entities where id=$1',[id])).rows[0].revision;
  const merged=(await db.query('select mawatheeq_private.merge_clients($1,$2,$3,$4) r',[dup,ent,await rev(dup),await rev(ent)])).rows[0].r;
  assert.equal(merged.files,1,'The merge reports the moved collection files');
  const moved=(await db.query('select payload,review,revision from mawatheeq_private.department_records where id=$1',[df.id])).rows[0];
  assert.deepEqual([moved.payload.clientEntityId,moved.payload.plaintiffs.map(x=>x.clientEntityId)],[ent,[ent,'']],'Merged files point to the client file that stays');
  assert.equal(moved.review.recordRevision,moved.revision,'Moving the link keeps the source review');
  await db.exec('set role anon');
  const after=(await dept(office.token,'collections','entity_files',{entityId:ent})).find(r=>r.id===df.id);
  assert.ok(after,'The moved file is listed under the client file that stays');
  await save(office,'collections',{...after,payload:{...after.payload,notes:'Saved after merge'}});}
 await denied(()=>dept(legal.token,'collections','entity_files',{entityId:ent}),'Entity files need the collections section');
 cf=await save(office,'collections',{...cf,payload:{...cf.payload,clientEntityId:''}});assert.equal(cf.payload.clientEntityId,'');}
// Archive: locations, files, immutable custody movements, requests; case scope, state machine and the archive section.
{const archivist=await member('archivist',{...grants(['archive']),caseScope:'all',jobRole:'archivist'});
 const scoped=await member('archive_scoped',grants(['archive']));
 const archiveReader=await member('archive_reader',{...grants(['archive']),caseScope:'all',canEdit:false});
 const stored=(await office(owner.token,'context')).members.find(m=>m.id===archivist.user.id);
 assert.deepEqual(stored.permissions.sections,['archive'],'The archive section is stored');assert.equal(stored.permissions.jobRole,'archivist');
 await denied(()=>dept(collector.token,'archive','records_page'));await denied(()=>dept(legal.token,'archive','cases_page'));
 assert.equal((await dept(archivist.token,'archive','cases_page')).length,2);
 const one=await dept(archivist.token,'archive','cases_page',{limit:1}),rest=await dept(archivist.token,'archive','cases_page',{limit:1,offset:1});
 assert.deepEqual([one.length,rest.length],[1,1],'A batch is as large as asked');assert.notEqual(one[0].id,rest[0].id,'The next batch continues after the first');assert.equal((await dept(scoped.token,'archive','cases_page')).length,1);
 assert.ok((await dept(archivist.token,'archive','people')).every(x=>!('password_hash' in x)&&!('passwordHash' in x)),'People are names only');
 const loc={code:'R1-A',name:'غرفة الأرشيف',cabinet:'1',shelf:'2',box:'',capacity:'2',notes:''};
 const l1=await save(archivist,'archive',record('archive','location',loc));
 await denied(()=>save(scoped,'archive',record('archive','location',{...loc,code:'R9'})));
 await assert.rejects(()=>save(archivist,'archive',record('archive','location',{...loc,code:'r1-a'})),/مستخدم/,'Location codes are unique');
 const l2=await save(archivist,'archive',record('archive','location',{...loc,code:'R2',name:'المخزن'}));
 const fileData={number:'ARC-00001',title:'ملف قضية تجريبية',type:'ملف قضية',volume:'1',pages:'120',locationId:l1.id,originals:'yes',confidential:'no',intakeDate:'2026-10-01',retentionUntil:'',notes:''};
 const af=await save(scoped,'archive',record('archive','file',fileData,visible.id));
 await denied(()=>save(scoped,'archive',record('archive','file',{...fileData,number:'ARC-00002'},hidden.id)));
 await denied(()=>save(scoped,'archive',record('archive','file',{...fileData,number:'ARC-00003'})));
 await assert.rejects(()=>save(archivist,'archive',record('archive','file',{...fileData,number:'arc-00001'},hidden.id)),/مستخدم/,'Archive numbers are unique');
 await assert.rejects(()=>save(archivist,'archive',record('archive','file',{...fileData,number:'ملف'},hidden.id)),/لاتينية/);
 const hf=await save(archivist,'archive',record('archive','file',{...fileData,number:'ARC-00004'},hidden.id));
 const general=await save(archivist,'archive',record('archive','file',{...fileData,number:'ARC-00005',title:'مراسلات إدارية',type:'ملف إداري'}));
 {const seen=(await dept(scoped.token,'archive','records_page')).filter(r=>r.kind==='file');assert.ok(seen.some(r=>r.id===af.id)&&seen.every(r=>r.caseId===visible.id),'Case scope hides other files');}
 assert.equal((await dept(scoped.token,'archive','records_page')).filter(r=>r.kind==='location').length,2,'Locations are shared');
 const mv=(type,extra={})=>record('archive','movement',{type,date:'2026-10-05',holder:'',holderId:'',purpose:'',dueDate:'',locationId:'',notes:'',...extra},visible.id,af.id);
 await assert.rejects(()=>save(archivist,'archive',mv('return')),/حالة الملف/,'A file in the archive cannot be returned');
 await assert.rejects(()=>save(archivist,'archive',mv('checkout')),/مستلم/,'A hand-out names its holder');
 await assert.rejects(()=>save(archivist,'archive',mv('checkout',{holder:'محامٍ',dueDate:'2026-10-01'})),/يسبق/);
 await assert.rejects(()=>save(archivist,'archive',{...mv('checkout',{holder:'محامٍ'}),caseId:hidden.id}),e=>e.code==='42501','A movement carries its file\'s case');
 await denied(()=>save(archiveReader,'archive',mv('checkout',{holder:'محامٍ'})));
 const out=await save(archivist,'archive',mv('checkout',{holder:'المحامي التجريبي',holderId:legal.user.id,purpose:'حضور جلسة',dueDate:'2026-10-07'}));
 assert.equal(out.payload.fromState,'in');assert.equal(out.payload.toState,'staff');assert.equal(out.payload.status,'posted');
 await assert.rejects(()=>save(archivist,'archive',mv('checkout',{holder:'آخر'})),/حالة الملف/,'A file cannot be handed out twice');
 await assert.rejects(()=>save(archivist,'archive',{...out,payload:{...out.payload,holder:'x'}}),/ثابتة/,'Movements are never edited');
 await assert.rejects(()=>action(archivist,'archive','archive_record',out,{archived:true}),/ألغِ/);
 await assert.rejects(()=>action(archivist,'archive','archive_record',af,{archived:true}),/أعد الملف/,'A file away from the archive cannot be closed');
 const sent=await save(archivist,'archive',mv('court',{holder:'إدارة الخبراء'}));assert.equal(sent.payload.fromState,'staff');
 await assert.rejects(()=>action(archivist,'archive','void_record',out,{reason:'خطأ'}),/آخر حركة/,'Only the latest movement can be cancelled');
 await assert.rejects(()=>action(archivist,'archive','void_record',sent,{reason:''}),/سبب/);
 const voided=await action(archivist,'archive','void_record',sent,{reason:'أُدخلت بالخطأ'});assert.equal(voided.payload.status,'void');
 const back=await save(archivist,'archive',mv('return',{locationId:l2.id}));assert.equal(back.payload.fromState,'staff');assert.equal(back.payload.holder,'');
 await assert.rejects(()=>save(archivist,'archive',mv('move',{locationId:l2.id})),/بالفعل/);
 await assert.rejects(()=>action(archivist,'archive','archive_record',l2,{archived:true}),/انقل/,'A location holding files stays open');
 const audit=await save(archivist,'archive',mv('audit',{locationId:l2.id}));assert.equal(audit.payload.toState,'in');
 await save(archivist,'archive',mv('move',{locationId:l1.id}));
 const closedLoc=await action(archivist,'archive','archive_record',l2,{archived:true});assert.equal(closedLoc.archived,true);
 await assert.rejects(()=>save(archivist,'archive',mv('move',{locationId:l2.id})),/فعالاً/,'Closed locations take no files');
 const req=await save(scoped,'archive',record('archive','request',{requester:'المحامي التجريبي',requesterId:legal.user.id,neededBy:'2026-10-09',purpose:'إعداد مذكرة',status:'pending',notes:'',decisionNote:''},visible.id,af.id));
 await assert.rejects(()=>save(scoped,'archive',{...req,payload:{...req.payload,status:'declined'}}),/سبب/);
 const ready=await save(scoped,'archive',{...req,payload:{...req.payload,status:'ready'}});assert.equal(ready.revision,2);
 await assert.rejects(()=>save(scoped,'archive',{...req,payload:{...req.payload,status:'done'}}),e=>e.code==='PT409','Stale request edits are rejected');
 await denied(()=>save(scoped,'archive',record('archive','request',{...req.payload},hidden.id,hf.id)));
 assert.ok((await action(archivist,'archive','history',voided)).length>=2,'Movement history keeps the cancellation');
 const moves=(await dept(archivist.token,'archive','records_page')).filter(r=>r.kind==='movement'&&r.subjectId===af.id);
 assert.equal(moves.length,5);assert.equal(general.caseId,'');
 await assert.rejects(()=>dept(owner.token,'archive','backup_page',{kind:'records'}),/./,'Backups use the existing department backup');
 assert.ok((await dept(owner.token,'collections','backup_page',{kind:'records'})).some(r=>r.workspace==='archive'),'Backups include archive records');}
const backup=await dept(owner.token,'collections','backup_page',{kind:'outputs'});
assert.equal(backup.length,9,'Four papers from the file (one before any review, one without the subscription number), two prepared before filing, two claims without the identity numbers (one with two lines), one claim with its client\'s details');assert.equal(backup[0].payload.address,collectionData.address,'Output snapshot survives edits');
await office(owner.token,'set_member_access',{id:collector.user.id,revision:collector.member.permissions?.revision||1,permissions:grants([])});
await assert.rejects(()=>dept(collector.token,'collections','records_page'),e=>e.code==='28000','Grant changes revoke active department sessions');
// The records list checks access with the permissions read once (department_visible_with): the same answer as the
// per-record check for every account, workspace and record, case-linked or not; «limit» returns more than 500 at once.
await db.exec('reset role');
{const diff=(await db.query(`select count(*)::int n from mawatheeq_private.accounts x cross join (select distinct workspace,case_id from mawatheeq_private.department_records union all select w,null from unnest(array['hr','secretary','collections','accounting','archive']) w union all select w,c.id from unnest(array['collections','archive','hr']) w cross join (select id from public.mawatheeq_cases limit 50) c) r
 where coalesce(mawatheeq_private.department_visible(x.id,r.workspace,r.case_id),false) is distinct from mawatheeq_private.department_visible_with(mawatheeq_private.access_for(x.id),x.id,r.workspace,r.case_id)`)).rows[0].n;
 assert.equal(diff,0,'Fast and per-record access checks agree');}
await db.exec('set role anon');
assert.equal((await dept(owner.token,'collections','records_page',{limit:2000})).length,(await dept(owner.token,'collections','records_page')).length,'A larger page holds the same records');
// No two active collection files for one payment order (owner, 14 November 2026): by its automatic number (or the older
// fileAutoNumber), whichever screen saves it; an order number may repeat between courts; the file itself is completed freely.
{const file=(payload,extra={})=>({id:crypto.randomUUID(),workspace:'collections',kind:'file',caseId:null,subjectId:'',revision:0,archived:false,payload:{code:'',company:'شركة اختبار',defendant:'مدين اختبار',amount:'100',...payload},...extra});
 const first=file({orderAuto:'987650010',orderNumber:'700001/2026'});await save(owner,'collections',first);
 await assert.rejects(save(owner,'collections',file({orderAuto:'987650010'})),/بالرقم الآلي نفسه \(987650010\)/,'Same automatic number refused');
 await assert.rejects(save(owner,'collections',file({fileAutoNumber:'987650010'})),/بالرقم الآلي نفسه/,'Same number as the older fileAutoNumber refused');
 await save(owner,'collections',file({orderAuto:'987650030',orderNumber:'700001/2026'}));// another court's order of that number
 const kept=(await dept(owner.token,'collections','records_page',{limit:2000})).find(r=>r.id===first.id);
 await save(owner,'collections',{...kept,payload:{...kept.payload,amount:'150'}});
 assert.equal((await dept(owner.token,'collections','records_page',{limit:2000})).find(r=>r.id===first.id).payload.amount,'150','The file itself is completed freely');
 await save(owner,'collections',file({orderAuto:'987650020'}));
 const other=(await dept(owner.token,'collections','records_page',{limit:2000})).filter(r=>r.payload.orderAuto==='987650020');assert.equal(other.length,1,'Another order is saved');}
await db.close();console.log('Passed departments: one active collection file per payment order (by its automatic number), collection files with several plaintiffs and defendants, collection files linked to client profiles (picker scope, merged entities refused, review kept, entity files by scope), collection files without a case (all-case scope, unique numbers, imported statuses, linking both ways with statements/payments following, search, many files per case), archive (section, scope, custody state machine, immutable movements cancelled latest first, unique numbers, locations, requests), collection statements/payments (scope, validation, immutable payments with audited cancellation, file review untouched), scoped summaries, shared secretary work, collection review/output snapshots, stale edits, exact money/void trail, HR isolation/leave overlap, account-linked HR files, private grants and session revocation.');
