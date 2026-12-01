begin;
-- The accountant's additions (owner, 1 December 2026, from the office accountant's list), all inside «المحاسبة»:
-- the year's contracts and payments (client fee contracts and the office's own obligations) with their instalments
-- marked sent, paid or postponed; staff affairs (expenses by kind, residencies and the office's papers with their
-- expiry, leave and end-of-service terms); cheque books and printed cheques with a layout per bank; the chart of
-- accounts as a five-level tree and the cost centres as a tree with their own numbering; attachments; one search over
-- everything; and the figures the office reports need from the cases. The books themselves are not changed.
-- Safe to run again.

create or replace function mawatheeq_private.fin_norm(t text) returns text language sql immutable set search_path='' as $$
 select btrim(regexp_replace(translate(lower(regexp_replace(coalesce(t,''),'[ً-ْـ]','','g')),'أإآٱىةؤئ','اااايهوي'),'\s+',' ','g')) $$;
create or replace function mawatheeq_private.fin_today() returns date language sql stable set search_path='' as $$
 select (clock_timestamp() at time zone 'Asia/Kuwait')::date $$;

create table if not exists mawatheeq_private.fin_contracts (
 id uuid primary key default gen_random_uuid(),
 side text not null default 'income' check (side in ('income','expense')),
 party_kind text not null default 'company' check (party_kind in ('company','individual')),
 party text not null check (length(btrim(party)) between 1 and 200),
 client_entity_id uuid references mawatheeq_private.client_entities(id) on delete set null,
 partner_id uuid references mawatheeq_private.acc_partners(id) on delete set null,
 phone text not null default '' check (length(phone)<=60), email text not null default '' check (length(email)<=160),
 title text not null default '' check (length(title)<=200), number text not null default '' check (length(number)<=60),
 category text not null default '' check (length(category)<=120), scope text not null default '' check (length(scope)<=2000),
 start_date date not null, end_date date, amount numeric(18,3) not null default 0 check (amount>=0),
 frequency text not null default 'annual' check (frequency in ('once','monthly','quarterly','semiannual','annual')),
 case_ids text[] not null default '{}', lawyer_id uuid references mawatheeq_private.accounts(id) on delete set null,
 department text not null default '' check (length(department)<=120),
 account_id uuid references mawatheeq_private.acc_accounts(id) on delete set null,
 cost_centre_id uuid references mawatheeq_private.acc_analytic_accounts(id) on delete set null,
 status text not null default 'active' check (status in ('active','ended','cancelled')),
 notes text not null default '' check (length(notes)<=2000),
 revision integer not null default 1,
 created_by uuid references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id), updated_at timestamptz not null default now(),
 check (end_date is null or end_date>=start_date)
);
create table if not exists mawatheeq_private.fin_instalments (
 id uuid primary key default gen_random_uuid(),
 contract_id uuid not null references mawatheeq_private.fin_contracts(id) on delete cascade,
 seq integer not null default 1,
 due_date date not null, original_due date,
 amount numeric(18,3) not null check (amount>=0),
 status text not null default 'pending' check (status in ('pending','sent','paid','postponed')),
 sent_on date, paid_on date, paid_amount numeric(18,3),
 method text not null default '' check (length(method)<=40), reference text not null default '' check (length(reference)<=120),
 note text not null default '' check (length(note)<=1000),
 revision integer not null default 1,
 updated_by uuid references mawatheeq_private.accounts(id), updated_at timestamptz not null default now()
);
create index if not exists fin_instalments_due on mawatheeq_private.fin_instalments(due_date);
create index if not exists fin_instalments_contract on mawatheeq_private.fin_instalments(contract_id,seq);

create table if not exists mawatheeq_private.fin_expenses (
 id uuid primary key default gen_random_uuid(),
 day date not null,
 category text not null check (length(btrim(category)) between 1 and 120),
 department text not null default '' check (length(department)<=120),
 employee_id uuid, employee_name text not null default '' check (length(employee_name)<=160),
 paid_to text not null default '' check (length(paid_to)<=200),
 amount numeric(18,3) not null check (amount>0),
 note text not null default '' check (length(note)<=1000),
 paper_id uuid,
 revision integer not null default 1,
 created_by uuid references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id), updated_at timestamptz not null default now()
);
create index if not exists fin_expenses_day on mawatheeq_private.fin_expenses(day);
create table if not exists mawatheeq_private.fin_papers (
 id uuid primary key default gen_random_uuid(),
 kind text not null check (length(btrim(kind)) between 1 and 120),
 holder text not null default '' check (length(holder)<=200),
 employee_id uuid,
 number text not null default '' check (length(number)<=80),
 issue_date date, expiry_date date,
 cost numeric(18,3) not null default 0 check (cost>=0),
 warn_days integer not null default 30 check (warn_days between 0 and 365),
 status text not null default 'active' check (status in ('active','cancelled')),
 notes text not null default '' check (length(notes)<=1000),
 revision integer not null default 1,
 created_by uuid references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id), updated_at timestamptz not null default now()
);
-- Each employee's leave and end-of-service terms; the employee is the HR file («department_records», kind employee).
create table if not exists mawatheeq_private.fin_staff (
 employee_id uuid primary key,
 leave_days_year numeric(6,2) not null default 30 check (leave_days_year between 0 and 120),
 opening_balance numeric(8,2) not null default 0 check (opening_balance between -400 and 2000),
 opening_date date,
 end_date date, end_reason text not null default '' check (end_reason in ('','resign','terminate')),
 revision integer not null default 1,
 updated_by uuid references mawatheeq_private.accounts(id), updated_at timestamptz not null default now()
);
create table if not exists mawatheeq_private.fin_cheque_books (
 id uuid primary key default gen_random_uuid(),
 bank text not null check (length(btrim(bank)) between 1 and 120),
 journal_id uuid references mawatheeq_private.acc_journals(id) on delete set null,
 first_no bigint not null check (first_no>=0), last_no bigint not null,
 active boolean not null default true, note text not null default '' check (length(note)<=500),
 revision integer not null default 1, created_at timestamptz not null default now(),
 check (last_no>=first_no and last_no-first_no<10000)
);
create table if not exists mawatheeq_private.fin_cheques (
 id uuid primary key default gen_random_uuid(),
 book_id uuid references mawatheeq_private.fin_cheque_books(id) on delete set null,
 bank text not null default '',
 number text not null check (length(btrim(number)) between 1 and 30),
 day date not null, payee text not null check (length(btrim(payee)) between 1 and 200),
 amount numeric(18,3) not null check (amount>0),
 memo text not null default '' check (length(memo)<=300),
 status text not null default 'issued' check (status in ('issued','void','cleared')),
 instalment_id uuid references mawatheeq_private.fin_instalments(id) on delete set null,
 created_by uuid references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
 revision integer not null default 1
);
create unique index if not exists fin_cheques_number on mawatheeq_private.fin_cheques(bank,number);
create table if not exists mawatheeq_private.fin_cheque_layouts (
 id uuid primary key default gen_random_uuid(),
 bank text not null unique check (length(btrim(bank)) between 1 and 120),
 width_mm numeric(6,1) not null default 180 check (width_mm between 60 and 300),
 height_mm numeric(6,1) not null default 85 check (height_mm between 30 and 200),
 font_pt numeric(4,1) not null default 11 check (font_pt between 6 and 20),
 fields jsonb not null default '{}',
 revision integer not null default 1
);
-- The chart of accounts as a tree: the levels above the accounts (الأصول › الأصول المتداولة › النقدية › البنوك), each
-- account placed under one of them. The books keep their accounts as they are.
create table if not exists mawatheeq_private.fin_account_groups (
 id uuid primary key default gen_random_uuid(),
 code text not null unique check (code ~ '^[0-9]{1,8}$'),
 name text not null check (length(btrim(name)) between 1 and 120),
 parent_id uuid references mawatheeq_private.fin_account_groups(id) on delete restrict,
 revision integer not null default 1
);
create table if not exists mawatheeq_private.fin_account_links (
 account_id uuid primary key references mawatheeq_private.acc_accounts(id) on delete cascade,
 group_id uuid not null references mawatheeq_private.fin_account_groups(id) on delete restrict
);
alter table mawatheeq_private.acc_analytic_accounts add column if not exists parent_id uuid references mawatheeq_private.acc_analytic_accounts(id) on delete restrict;
create table if not exists mawatheeq_private.fin_files (
 path text primary key,
 owner_kind text not null check (owner_kind in ('contract','instalment','expense','paper','cheque')),
 owner_id uuid not null,
 name text not null, size integer not null, mime text not null,
 uploader uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists fin_files_owner on mawatheeq_private.fin_files(owner_kind,owner_id);

do $$ declare t text; begin
 foreach t in array array['fin_contracts','fin_instalments','fin_expenses','fin_papers','fin_staff','fin_cheque_books','fin_cheques','fin_cheque_layouts','fin_account_groups','fin_account_links','fin_files'] loop
  execute format('alter table mawatheeq_private.%I enable row level security',t);
  execute format('revoke all on mawatheeq_private.%I from public,anon,authenticated',t);
 end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mawatheeq-finance','mawatheeq-finance',false,10485760,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel'])
