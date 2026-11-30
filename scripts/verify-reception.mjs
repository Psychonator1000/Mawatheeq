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
const desk=(token,action,data={})=>rpc('mawatheeq_reception_request',[token,action,JSON.stringify(data)]);
const login=(username,password='Fixture-password-123')=>rpc('mawatheeq_local_login',[username,password]);
const admin=await login('admin');
const base={caseScope:'selected',caseIds:[],canEdit:true,canExport:true};
const create=async(username,permissions)=>{await office(admin.token,'create_member',{username,password:'Temporary-password-123',permissions});
 const t=await login(username,'Temporary-password-123');await local(t.token,'password',{currentPassword:'Temporary-password-123',newPassword:'Fixture-password-456'});return login(username,'Fixture-password-456')};

// «الاستقبال» (owner, 30 November 2026): the section given like any other, the day's movements and the bookings with the
// advisors and lawyers, one at a time each.
const reception=await create('front_desk',{...base,sections:['reception'],jobRoles:['receptionist'],jobRole:'receptionist'});
assert.ok((await local(reception.token,'access')).sections.includes('reception'),'The section is kept when saved');
const advisor=await create('advisor_one',{...base,sections:['cases'],jobRoles:['counsel'],jobRole:'counsel'});
const other=await create('clerk_one',{...base,sections:['cases'],jobRoles:['secretary'],jobRole:'secretary'});
await assert.rejects(()=>desk(other.token,'day'),e=>e.code==='42501','Without the section, no desk');
let day=await desk(reception.token,'day',{date:'2026-12-01'});
assert.deepEqual(day.visits,[]);assert.equal(day.canEdit,true);
assert.deepEqual(day.advisors.map(a=>a.name),['advisor_one'],'Advisors and lawyers only');
// A visitor in and out.
const v=await desk(reception.token,'save_visit',{visit:{day:'2026-12-01',name:'زائر تجريبي',phone:'50000000',host_id:day.people.find(p=>p.name==='advisor_one').id,purpose:'استفسار',time_in:'09:15'}});
assert.equal(v.name,'زائر تجريبي');assert.equal(v.time_out,'');
const out=await desk(reception.token,'save_visit',{visit:{...v,time_out:'09:40'}});assert.equal(out.time_out,'09:40');assert.equal(out.revision,2);
await assert.rejects(()=>desk(reception.token,'save_visit',{visit:{...v,time_out:'10:00'}}),e=>e.code==='PT409','A stale copy is refused');
await assert.rejects(()=>desk(reception.token,'save_visit',{visit:{day:'2026-12-01',name:'',time_in:'09:00'}}),'A name is needed');
// Bookings: no two for the same person at once.
const adv=day.advisors[0].id;
const b1=await desk(reception.token,'save_booking',{booking:{advisor_id:adv,day:'2026-12-01',start_time:'10:00',minutes:30,client_name:'عميل أول',phone:'',purpose:'استشارة'}});
await assert.rejects(()=>desk(reception.token,'save_booking',{booking:{advisor_id:adv,day:'2026-12-01',start_time:'10:15',minutes:30,client_name:'عميل ثان'}}),/يتعارض/,'Overlapping bookings are refused');
const b2=await desk(reception.token,'save_booking',{booking:{advisor_id:adv,day:'2026-12-01',start_time:'10:30',minutes:30,client_name:'عميل ثان'}});
assert.equal(b2.status,'booked','Back to back is fine');
await assert.rejects(()=>desk(reception.token,'save_booking',{booking:{advisor_id:day.people.find(p=>p.name==='clerk_one').id,day:'2026-12-01',start_time:'12:00',client_name:'x'}}),/اختر المستشار/,'Only advisors and lawyers');
// Arrival writes the visit; the end writes its time out; a cancelled slot is free again.
await desk(reception.token,'booking_status',{id:b1.id,status:'arrived'});
day=await desk(reception.token,'day',{date:'2026-12-01'});
const arrived=day.visits.find(x=>x.booking_id===b1.id);assert.ok(arrived&&arrived.name==='عميل أول'&&arrived.time_in,'The arrival is in the day\'s movements');
await desk(reception.token,'booking_status',{id:b1.id,status:'done'});
day=await desk(reception.token,'day',{date:'2026-12-01'});assert.ok(day.visits.find(x=>x.booking_id===b1.id).time_out,'The end writes the time out');
await desk(reception.token,'booking_status',{id:b2.id,status:'cancelled'});
await desk(reception.token,'save_booking',{booking:{advisor_id:adv,day:'2026-12-01',start_time:'10:40',minutes:20,client_name:'عميل ثالث'}});
// The advisor sees their own bookings, without the desk.
const mine=await desk(advisor.token,'mine',{from:'2026-12-01',to:'2026-12-02'});
assert.deepEqual(mine.map(x=>x.client_name),['عميل أول','عميل ثالث'],'Their own, cancelled ones left out');
assert.deepEqual(await desk(other.token,'mine',{from:'2026-12-01',to:'2026-12-02'}),[],'Nobody else\'s');
// Read only: sees the desk, changes nothing.
const viewer=await create('front_view',{...base,canEdit:false,sections:['reception']});
assert.equal((await desk(viewer.token,'day',{date:'2026-12-01'})).canEdit,false);
await assert.rejects(()=>desk(viewer.token,'save_visit',{visit:{name:'x'}}),e=>e.code==='42501');
await desk(reception.token,'delete_visit',{id:v.id});
assert.ok(!(await desk(reception.token,'day',{date:'2026-12-01'})).visits.some(x=>x.id===v.id),'Deleted');
await db.close();
console.log('Passed «الاستقبال»: the section kept, the desk only for it, visits in and out with stale copies refused, bookings one at a time per advisor (back to back allowed, cancelled slots free), arrivals and ends written in the movements, advisors seeing their own, read-only accounts, deletion.');