on conflict(id) do nothing;

-- The two banks the accountant named, with their journals, beside the existing «البنك».
insert into mawatheeq_private.acc_accounts(code,name,type)
 select v.code,v.name,'asset_cash' from (values('101010','بنك الكويت الوطني'),('101020','بنك بوبيان')) v(code,name)
 where not exists(select 1 from mawatheeq_private.acc_accounts a where a.code=v.code);
insert into mawatheeq_private.acc_journals(code,name,type,default_account)
 select v.jcode,v.name,'bank',(select id from mawatheeq_private.acc_accounts where code=v.code)
 from (values('NBK','بنك الكويت الوطني','101010'),('BOUB','بنك بوبيان','101020')) v(jcode,name,code)
 where exists(select 1 from mawatheeq_private.acc_accounts where code=v.code) and not exists(select 1 from mawatheeq_private.acc_journals j where j.code=v.jcode);

-- The tree, as the accountant described it: 1 الأصول › 11 الأصول المتداولة › 111 النقدية › 1111 البنوك › each bank.
do $$
declare g record; begin
 if exists(select 1 from mawatheeq_private.fin_account_groups) then return; end if;
 for g in select * from (values
  ('1','الأصول',null),('2','الخصوم',null),('3','حقوق الملكية',null),('4','الإيرادات',null),('5','المصروفات',null),
  ('11','الأصول المتداولة','1'),('12','الأصول غير المتداولة','1'),
  ('111','النقدية','11'),('112','الذمم والأرصدة المدينة','11'),('121','الأصول الثابتة','12'),
  ('1111','البنوك','111'),('1112','الصناديق والعهد','111'),('1113','حسابات وسيطة','111'),
  ('1121','ذمم الموكلين','112'),('1122','أرصدة مدينة أخرى','112'),('1211','الأثاث والتجهيزات','121'),
  ('21','الخصوم المتداولة','2'),('22','الخصوم غير المتداولة','2'),
  ('211','الموردون والمستحقات','21'),('212','دفعات وأمانات الموكلين','21'),('221','المخصصات','22'),
  ('2111','ذمم ومستحقات','211'),('2121','دفعات ومبالغ الموكلين','212'),('2211','مخصصات العاملين','221'),
  ('31','رأس المال والأرباح','3'),('311','رأس المال','31'),('3111','رأس المال والأرباح','311'),
  ('41','إيرادات النشاط','4'),('42','إيرادات أخرى','4'),('411','الأتعاب','41'),('421','إيرادات متنوعة','42'),
  ('4111','أتعاب المكتب','411'),('4211','إيرادات أخرى','421'),
  ('51','المصروفات التشغيلية','5'),('52','مصروفات أخرى','5'),
  ('511','الرواتب ومصروفات العاملين','51'),('512','مصروفات المكتب','51'),('513','مصروفات القضايا','51'),('521','مصروفات متنوعة','52'),
  ('5111','الرواتب والأجور','511'),('5121','الإيجار والخدمات','512'),('5131','رسوم المحاكم','513'),('5211','إهلاك وعمولات ومصروفات أخرى','521')
 ) v(code,name,parent) loop
  insert into mawatheeq_private.fin_account_groups(code,name,parent_id) values(g.code,g.name,(select id from mawatheeq_private.fin_account_groups where code=g.parent));
 end loop;
 insert into mawatheeq_private.fin_account_links(account_id,group_id)
 select a.id,(select id from mawatheeq_private.fin_account_groups where code=case
   when a.code in ('101000','101010','101020') then '1111' when a.code in ('101100','101200','101300') then '1112' when a.code like '1019%' then '1113'
   when a.code like '121%' then '1121' when a.code like '13%' then '1122' when a.code like '15%' then '1211'
   when a.code in ('212000','212100','217000') then '2121' when a.code='214000' then '2211' when a.code like '2%' then '2111'
   when a.code like '3%' then '3111' when a.code like '409%' then '4211' when a.code like '4%' then '4111'
   when a.code='501000' then '5111' when a.code='504000' then '5131' when a.code in ('502000','503000','505000','506000','507000','510000') then '5121'
   else '5211' end)
 from mawatheeq_private.acc_accounts a on conflict do nothing;
end $$;

-- A layout for the cheques of each bank in Kuwait, to be measured once with a ruler and a test print.
insert into mawatheeq_private.fin_cheque_layouts(bank,fields)
select b,'{"date":{"x":140,"y":12,"w":34},"payee":{"x":30,"y":30,"w":120},"words":{"x":30,"y":40,"w":140},"figures":{"x":140,"y":50,"w":34},"memo":{"x":20,"y":62,"w":80}}'::jsonb
from unnest(array['بنك الكويت الوطني','بنك بوبيان','بيت التمويل الكويتي','بنك الخليج','بنك برقان','البنك التجاري الكويتي','البنك الأهلي الكويتي','بنك وربة','بنك الكويت الدولي']) b
on conflict(bank) do nothing;

create or replace function mawatheeq_private.fin_person(p uuid) returns text language sql stable set search_path='' as $$
 select coalesce(nullif(a.display_name,''),a.username) from mawatheeq_private.accounts a where a.id=p $$;
create or replace function mawatheeq_private.fin_files_of(k text,o uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('path',f.path,'name',f.name,'size',f.size,'mime',f.mime) order by f.created_at),'[]')
 from mawatheeq_private.fin_files f where f.owner_kind=k and f.owner_id=o $$;
create or replace function mawatheeq_private.fin_contract_json(c mawatheeq_private.fin_contracts) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'side',c.side,'partyKind',c.party_kind,'party',c.party,'clientEntityId',coalesce(c.client_entity_id::text,''),'partnerId',coalesce(c.partner_id::text,''),
  'phone',c.phone,'email',c.email,'title',c.title,'number',c.number,'category',c.category,'scope',c.scope,'startDate',c.start_date,'endDate',c.end_date,'amount',c.amount::text,
  'frequency',c.frequency,'caseIds',to_jsonb(c.case_ids),'lawyerId',coalesce(c.lawyer_id::text,''),'lawyer',coalesce(mawatheeq_private.fin_person(c.lawyer_id),''),'department',c.department,
  'accountId',coalesce(c.account_id::text,''),'costCentreId',coalesce(c.cost_centre_id::text,''),'status',c.status,'notes',c.notes,'revision',c.revision,
  'createdAt',c.created_at,'createdBy',coalesce(mawatheeq_private.fin_person(c.created_by),''),'updatedAt',c.updated_at,'updatedBy',coalesce(mawatheeq_private.fin_person(c.updated_by),''),
  'files',mawatheeq_private.fin_files_of('contract',c.id)) $$;
create or replace function mawatheeq_private.fin_instalment_json(i mawatheeq_private.fin_instalments) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',i.id,'contractId',i.contract_id,'seq',i.seq,'dueDate',i.due_date,'originalDue',i.original_due,'amount',i.amount::text,'status',i.status,
  'sentOn',i.sent_on,'paidOn',i.paid_on,'paidAmount',coalesce(i.paid_amount::text,''),'method',i.method,'reference',i.reference,'note',i.note,'revision',i.revision,
  'updatedAt',i.updated_at,'updatedBy',coalesce(mawatheeq_private.fin_person(i.updated_by),''),'files',mawatheeq_private.fin_files_of('instalment',i.id)) $$;
create or replace function mawatheeq_private.fin_expense_json(e mawatheeq_private.fin_expenses) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',e.id,'day',e.day,'category',e.category,'department',e.department,'employeeId',coalesce(e.employee_id::text,''),'employeeName',e.employee_name,
  'paidTo',e.paid_to,'amount',e.amount::text,'note',e.note,'paperId',coalesce(e.paper_id::text,''),'revision',e.revision,'createdBy',coalesce(mawatheeq_private.fin_person(e.created_by),''),
  'files',mawatheeq_private.fin_files_of('expense',e.id)) $$;
create or replace function mawatheeq_private.fin_paper_json(p mawatheeq_private.fin_papers) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'kind',p.kind,'holder',p.holder,'employeeId',coalesce(p.employee_id::text,''),'number',p.number,'issueDate',p.issue_date,'expiryDate',p.expiry_date,
  'cost',p.cost::text,'warnDays',p.warn_days,'status',p.status,'notes',p.notes,'revision',p.revision,'files',mawatheeq_private.fin_files_of('paper',p.id)) $$;
create or replace function mawatheeq_private.fin_cheque_json(c mawatheeq_private.fin_cheques) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'bookId',coalesce(c.book_id::text,''),'bank',c.bank,'number',c.number,'day',c.day,'payee',c.payee,'amount',c.amount::text,'memo',c.memo,
  'status',c.status,'instalmentId',coalesce(c.instalment_id::text,''),'revision',c.revision,'createdBy',coalesce(mawatheeq_private.fin_person(c.created_by),''),'createdAt',c.created_at) $$;
revoke all on function mawatheeq_private.fin_norm(text),mawatheeq_private.fin_today(),mawatheeq_private.fin_person(uuid),mawatheeq_private.fin_files_of(text,uuid),
 mawatheeq_private.fin_contract_json(mawatheeq_private.fin_contracts),mawatheeq_private.fin_instalment_json(mawatheeq_private.fin_instalments),
 mawatheeq_private.fin_expense_json(mawatheeq_private.fin_expenses),mawatheeq_private.fin_paper_json(mawatheeq_private.fin_papers),
 mawatheeq_private.fin_cheque_json(mawatheeq_private.fin_cheques) from public,anon,authenticated;

create or replace function mawatheeq_private.fin_amount(v text,what text) returns numeric language plpgsql immutable set search_path='' as $$
begin
 if coalesce(btrim(v),'') !~ '^[0-9]{1,13}(\.[0-9]{1,3})?$' then raise exception 'راجع %: أرقام فقط وحتى ثلاث خانات عشرية.',what; end if;
 return btrim(v)::numeric;
end $$;
create or replace function mawatheeq_private.fin_date(v text,what text,required boolean default true) returns date language plpgsql immutable set search_path='' as $$
begin
 if coalesce(v,'')='' then if required then raise exception 'اختر %.',what; end if; return null; end if;
 if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح في %.',what; end if;
 return v::date;
end $$;
create or replace function mawatheeq_private.fin_uuid(v text) returns uuid language sql immutable set search_path='' as $$
 select case when v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v::uuid end $$;
revoke all on function mawatheeq_private.fin_amount(text,text),mawatheeq_private.fin_date(text,text,boolean),mawatheeq_private.fin_uuid(text) from public,anon,authenticated;

create or replace function mawatheeq_private.finance_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; a jsonb; desk boolean; edit boolean; v jsonb; xi jsonb; r_id uuid; rev integer; n integer; q text; words text[]; result jsonb;
 c mawatheeq_private.fin_contracts%rowtype; i mawatheeq_private.fin_instalments%rowtype; e mawatheeq_private.fin_expenses%rowtype; p mawatheeq_private.fin_papers%rowtype;
 ch mawatheeq_private.fin_cheques%rowtype; bk mawatheeq_private.fin_cheque_books%rowtype; v_num bigint; v_path text; v_kind text; v_owner uuid; v_parent uuid; v_code text; d date;
begin
 actor:=mawatheeq_private.authorize(p_token); a:=mawatheeq_private.access_for(actor);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>200000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 desk:=mawatheeq_private.has_section(actor,'accounting') and a->>'caseScope'='all';
 perform mawatheeq_private.require_access(desk);
 edit:=coalesce((a->>'canEdit')::boolean,false);
 if p_action not in ('load','facts','search','similar_moves','file_download') then perform mawatheeq_private.require_access(edit); end if;
 case p_action
 -- Everything the accountant's pages show, in one answer.
 when 'load' then
  return jsonb_build_object('canEdit',edit,'today',mawatheeq_private.fin_today(),
   'contracts',(select coalesce(jsonb_agg(mawatheeq_private.fin_contract_json(x) order by x.start_date desc,x.party),'[]') from mawatheeq_private.fin_contracts x),
   'instalments',(select coalesce(jsonb_agg(mawatheeq_private.fin_instalment_json(x) order by x.due_date,x.seq),'[]') from mawatheeq_private.fin_instalments x),
   'expenses',(select coalesce(jsonb_agg(mawatheeq_private.fin_expense_json(x) order by x.day desc,x.created_at desc),'[]') from mawatheeq_private.fin_expenses x),
   'papers',(select coalesce(jsonb_agg(mawatheeq_private.fin_paper_json(x) order by x.expiry_date nulls last,x.kind),'[]') from mawatheeq_private.fin_papers x),
   'staffTerms',(select coalesce(jsonb_object_agg(s.employee_id,jsonb_build_object('leaveDaysYear',s.leave_days_year::text,'openingBalance',s.opening_balance::text,'openingDate',s.opening_date,
     'endDate',s.end_date,'endReason',s.end_reason,'revision',s.revision)),'{}') from mawatheeq_private.fin_staff s),
   'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',coalesce(r.payload->>'name',''),'number',coalesce(r.payload->>'employeeNumber',''),'department',coalesce(r.payload->>'department',''),
     'title',coalesce(r.payload->>'title',''),'startDate',coalesce(r.payload->>'startDate',''),'status',coalesce(r.payload->>'status',''),'archived',r.archived,
     'salary',coalesce((select (ap.salary_minor::numeric/1000)::text from mawatheeq_private.att_profiles ap where ap.employee_id=r.id and ap.currency='KWD'),''),
     'leaves',(select coalesce(jsonb_agg(jsonb_build_object('type',coalesce(l.payload->>'type',''),'from',l.payload->>'fromDate','to',l.payload->>'toDate')),'[]')
       from mawatheeq_private.department_records l where l.workspace='hr' and l.kind='leave' and l.subject_id=r.id and l.payload->>'status'='approved' and not l.archived))
     order by r.payload->>'name'),'[]') from mawatheeq_private.department_records r where r.workspace='hr' and r.kind='employee'),
   'chequeBooks',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'bank',b.bank,'journalId',coalesce(b.journal_id::text,''),'firstNo',b.first_no,'lastNo',b.last_no,'active',b.active,'note',b.note,'revision',b.revision) order by b.bank,b.first_no),'[]') from mawatheeq_private.fin_cheque_books b),
   'cheques',(select coalesce(jsonb_agg(mawatheeq_private.fin_cheque_json(x) order by x.day desc,x.number desc),'[]') from mawatheeq_private.fin_cheques x),
   'layouts',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'bank',l.bank,'widthMm',l.width_mm,'heightMm',l.height_mm,'fontPt',l.font_pt,'fields',l.fields,'revision',l.revision) order by l.bank),'[]') from mawatheeq_private.fin_cheque_layouts l),
   'groups',(select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'code',g.code,'name',g.name,'parentId',coalesce(g.parent_id::text,''),'revision',g.revision) order by g.code),'[]') from mawatheeq_private.fin_account_groups g),
   'links',(select coalesce(jsonb_object_agg(l.account_id,l.group_id),'{}') from mawatheeq_private.fin_account_links l),
   'costCentres',(select coalesce(jsonb_agg(jsonb_build_object('id',an.id,'code',an.code,'name',an.name,'parentId',coalesce(an.parent_id::text,''),'active',an.active,'revision',an.revision) order by an.code,an.name),'[]') from mawatheeq_private.acc_analytic_accounts an),
   'people',(select coalesce(jsonb_agg(jsonb_build_object('id',ac.id,'name',coalesce(nullif(ac.display_name,''),ac.username),
     'legal',coalesce(m.permissions->'jobRoles','[]'::jsonb) ?| array['counsel','lawyer'] or m.permissions->>'jobRole' in ('counsel','lawyer')) order by coalesce(nullif(ac.display_name,''),ac.username)),'[]')
     from mawatheeq_private.accounts ac left join mawatheeq_private.member_access m on m.user_id=ac.id where ac.enabled),
   'clients',(select coalesce(jsonb_agg(jsonb_build_object('id',ce.id,'name',ce.payload->>'name','kind',coalesce(ce.payload->>'kind',''),'email',coalesce(ce.payload#>>'{claimDetails,email}',''),
     'phones',(select coalesce(jsonb_agg(ct->>'phone') filter (where coalesce(ct->>'phone','')<>''),'[]') from jsonb_array_elements(case when jsonb_typeof(ce.payload->'contacts')='array' then ce.payload->'contacts' else '[]' end) ct))
     order by ce.payload->>'name'),'[]') from mawatheeq_private.client_entities ce where ce.merged_into is null and coalesce(ce.payload->>'name','')<>''),
   'departments',(select coalesce(jsonb_agg(distinct d0) filter (where d0<>''),'[]') from (
     select btrim(name) d0 from mawatheeq_private.team_areas union all select btrim(coalesce(payload->>'department','')) from mawatheeq_private.department_records where workspace='hr' and kind='employee'
     union all select btrim(department) from mawatheeq_private.fin_contracts union all select btrim(department) from mawatheeq_private.fin_expenses) z));

 -- What the office's reports need from the cases: per client and year, per lawyer, and the execution cases.
 when 'facts' then
  return jsonb_build_object(
   'byClient',(select coalesce(jsonb_agg(jsonb_build_object('entityId',z.entity_id,'year',z.y,'cases',z.n,'exec',z.ex,'lawyers',z.lawyers)),'[]') from (
     select cl.entity_id,coalesce(nullif(left(coalesce(nullif(cl.date,''),cl.month,''),4),''),'—') y,count(*) n,count(*) filter (where cl.execution_file) ex,
      to_jsonb(array_remove(array_agg(distinct nullif(cl.lawyer,'')),null)) lawyers
     from mawatheeq_private.case_list cl where not cl.archived and coalesce(cl.entity_id,'')<>'' group by 1,2) z),
   'byLawyer',(select coalesce(jsonb_agg(jsonb_build_object('lawyer',z.lawyer,'cases',z.n,'exec',z.ex,'clients',z.clients)),'[]') from (
     select coalesce(nullif(cl.lawyer,''),'—') lawyer,count(*) n,count(*) filter (where cl.execution_file) ex,count(distinct cl.entity_id) clients
     from mawatheeq_private.case_list cl where not cl.archived group by 1) z),
   'execution',(select coalesce(jsonb_agg(jsonb_build_object('id',cl.id,'code',cl.code_text,'client',cl.client_text,'entityId',coalesce(cl.entity_id,''),'opponent',cl.opponent_text,'lawyer',cl.lawyer,
     'date',cl.date,'type',cl.type_label,'status',coalesce(cl.state->>'status',''),'executionDue',coalesce(cl.state->>'executionDue','')) order by cl.client_text,cl.code_text),'[]')
     from mawatheeq_private.case_list cl where not cl.archived and cl.execution_file),
   'moves',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'type',m.move_type,'paymentType',coalesce(m.payment_type,''),'date',m.date,'ref',m.ref,'partnerId',coalesce(m.partner_id::text,''),
     'partner',coalesce(pa.name,''),'caseId',coalesce(m.case_id,''),'amount',coalesce(m.amount_total,0)::text,'residual',coalesce(m.amount_residual,0)::text,'method',coalesce(m.payment_method,''),
     'chequeNumber',coalesce(m.cheque_number,''),'chequeBank',coalesce(m.cheque_bank,'')) order by m.date desc),'[]')
     from mawatheeq_private.acc_moves m left join mawatheeq_private.acc_partners pa on pa.id=m.partner_id where m.state='posted' and (m.move_type<>'entry' or m.payment_type is not null)));

 -- One box for everything: words in any order, any part of a name, number, amount or note.
 when 'search' then
  q:=mawatheeq_private.fin_norm(left(coalesce(p_data->>'q',''),120));
  if length(q)<2 then return '[]'; end if;
  words:=string_to_array(q,' ');
  return (select coalesce(jsonb_agg(h order by h->>'date' desc nulls last),'[]') from (select h from (
   select jsonb_build_object('kind','contract','id',x.id,'label',x.party||case when x.title<>'' then ' · '||x.title else '' end,'sub',concat_ws(' · ',nullif(x.number,''),x.amount::text,x.start_date::text),'date',x.start_date) h,
    mawatheeq_private.fin_norm(concat_ws(' ',x.party,x.title,x.number,x.category,x.scope,x.notes,x.phone,x.email,x.department,x.amount::text,mawatheeq_private.fin_person(x.lawyer_id))) t from mawatheeq_private.fin_contracts x
   union all select jsonb_build_object('kind','instalment','id',y.id,'label',x.party||' · دفعة '||y.seq,'sub',concat_ws(' · ',y.due_date::text,y.amount::text,y.status),'date',y.due_date),
    mawatheeq_private.fin_norm(concat_ws(' ',x.party,x.title,y.amount::text,y.reference,y.note,y.method)) from mawatheeq_private.fin_instalments y join mawatheeq_private.fin_contracts x on x.id=y.contract_id
   union all select jsonb_build_object('kind','expense','id',x.id,'label',x.category||case when x.employee_name<>'' then ' · '||x.employee_name else '' end,'sub',concat_ws(' · ',x.day::text,x.amount::text,nullif(x.paid_to,'')),'date',x.day),
    mawatheeq_private.fin_norm(concat_ws(' ',x.category,x.department,x.employee_name,x.paid_to,x.amount::text,x.note)) from mawatheeq_private.fin_expenses x
   union all select jsonb_build_object('kind','paper','id',x.id,'label',x.kind||case when x.holder<>'' then ' · '||x.holder else '' end,'sub',concat_ws(' · ',nullif(x.number,''),x.expiry_date::text),'date',x.expiry_date),
    mawatheeq_private.fin_norm(concat_ws(' ',x.kind,x.holder,x.number,x.notes,x.cost::text)) from mawatheeq_private.fin_papers x
   union all select jsonb_build_object('kind','cheque','id',x.id,'label','شيك '||x.number||' · '||x.payee,'sub',concat_ws(' · ',x.bank,x.day::text,x.amount::text),'date',x.day),
    mawatheeq_private.fin_norm(concat_ws(' ',x.number,x.payee,x.bank,x.memo,x.amount::text)) from mawatheeq_private.fin_cheques x
   union all select jsonb_build_object('kind','move','id',m.id,'label',case when m.name='/' then 'مسودة' else m.name end||coalesce(' · '||pa.name,''),'sub',concat_ws(' · ',nullif(m.ref,''),m.date::text,coalesce(m.amount_total,0)::text),'date',m.date),
    mawatheeq_private.fin_norm(concat_ws(' ',m.name,m.ref,m.narration,pa.name,coalesce(m.amount_total,0)::text,m.cheque_number,(select string_agg(l.label,' ') from mawatheeq_private.acc_move_lines l where l.move_id=m.id)))
    from mawatheeq_private.acc_moves m left join mawatheeq_private.acc_partners pa on pa.id=m.partner_id
   union all select jsonb_build_object('kind','partner','id',x.id,'label',x.name,'sub',concat_ws(' · ',nullif(x.phone,''),nullif(x.email,'')),'date',null),
    mawatheeq_private.fin_norm(concat_ws(' ',x.name,x.phone,x.email,x.reference,x.note)) from mawatheeq_private.acc_partners x
  ) s(h,t) where (select bool_and(position(w in s.t)>0) from unnest(words) w) limit 40) z(h));

 -- The same partner and amount within ten days, or the same reference: shown before saving, so nothing is entered twice.
 when 'similar_moves' then
  return (select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'date',m.date,'ref',m.ref,'amount',coalesce(m.amount_total,0)::text,'state',m.state) order by m.date desc),'[]')
   from mawatheeq_private.acc_moves m where m.state<>'cancel' and m.id is distinct from mawatheeq_private.fin_uuid(p_data->>'excludeId')
    and ((btrim(coalesce(p_data->>'ref',''))<>'' and lower(btrim(m.ref))=lower(btrim(p_data->>'ref')))
     or (mawatheeq_private.fin_uuid(p_data->>'partnerId') is not null and m.partner_id=mawatheeq_private.fin_uuid(p_data->>'partnerId')
      and coalesce(p_data->>'amount','') ~ '^[0-9]+(\.[0-9]+)?$' and m.amount_total=(p_data->>'amount')::numeric
      and coalesce(p_data->>'date','') ~ '^\d{4}-\d{2}-\d{2}$' and abs(m.date-(p_data->>'date')::date)<=10))
   limit 5);

 when 'save_contract' then
  v:=p_data->'contract'; if jsonb_typeof(v) is distinct from 'object' then raise exception 'بيانات العقد غير صالحة.'; end if;
  r_id:=mawatheeq_private.fin_uuid(v->>'id');
  if coalesce(v->>'side','') not in ('income','expense') or coalesce(v->>'partyKind','') not in ('company','individual') then raise exception 'نوع العقد أو الطرف غير صالح.'; end if;
  if coalesce(v->>'frequency','') not in ('once','monthly','quarterly','semiannual','annual') then raise exception 'اختر دورية الدفع.'; end if;
  if btrim(coalesce(v->>'party',''))='' then raise exception 'اكتب اسم الطرف.'; end if;
  if r_id is null or not exists(select 1 from mawatheeq_private.fin_contracts where id=r_id) then
   insert into mawatheeq_private.fin_contracts(id,side,party_kind,party,created_by,start_date,updated_by) values(coalesce(r_id,gen_random_uuid()),v->>'side',v->>'partyKind',btrim(v->>'party'),actor,
    mawatheeq_private.fin_date(v->>'startDate','تاريخ بداية العقد'),actor) returning * into c;
   rev:=c.revision;
  else rev:=coalesce((v->>'revision')::integer,0); end if;
  update mawatheeq_private.fin_contracts set side=v->>'side',party_kind=v->>'partyKind',party=btrim(v->>'party'),
   client_entity_id=(select id from mawatheeq_private.client_entities where id=mawatheeq_private.fin_uuid(v->>'clientEntityId')),
   partner_id=(select id from mawatheeq_private.acc_partners where id=mawatheeq_private.fin_uuid(v->>'partnerId')),
   phone=btrim(coalesce(v->>'phone','')),email=btrim(coalesce(v->>'email','')),title=btrim(coalesce(v->>'title','')),number=btrim(coalesce(v->>'number','')),
   category=btrim(coalesce(v->>'category','')),scope=btrim(coalesce(v->>'scope','')),
   start_date=mawatheeq_private.fin_date(v->>'startDate','تاريخ بداية العقد'),end_date=mawatheeq_private.fin_date(v->>'endDate','',false),
   amount=mawatheeq_private.fin_amount(coalesce(nullif(v->>'amount',''),'0'),'قيمة العقد'),frequency=v->>'frequency',
   case_ids=coalesce((select array_agg(distinct btrim(t)) from jsonb_array_elements_text(case when jsonb_typeof(v->'caseIds')='array' then v->'caseIds' else '[]' end) t where btrim(t)<>''),'{}'),
   lawyer_id=(select id from mawatheeq_private.accounts where id=mawatheeq_private.fin_uuid(v->>'lawyerId')),department=btrim(coalesce(v->>'department','')),
   account_id=(select id from mawatheeq_private.acc_accounts where id=mawatheeq_private.fin_uuid(v->>'accountId')),
   cost_centre_id=(select id from mawatheeq_private.acc_analytic_accounts where id=mawatheeq_private.fin_uuid(v->>'costCentreId')),
   status=case when v->>'status' in ('active','ended','cancelled') then v->>'status' else 'active' end,notes=btrim(coalesce(v->>'notes','')),
   revision=revision+1,updated_by=actor,updated_at=now()
   where id=coalesce(c.id,r_id) and revision=rev returning * into c;
  if c.id is null then raise exception 'عُدّل هذا العقد من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  -- The schedule: instalments not yet sent or paid follow what was sent; those already settled stay as they are.
  if jsonb_typeof(p_data->'instalments')='array' then
   delete from mawatheeq_private.fin_instalments y where y.contract_id=c.id and y.status='pending'
    and y.id not in (select mawatheeq_private.fin_uuid(t->>'id') from jsonb_array_elements(p_data->'instalments') t where mawatheeq_private.fin_uuid(t->>'id') is not null);
   n:=0;
   for xi in select * from jsonb_array_elements(p_data->'instalments') loop
    n:=n+1; r_id:=mawatheeq_private.fin_uuid(xi->>'id');
    if r_id is not null and exists(select 1 from mawatheeq_private.fin_instalments where id=r_id and contract_id=c.id) then
     update mawatheeq_private.fin_instalments set seq=n,
      due_date=case when status='pending' then mawatheeq_private.fin_date(xi->>'dueDate','تاريخ الدفعة '||n) else due_date end,
      amount=case when status='pending' then mawatheeq_private.fin_amount(xi->>'amount','مبلغ الدفعة '||n) else amount end,
      revision=revision+1,updated_by=actor,updated_at=now() where id=r_id;
    else
     insert into mawatheeq_private.fin_instalments(contract_id,seq,due_date,amount,updated_by)
      values(c.id,n,mawatheeq_private.fin_date(xi->>'dueDate','تاريخ الدفعة '||n),mawatheeq_private.fin_amount(xi->>'amount','مبلغ الدفعة '||n),actor);
    end if;
   end loop;
  end if;
  return jsonb_build_object('contract',mawatheeq_private.fin_contract_json(c),
   'instalments',(select coalesce(jsonb_agg(mawatheeq_private.fin_instalment_json(y) order by y.seq),'[]') from mawatheeq_private.fin_instalments y where y.contract_id=c.id));
 when 'delete_contract' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id');
  if exists(select 1 from mawatheeq_private.fin_instalments where contract_id=r_id and status in ('sent','paid')) then
   raise exception 'للعقد دفعات أُرسلت أو سُددت؛ اجعل حالته «ملغى» بدل حذفه.'; end if;
  if exists(select 1 from mawatheeq_private.fin_files where (owner_kind='contract' and owner_id=r_id) or (owner_kind='instalment' and owner_id in (select id from mawatheeq_private.fin_instalments where contract_id=r_id))) then
   raise exception 'احذف مرفقات العقد ودفعاته أولاً.'; end if;
  delete from mawatheeq_private.fin_contracts where id=r_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'finance_contract_deleted');
  return '{}';

 -- A payment's progress: sent (the claim or transfer went out), paid, postponed to a new date, or back to waiting.
 when 'set_instalment' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id'); rev:=coalesce((p_data->>'revision')::integer,0);
  select * into i from mawatheeq_private.fin_instalments where id=r_id;
  if i.id is null then raise exception 'الدفعة غير موجودة.'; end if;
  if i.revision<>rev then raise exception 'عُدّلت هذه الدفعة من جهاز آخر. أعد فتحها.' using errcode='PT409'; end if;
  v_kind:=coalesce(p_data->>'status','');
  if v_kind not in ('pending','sent','paid','postponed') then raise exception 'اختر حالة الدفعة.'; end if;
  d:=coalesce(mawatheeq_private.fin_date(p_data->>'date','',false),mawatheeq_private.fin_today());
  update mawatheeq_private.fin_instalments set status=v_kind,
   sent_on=case when v_kind='sent' then d when v_kind='pending' then null else sent_on end,
   paid_on=case when v_kind='paid' then d when v_kind in ('pending','postponed') then null else paid_on end,
   paid_amount=case when v_kind='paid' then mawatheeq_private.fin_amount(coalesce(nullif(p_data->>'paidAmount',''),amount::text),'المبلغ المسدد') when v_kind in ('pending','postponed') then null else paid_amount end,
   original_due=case when v_kind='postponed' then coalesce(original_due,due_date) else original_due end,
   due_date=case when v_kind='postponed' then mawatheeq_private.fin_date(p_data->>'postponedTo','التاريخ الجديد للدفعة') else due_date end,
   method=case when v_kind='paid' then btrim(coalesce(p_data->>'method','')) else method end,
   reference=case when p_data ? 'reference' then btrim(coalesce(p_data->>'reference','')) else reference end,
   note=case when p_data ? 'note' then btrim(coalesce(p_data->>'note','')) else note end,
   revision=revision+1,updated_by=actor,updated_at=now()
   where id=r_id returning * into i;
  if v_kind='postponed' and i.due_date<=d then raise exception 'التاريخ الجديد للدفعة يجب أن يكون بعد اليوم.'; end if;
  return mawatheeq_private.fin_instalment_json(i);

 when 'save_expense' then
  v:=p_data->'expense'; if jsonb_typeof(v) is distinct from 'object' then raise exception 'بيانات المصروف غير صالحة.'; end if;
  if mawatheeq_private.fin_amount(v->>'amount','المبلغ')<=0 then raise exception 'أدخل المبلغ: يجب أن يكون أكبر من صفر.'; end if;
  r_id:=mawatheeq_private.fin_uuid(v->>'id');
  if r_id is null or not exists(select 1 from mawatheeq_private.fin_expenses where id=r_id) then
   insert into mawatheeq_private.fin_expenses(id,day,category,amount,created_by,updated_by) values(coalesce(r_id,gen_random_uuid()),mawatheeq_private.fin_date(v->>'day','تاريخ المصروف'),
    coalesce(nullif(btrim(v->>'category'),''),'-'),mawatheeq_private.fin_amount(v->>'amount','المبلغ'),actor,actor) returning * into e;
   rev:=e.revision;
  else rev:=coalesce((v->>'revision')::integer,0); end if;
  if btrim(coalesce(v->>'category',''))='' then raise exception 'اختر نوع المصروف.'; end if;
  update mawatheeq_private.fin_expenses set day=mawatheeq_private.fin_date(v->>'day','تاريخ المصروف'),category=btrim(v->>'category'),department=btrim(coalesce(v->>'department','')),
   employee_id=mawatheeq_private.fin_uuid(v->>'employeeId'),employee_name=btrim(coalesce(v->>'employeeName','')),paid_to=btrim(coalesce(v->>'paidTo','')),
   amount=mawatheeq_private.fin_amount(v->>'amount','المبلغ'),note=btrim(coalesce(v->>'note','')),revision=revision+1,updated_by=actor,updated_at=now()
   where id=coalesce(e.id,r_id) and revision=rev returning * into e;
  if e.id is null then raise exception 'عُدّل هذا المصروف من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  return mawatheeq_private.fin_expense_json(e);
 when 'delete_expense' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id');
  if exists(select 1 from mawatheeq_private.fin_files where owner_kind='expense' and owner_id=r_id) then raise exception 'احذف مرفقات المصروف أولاً.'; end if;
  delete from mawatheeq_private.fin_expenses where id=r_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'finance_expense_deleted');
  return '{}';

 when 'save_paper' then
  v:=p_data->'paper'; if jsonb_typeof(v) is distinct from 'object' then raise exception 'بيانات المستند غير صالحة.'; end if;
  if btrim(coalesce(v->>'kind',''))='' then raise exception 'اختر نوع المستند.'; end if;
  r_id:=mawatheeq_private.fin_uuid(v->>'id');
  if r_id is null or not exists(select 1 from mawatheeq_private.fin_papers where id=r_id) then
   insert into mawatheeq_private.fin_papers(id,kind,created_by,updated_by) values(coalesce(r_id,gen_random_uuid()),btrim(v->>'kind'),actor,actor) returning * into p; rev:=p.revision;
  else rev:=coalesce((v->>'revision')::integer,0); end if;
  update mawatheeq_private.fin_papers set kind=btrim(v->>'kind'),holder=btrim(coalesce(v->>'holder','')),employee_id=mawatheeq_private.fin_uuid(v->>'employeeId'),number=btrim(coalesce(v->>'number','')),
   issue_date=mawatheeq_private.fin_date(v->>'issueDate','',false),expiry_date=mawatheeq_private.fin_date(v->>'expiryDate','',false),
   cost=mawatheeq_private.fin_amount(coalesce(nullif(v->>'cost',''),'0'),'التكلفة'),warn_days=greatest(0,least(365,coalesce(nullif(v->>'warnDays','')::integer,30))),
   status=case when v->>'status'='cancelled' then 'cancelled' else 'active' end,notes=btrim(coalesce(v->>'notes','')),revision=revision+1,updated_by=actor,updated_at=now()
   where id=coalesce(p.id,r_id) and revision=rev returning * into p;
  if p.id is null then raise exception 'عُدّل هذا المستند من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  return mawatheeq_private.fin_paper_json(p);
 -- Renewed: the new expiry, and what it cost written as a staff-affairs expense of the same kind.
 when 'renew_paper' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id'); rev:=coalesce((p_data->>'revision')::integer,0);
  update mawatheeq_private.fin_papers set issue_date=coalesce(mawatheeq_private.fin_date(p_data->>'day','',false),mawatheeq_private.fin_today()),
   expiry_date=mawatheeq_private.fin_date(p_data->>'expiryDate','تاريخ الانتهاء الجديد'),cost=mawatheeq_private.fin_amount(coalesce(nullif(p_data->>'cost',''),cost::text),'تكلفة التجديد'),
   status='active',revision=revision+1,updated_by=actor,updated_at=now() where id=r_id and revision=rev returning * into p;
  if p.id is null then raise exception 'عُدّل هذا المستند من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  if p.cost>0 then
   insert into mawatheeq_private.fin_expenses(day,category,employee_id,employee_name,amount,note,paper_id,created_by,updated_by)
    values(coalesce(mawatheeq_private.fin_date(p_data->>'day','',false),mawatheeq_private.fin_today()),p.kind,p.employee_id,p.holder,p.cost,'تجديد حتى '||to_char(p.expiry_date,'DD/MM/YYYY'),p.id,actor,actor);
  end if;
  return mawatheeq_private.fin_paper_json(p);
 when 'delete_paper' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id');
  if exists(select 1 from mawatheeq_private.fin_files where owner_kind='paper' and owner_id=r_id) then raise exception 'احذف مرفقات المستند أولاً.'; end if;
  delete from mawatheeq_private.fin_papers where id=r_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'finance_paper_deleted');
  return '{}';

 when 'save_staff_terms' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'employeeId');
  if not exists(select 1 from mawatheeq_private.department_records where id=r_id and workspace='hr' and kind='employee') then raise exception 'الموظف غير موجود.'; end if;
  rev:=coalesce((p_data->>'revision')::integer,0);
  if coalesce(p_data->>'endReason','') not in ('','resign','terminate') then raise exception 'سبب انتهاء الخدمة غير صالح.'; end if;
  insert into mawatheeq_private.fin_staff(employee_id,updated_by) values(r_id,actor) on conflict do nothing;
  update mawatheeq_private.fin_staff set leave_days_year=coalesce(nullif(p_data->>'leaveDaysYear','')::numeric,30),opening_balance=coalesce(nullif(p_data->>'openingBalance','')::numeric,0),
   opening_date=mawatheeq_private.fin_date(p_data->>'openingDate','',false),end_date=mawatheeq_private.fin_date(p_data->>'endDate','',false),end_reason=coalesce(p_data->>'endReason',''),
   revision=revision+1,updated_by=actor,updated_at=now() where employee_id=r_id and (revision=rev or (rev=0 and revision=1)) returning revision into n;
  if n is null then raise exception 'عُدّلت هذه البيانات من جهاز آخر. أعد فتحها.' using errcode='PT409'; end if;
  return jsonb_build_object('revision',n);

 when 'save_cheque_book' then
  v:=p_data->'book'; r_id:=mawatheeq_private.fin_uuid(v->>'id');
  if btrim(coalesce(v->>'bank',''))='' then raise exception 'اختر البنك.'; end if;
  if coalesce(v->>'firstNo','') !~ '^[0-9]{1,15}$' or coalesce(v->>'lastNo','') !~ '^[0-9]{1,15}$' then raise exception 'اكتب أول رقم وآخر رقم في الدفتر.'; end if;
  if (v->>'lastNo')::bigint<(v->>'firstNo')::bigint then raise exception 'آخر رقم قبل أول رقم.'; end if;
  if exists(select 1 from mawatheeq_private.fin_cheque_books b where b.bank=btrim(v->>'bank') and b.id is distinct from r_id
   and b.first_no<=(v->>'lastNo')::bigint and (v->>'firstNo')::bigint<=b.last_no) then raise exception 'أرقام هذا الدفتر تتداخل مع دفتر آخر للبنك نفسه.'; end if;
  if r_id is null or not exists(select 1 from mawatheeq_private.fin_cheque_books where id=r_id) then
   insert into mawatheeq_private.fin_cheque_books(bank,journal_id,first_no,last_no,note) values(btrim(v->>'bank'),(select id from mawatheeq_private.acc_journals where id=mawatheeq_private.fin_uuid(v->>'journalId')),
    (v->>'firstNo')::bigint,(v->>'lastNo')::bigint,btrim(coalesce(v->>'note',''))) returning * into bk;
  else
   update mawatheeq_private.fin_cheque_books set bank=btrim(v->>'bank'),journal_id=(select id from mawatheeq_private.acc_journals where id=mawatheeq_private.fin_uuid(v->>'journalId')),
    first_no=(v->>'firstNo')::bigint,last_no=(v->>'lastNo')::bigint,active=coalesce((v->>'active')::boolean,true),note=btrim(coalesce(v->>'note','')),revision=revision+1
    where id=r_id and revision=coalesce((v->>'revision')::integer,0) returning * into bk;
   if bk.id is null then raise exception 'عُدّل هذا الدفتر من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  end if;
  return jsonb_build_object('id',bk.id);
 -- A cheque written: the next unused number of the book unless one is given; a number is never used twice for a bank.
 when 'issue_cheque' then
  v:=p_data->'cheque';
  select * into bk from mawatheeq_private.fin_cheque_books where id=mawatheeq_private.fin_uuid(v->>'bookId');
  if bk.id is null and btrim(coalesce(v->>'bank',''))='' then raise exception 'اختر دفتر الشيكات أو البنك.'; end if;
  if coalesce(v->>'number','')<>'' then
   if v->>'number' !~ '^[0-9]{1,15}$' then raise exception 'رقم الشيك أرقام فقط.'; end if;
   v_num:=(v->>'number')::bigint;
   if bk.id is not null and (v_num<bk.first_no or v_num>bk.last_no) then raise exception 'رقم الشيك خارج أرقام هذا الدفتر (% – %).',bk.first_no,bk.last_no; end if;
  elsif bk.id is not null then
   select min(g) into v_num from generate_series(bk.first_no,bk.last_no) g
    where not exists(select 1 from mawatheeq_private.fin_cheques x where x.bank=bk.bank and x.number=g::text)
      and not exists(select 1 from mawatheeq_private.acc_moves m where m.payment_type='outbound' and m.cheque_number=g::text and coalesce(m.cheque_bank,'') in ('',bk.bank));
   if v_num is null then raise exception 'نفدت أرقام هذا الدفتر.'; end if;
  else raise exception 'اكتب رقم الشيك.'; end if;
  if exists(select 1 from mawatheeq_private.fin_cheques x where x.bank=coalesce(bk.bank,btrim(v->>'bank')) and x.number=v_num::text) then
   raise exception 'الشيك رقم % من % مسجل من قبل.',v_num,coalesce(bk.bank,btrim(v->>'bank')); end if;
  insert into mawatheeq_private.fin_cheques(book_id,bank,number,day,payee,amount,memo,instalment_id,created_by)
   values(bk.id,coalesce(bk.bank,btrim(v->>'bank')),v_num::text,mawatheeq_private.fin_date(v->>'day','تاريخ الشيك'),btrim(coalesce(v->>'payee','')),
    mawatheeq_private.fin_amount(v->>'amount','مبلغ الشيك'),btrim(coalesce(v->>'memo','')),(select id from mawatheeq_private.fin_instalments where id=mawatheeq_private.fin_uuid(v->>'instalmentId')),actor)
   returning * into ch;
  return mawatheeq_private.fin_cheque_json(ch);
 when 'cheque_status' then
  if coalesce(p_data->>'status','') not in ('issued','void','cleared') then raise exception 'حالة غير صالحة.'; end if;
  update mawatheeq_private.fin_cheques set status=p_data->>'status',revision=revision+1 where id=mawatheeq_private.fin_uuid(p_data->>'id') returning * into ch;
  if ch.id is null then raise exception 'الشيك غير موجود.'; end if;
  return mawatheeq_private.fin_cheque_json(ch);
 when 'save_layout' then
  v:=p_data->'layout';
  if jsonb_typeof(v->'fields') is distinct from 'object' then raise exception 'مواضع الشيك غير صالحة.'; end if;
  r_id:=mawatheeq_private.fin_uuid(v->>'id');
  if r_id is null then
   insert into mawatheeq_private.fin_cheque_layouts(bank,width_mm,height_mm,font_pt,fields) values(btrim(coalesce(v->>'bank','')),(v->>'widthMm')::numeric,(v->>'heightMm')::numeric,coalesce((v->>'fontPt')::numeric,11),v->'fields') returning id into r_id;
  else
   update mawatheeq_private.fin_cheque_layouts set bank=btrim(coalesce(v->>'bank','')),width_mm=(v->>'widthMm')::numeric,height_mm=(v->>'heightMm')::numeric,font_pt=coalesce((v->>'fontPt')::numeric,11),
    fields=v->'fields',revision=revision+1 where id=r_id and revision=coalesce((v->>'revision')::integer,0) returning id into r_id;
   if r_id is null then raise exception 'عُدّل هذا القالب من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  end if;
  return jsonb_build_object('id',r_id);

 -- The tree of accounts: a level under another (its number continues the parent's), and where each account sits.
 when 'save_group' then
  v:=p_data->'group'; r_id:=mawatheeq_private.fin_uuid(v->>'id'); v_parent:=mawatheeq_private.fin_uuid(v->>'parentId');
  if btrim(coalesce(v->>'name',''))='' then raise exception 'اكتب اسم المستوى.'; end if;
  if v_parent is not null and not exists(select 1 from mawatheeq_private.fin_account_groups where id=v_parent) then raise exception 'المستوى الأعلى غير موجود.'; end if;
  if r_id is null then
   if v_parent is not null and (with recursive up as (select id,parent_id,1 lvl from mawatheeq_private.fin_account_groups where id=v_parent
      union all select g.id,g.parent_id,up.lvl+1 from mawatheeq_private.fin_account_groups g join up on g.id=up.parent_id) select max(lvl) from up)>=4 then
    raise exception 'الشجرة خمسة مستويات: الرابع آخر مستوى، والحسابات تحته.'; end if;
   v_code:=coalesce((select code from mawatheeq_private.fin_account_groups where id=v_parent),'');
   select v_code||(coalesce(max(substr(code,length(v_code)+1)::integer),0)+1)::text into v_code from mawatheeq_private.fin_account_groups
    where parent_id is not distinct from v_parent and substr(code,length(v_code)+1) ~ '^[0-9]+$';
   insert into mawatheeq_private.fin_account_groups(code,name,parent_id) values(v_code,btrim(v->>'name'),v_parent) returning id into r_id;
  else
   update mawatheeq_private.fin_account_groups set name=btrim(v->>'name'),revision=revision+1 where id=r_id and revision=coalesce((v->>'revision')::integer,0) returning id into r_id;
   if r_id is null then raise exception 'عُدّل هذا المستوى من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  end if;
  return jsonb_build_object('id',r_id);
 when 'delete_group' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'id');
  if exists(select 1 from mawatheeq_private.fin_account_groups where parent_id=r_id) or exists(select 1 from mawatheeq_private.fin_account_links where group_id=r_id) then
   raise exception 'انقل ما تحت هذا المستوى أولاً.'; end if;
  delete from mawatheeq_private.fin_account_groups where id=r_id;
  return '{}';
 when 'link_account' then
  r_id:=mawatheeq_private.fin_uuid(p_data->>'accountId'); v_parent:=mawatheeq_private.fin_uuid(p_data->>'groupId');
  if not exists(select 1 from mawatheeq_private.acc_accounts where id=r_id) then raise exception 'الحساب غير موجود.'; end if;
  if v_parent is null then delete from mawatheeq_private.fin_account_links where account_id=r_id; return '{}'; end if;
  if not exists(select 1 from mawatheeq_private.fin_account_groups where id=v_parent) then raise exception 'المستوى غير موجود.'; end if;
  insert into mawatheeq_private.fin_account_links(account_id,group_id) values(r_id,v_parent) on conflict(account_id) do update set group_id=excluded.group_id;
  return '{}';
 -- Cost centres as a tree: a centre's number is its parent's followed by its place (1, 101, 10101 …).
 when 'save_cost_centre' then
  v:=p_data->'centre'; r_id:=mawatheeq_private.fin_uuid(v->>'id'); v_parent:=mawatheeq_private.fin_uuid(v->>'parentId');
  if btrim(coalesce(v->>'name',''))='' then raise exception 'اكتب اسم مركز التكلفة.'; end if;
  if exists(select 1 from mawatheeq_private.acc_analytic_accounts where name=btrim(v->>'name') and id is distinct from r_id) then raise exception 'اسم مركز التكلفة مستخدم.'; end if;
  if v_parent is not null and not exists(select 1 from mawatheeq_private.acc_analytic_accounts where id=v_parent) then raise exception 'المركز الأعلى غير موجود.'; end if;
  if r_id is not null and v_parent is not null and (with recursive up as (select id,parent_id from mawatheeq_private.acc_analytic_accounts where id=v_parent
     union all select an.id,an.parent_id from mawatheeq_private.acc_analytic_accounts an join up on an.id=up.parent_id) select bool_or(id=r_id) from up) then
   raise exception 'لا يوضع مركز تحت نفسه أو تحت أحد فروعه.'; end if;
  if r_id is null or not exists(select 1 from mawatheeq_private.acc_analytic_accounts where id=r_id)
   or (select parent_id from mawatheeq_private.acc_analytic_accounts where id=r_id) is distinct from v_parent then
   v_code:=coalesce((select code from mawatheeq_private.acc_analytic_accounts where id=v_parent),'');
   select v_code||lpad((coalesce(max(substr(code,length(v_code)+1)::integer),0)+1)::text,case when v_code='' then 1 else 2 end,'0') into v_code
    from mawatheeq_private.acc_analytic_accounts where parent_id is not distinct from v_parent and id is distinct from r_id
     and code like v_code||'%' and substr(code,length(v_code)+1) ~ '^[0-9]+$';
  end if;
  if r_id is null or not exists(select 1 from mawatheeq_private.acc_analytic_accounts where id=r_id) then
   insert into mawatheeq_private.acc_analytic_accounts(code,name,parent_id) values(v_code,btrim(v->>'name'),v_parent) returning id into r_id;
  else
   update mawatheeq_private.acc_analytic_accounts set name=btrim(v->>'name'),parent_id=v_parent,code=coalesce(v_code,code),active=coalesce((v->>'active')::boolean,true),revision=revision+1
    where id=r_id and revision=coalesce((v->>'revision')::integer,0) returning id into r_id;
   if r_id is null then raise exception 'عُدّل هذا المركز من جهاز آخر. أعد فتحه.' using errcode='PT409'; end if;
  end if;
  return jsonb_build_object('id',r_id);

 -- Attachments: receipts and papers kept with what they belong to, under the name they are given.
 when 'file_upload' then
  v_kind:=coalesce(p_data->>'kind',''); v_owner:=mawatheeq_private.fin_uuid(p_data->>'ownerId');
  if v_kind not in ('contract','instalment','expense','paper','cheque') or v_owner is null then raise exception 'المرفق غير مرتبط بعنصر صالح.'; end if;
  if not exists(select 1 from mawatheeq_private.fin_contracts where v_kind='contract' and id=v_owner union all select 1 from mawatheeq_private.fin_instalments where v_kind='instalment' and id=v_owner
   union all select 1 from mawatheeq_private.fin_expenses where v_kind='expense' and id=v_owner union all select 1 from mawatheeq_private.fin_papers where v_kind='paper' and id=v_owner
   union all select 1 from mawatheeq_private.fin_cheques where v_kind='cheque' and id=v_owner) then raise exception 'احفظ العنصر أولاً ثم أرفق الملف.'; end if;
  if coalesce((p_data->>'size')::integer,0) not between 1 and 10485760 then raise exception 'حجم الملف يجب ألا يتجاوز 10 ميغابايت.'; end if;
  if coalesce(p_data->>'mime','') not in ('image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel') then raise exception 'الصور وPDF وWord وExcel فقط.'; end if;
  if (select count(*) from mawatheeq_private.fin_files where owner_kind=v_kind and owner_id=v_owner)>=10 then raise exception 'عشرة مرفقات على الأكثر لكل عنصر.'; end if;
  v_path:=v_kind||'/'||v_owner||'/'||gen_random_uuid()||coalesce(substring(coalesce(p_data->>'name','') from '(\.[A-Za-z0-9]{1,6})$'),'');
  insert into mawatheeq_private.fin_files(path,owner_kind,owner_id,name,size,mime,uploader)
   values(v_path,v_kind,v_owner,left(coalesce(nullif(btrim(p_data->>'name'),''),'مرفق'),180),(p_data->>'size')::integer,p_data->>'mime',actor);
  return jsonb_build_object('path',v_path);
 when 'file_download' then
  select path,name into v_path,v_kind from mawatheeq_private.fin_files where path=p_data->>'path';
  if v_path is null then raise exception 'المرفق غير موجود.'; end if;
  return jsonb_build_object('path',v_path,'name',v_kind);
 when 'file_delete' then
  delete from mawatheeq_private.fin_files where path=p_data->>'path' returning path into v_path;
  if v_path is null then raise exception 'المرفق غير موجود.'; end if;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,v_path,'finance_file_deleted');
  return jsonb_build_object('path',v_path);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;
create or replace function public.mawatheeq_finance_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.finance_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.finance_request(text,text,jsonb),public.mawatheeq_finance_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mawatheeq_finance_request(text,text,jsonb) to anon,authenticated,service_role;
grant execute on function mawatheeq_private.finance_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
