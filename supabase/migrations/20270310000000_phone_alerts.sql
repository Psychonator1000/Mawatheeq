begin;
-- Alerts on a phone while the app is closed (owner, 30 December 2026: «Fix, then build both», after the drawing): the
-- sittings of tomorrow in the evening, a sitting of today without a result in the afternoon, a sitting or a task given to
-- the person at once, and an appeal date ten, five and one days ahead. Each person turns them on for a phone and chooses
-- the kinds. A locked phone shows the case's number and the court alone, never a client's name. The phones' own push
-- services carry them, free; the «push» edge function seals and sends what this database puts in the box each minute.

create table if not exists mawatheeq_private.push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 endpoint text not null unique check (endpoint like 'https://%' and length(endpoint)<=1000),
 p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'), auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
 name text not null default '' check (length(name)<=60), created_at timestamptz not null default now(), last_sent timestamptz);
create index if not exists push_devices_user on mawatheeq_private.push_devices(user_id);
-- What each person chose, and the last day each of the daily kinds was looked at for them.
create table if not exists mawatheeq_private.push_choices (
 user_id uuid primary key references mawatheeq_private.accounts(id) on delete cascade,
 tomorrow boolean not null default true, tomorrow_at time not null default '19:00',
 unrecorded boolean not null default true, unrecorded_at time not null default '15:00',
 assigned boolean not null default true, deadline boolean not null default true,
 tomorrow_day date, unrecorded_day date, deadline_day date);
-- A sitting or a task just given to someone, until the next minute tells them; several at once are told as one.
create table if not exists mawatheeq_private.push_given (
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 work_id uuid not null references mawatheeq_private.work_items(id) on delete cascade, at timestamptz not null default clock_timestamp(), primary key(user_id,work_id));
create table if not exists mawatheeq_private.push_box (
 id bigint generated always as identity primary key,
 device_id uuid not null references mawatheeq_private.push_devices(id) on delete cascade,
 key text not null, title text not null, body text not null, view text not null default 'daily',
 created_at timestamptz not null default clock_timestamp(), taken_at timestamptz, tries integer not null default 0, sent_at timestamptz, unique(device_id,key));
create index if not exists push_box_waiting on mawatheeq_private.push_box(created_at) where sent_at is null;
-- The office's own pair of keys, the word between this database and the function, and the function's address (set on the
-- live database alone; without it nothing is ever sent).
create table if not exists mawatheeq_private.push_office (
 only_one boolean primary key default true check (only_one), keys jsonb, secret text not null default encode(extensions.gen_random_bytes(32),'hex'), url text);
insert into mawatheeq_private.push_office default values on conflict do nothing;
alter table mawatheeq_private.push_devices enable row level security;alter table mawatheeq_private.push_choices enable row level security;
alter table mawatheeq_private.push_given enable row level security;alter table mawatheeq_private.push_box enable row level security;alter table mawatheeq_private.push_office enable row level security;
revoke all on mawatheeq_private.push_devices,mawatheeq_private.push_choices,mawatheeq_private.push_given,mawatheeq_private.push_box,mawatheeq_private.push_office from public,anon,authenticated;

-- ── Whose sittings, and in what words ──
-- The names a person carries on the cases, as «مهام اليوم» reads them (lib/daily-report.ts, namesPerson).
create or replace function mawatheeq_private.push_names(p_user uuid) returns text[] language sql stable set search_path='' as $$
 select coalesce(array_agg(distinct n),'{}') from (select unnest(mawatheeq_private.night_names(p_user)) n
  union select d.l from (select distinct lawyer_norm l from public.mawatheeq_cases where lawyer_norm<>'') d,
   (select mawatheeq_private.normalized(x) m from mawatheeq_private.accounts a,unnest(array[a.display_name,a.username]) x where a.id=p_user) me
   where length(m)>=3 and (d.l=m or length(d.l)>=3 and (strpos(d.l,m)>0 or strpos(m,d.l)>0))) t where n<>'' $$;
-- «الأحمدي، الدور 1، مكتب 8» from the place as the court's roll writes it.
create or replace function mawatheeq_private.push_place(p text) returns text language sql immutable set search_path='' as $$
 with part as (select btrim(x) x,n from regexp_split_to_table(coalesce(p,''),'\s*·\s*') with ordinality t(x,n) where btrim(x)<>'' and btrim(x)<>'إدارة الخبراء')
 select concat_ws('، ',(select regexp_replace(x,'ى$','ي') from part where x !~ '^(ال)?(دور|غرفة|قاعة|مكتب)\s' and x !~ '/|\d' order by n limit 1),
  'الدور '||(select (regexp_match(x,'^الدور\s+(\S+)'))[1] from part where x ~ '^الدور\s+\S' limit 1),
  'مكتب '||(select (regexp_match(x,'^(?:ال)?(?:غرفة|قاعة|مكتب)\s+(\S+)'))[1] from part where x ~ '^(ال)?(غرفة|قاعة|مكتب)\s+\S' limit 1)) $$;
-- How high a floor or an office stands, as the roll orders them (lib/court-place.ts).
create or replace function mawatheeq_private.push_rank(p text) returns numeric language sql immutable set search_path='' as $$
 select coalesce((regexp_match(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩','0123456789'),'[0-9]+'))[1]::numeric,case when p ~ 'سرداب' then -1 when p ~ '[أا]رضي' then 0 when p ~ 'ميزانين' then .5 end) $$;
create or replace function mawatheeq_private.push_hour(p text) returns text language sql immutable set search_path='' as $$
 select case when p ~ '^\d{1,2}:\d{2}' then ((split_part(p,':',1)::integer+11)%12+1)||':'||substr(split_part(p,':',2),1,2)||case when split_part(p,':',1)::integer<12 then ' ص' else ' م' end else '' end $$;
create or replace function mawatheeq_private.push_date(d date) returns text language sql immutable set search_path='' as $$
 select (array['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'])[extract(dow from d)::integer+1]||' '||extract(day from d)::integer||'/'||extract(month from d)::integer $$;
create or replace function mawatheeq_private.push_count(n bigint) returns text language sql immutable set search_path='' as $$
 select case when n=1 then 'جلسة' when n=2 then 'جلستان' when n<=10 then n||' جلسات' else n||' جلسة' end $$;

create or replace function mawatheeq_private.push_hides(a jsonb,k text) returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(a->'view')='object' then k=any(mawatheeq_private.case_keys_in_mode(a->'view',array['hide'])) else false end $$;

-- One person's sittings of a day, the calendar's and those the cases expect, as their own page lists them: whoever is
-- named on the calendar's row goes to it; with nobody named, the case's lawyer.
create or replace function mawatheeq_private.push_sittings(p_user uuid,p_day date) returns table(case_id text,code text,hour text,place text,recorded boolean,follows boolean)
language plpgsql stable set search_path='' as $$
declare v_names text[]; a jsonb:=mawatheeq_private.access_for(p_user); v_code boolean; u text:=p_user::text;
begin
 if coalesce(a->>'accountKind','')='client' or not coalesce((a->'sections') ?| array['work','cases','daily'],false) then return; end if;
 v_code:=not mawatheeq_private.push_hides(a,'code'); v_names:=mawatheeq_private.push_names(p_user);
 return query with row as (
  select w.payload p,w.payload->>'caseId' cid,u in (w.payload->>'assigneeId',w.payload->>'lawyerId',w.payload->>'counselId',w.payload->>'clerkId') me,
   coalesce(w.payload->>'assigneeId','')||coalesce(w.payload->>'lawyerId','')||coalesce(w.payload->>'counselId','')<>'' named
  from mawatheeq_private.work_items w where w.payload->>'kind'='hearing' and w.payload->>'dueDate'=p_day::text and w.payload->>'status'<>'cancelled' and coalesce(w.payload->>'caseId','')<>''
 ), mine as (
  select r.cid,r.p->>'dueTime' h,r.p->>'location' as spot,r.p->>'status' in ('done','not_done') as closed,
   r.me and not coalesce(u in (r.p->>'assigneeId',r.p->>'lawyerId',r.p->>'counselId'),false) clerk
  from row r join public.mawatheeq_cases c on c.id=r.cid where not c.archived and (coalesce(r.me,false) or not r.named and c.lawyer_norm=any(v_names) and mawatheeq_private.can_case(p_user,c.id))
  union all
  select c.id,s.e->>'nextTime',s.e->>'court',false,false from public.mawatheeq_cases c join mawatheeq_private.case_list l on l.id=c.id
   cross join lateral (select e from jsonb_array_elements(case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]' end) with ordinality t(e,n)
     where (e->>'kind' like 'جلسة%' or e->>'kind'='قيد الدعوى') and coalesce(e->>'date','')<p_day::text order by coalesce(e->>'date','') desc,n desc limit 1) s
   where not c.archived and p_day::text=any(l.followups) and s.e->>'followup'=p_day::text and c.lawyer_norm=any(v_names) and not exists(select 1 from row r where r.cid=c.id) and mawatheeq_private.can_case(p_user,c.id)
 )
 select m.cid,case when v_code then coalesce(nullif(c.payload->>'code',''),nullif(c.payload->>'autoNumber',''),'') else '' end,mawatheeq_private.push_hour(m.h),mawatheeq_private.push_place(m.spot),
  m.closed or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]' end) e where e->>'date'=p_day::text and e->>'kind' like 'جلسة%')
   -- What waits to be confirmed, or is written in the day's own report, was recorded by this person already.
   or exists(select 1 from mawatheeq_private.held_sittings h where h.case_id=m.cid and h.state='waiting' and h.entry->>'date'=p_day::text)
   or exists(select 1 from mawatheeq_private.daily_reports d,jsonb_array_elements(case when jsonb_typeof(d.payload->'hearings')='array' then d.payload->'hearings' else '[]' end) x where d.user_id=p_user and d.report_date=p_day and x->>'caseId'=m.cid and coalesce(x->>'result','')<>''),
  coalesce(m.clerk,false)
 from mine m join public.mawatheeq_cases c on c.id=m.cid
 cross join lateral (select mawatheeq_private.push_place(m.spot) at) s
 -- By the hour when every one has its own; otherwise as the day's page lists them: by courthouse, the experts after the courts, then floor and office.
 order by case when bool_and(coalesce(m.h,'')<>'') over () then m.h end,coalesce(m.spot,'') ~ 'خبراء',s.at='',regexp_replace(mawatheeq_private.normalized(split_part(s.at,'، ',1)),'^ال',''),
  mawatheeq_private.push_rank(substring(s.at from 'الدور ([^،]+)')) nulls last,mawatheeq_private.push_rank(substring(s.at from 'مكتب ([^،]+)')) nulls last,m.h,2;
end $$;

-- ── What is told, each minute ──
create or replace function mawatheeq_private.push_put(p_user uuid,p_key text,p_title text,p_body text,p_view text) returns void language sql set search_path='' as $$
 insert into mawatheeq_private.push_box(device_id,key,title,body,view) select d.id,p_key,left(p_title,120),left(p_body,300),p_view from mawatheeq_private.push_devices d where d.user_id=p_user on conflict do nothing $$;

-- A phone is not the office's computer: once «الوصول الكامل من المكتب فقط» is on, what is told is what the person may see outside.
create or replace function mawatheeq_private.push_as(p_user uuid) returns void language plpgsql set search_path='' as $$
begin
 perform set_config('mawatheeq.away_user',case when coalesce((select enforce from mawatheeq_private.device_settings where id),false) and not mawatheeq_private.full_anywhere(p_user) then p_user::text else '' end,true);
end $$;

create or replace function mawatheeq_private.push_fill(p_now timestamp default (now() at time zone 'Asia/Kuwait')) returns void language plpgsql security definer set search_path='' as $$
declare r record; n bigint; t record; v_day date:=p_now::date; v_time time:=p_now::time; g record;
begin
 for r in select c.* from mawatheeq_private.push_choices c join mawatheeq_private.accounts a on a.id=c.user_id where a.enabled and exists(select 1 from mawatheeq_private.push_devices d where d.user_id=c.user_id) loop
  begin -- One person's trouble never keeps the alerts from the others.
  perform mawatheeq_private.push_as(r.user_id);
  -- Each daily kind is looked at once, within three hours of its time: a phone added at night is not told of the afternoon.
  if r.tomorrow and r.tomorrow_day is distinct from v_day and v_time>=r.tomorrow_at and v_time-r.tomorrow_at<interval '3 hours' then
   update mawatheeq_private.push_choices set tomorrow_day=v_day where user_id=r.user_id;
   select count(*) into n from mawatheeq_private.push_sittings(r.user_id,v_day+1) s where not s.follows;
   if n>0 then select * into t from mawatheeq_private.push_sittings(r.user_id,v_day+1) s where not s.follows limit 1;
    perform mawatheeq_private.push_put(r.user_id,'tomorrow:'||v_day,'غداً '||mawatheeq_private.push_count(n),
     coalesce(nullif(case when n=1 then '' else 'أولها ' end||concat_ws(' ',nullif(t.hour,''),'في '||nullif(t.place,'')),case when n=1 then '' else 'أولها ' end),case when t.code<>'' then 'القضية '||t.code else 'افتح «جلساتي»' end),'daily'); end if;
  end if;
  if r.unrecorded and r.unrecorded_day is distinct from v_day and v_time>=r.unrecorded_at and v_time-r.unrecorded_at<interval '3 hours' then
   update mawatheeq_private.push_choices set unrecorded_day=v_day where user_id=r.user_id;
   select count(*) n,string_agg(nullif(s.code,''),'، ') codes into t from (select * from mawatheeq_private.push_sittings(r.user_id,v_day) x where not x.recorded and not x.follows limit 60) s;
   if t.n>0 then perform mawatheeq_private.push_put(r.user_id,'unrecorded:'||v_day,case when t.n=1 then 'جلسة اليوم بلا نتيجة' else mawatheeq_private.push_count(t.n)||' اليوم بلا نتيجة' end,
     concat_ws('. ',case when t.n=1 then 'القضية ' else 'القضايا ' end||nullif(t.codes,''),'اضغط لتسجيل '||case when t.n=1 then 'قرارها' else 'قراراتها' end),'daily'); end if;
  end if;
  if r.deadline and r.deadline_day is distinct from v_day and v_time>='09:00' and v_time<'21:00' then
   update mawatheeq_private.push_choices set deadline_day=v_day where user_id=r.user_id;
   declare a jsonb:=mawatheeq_private.access_for(r.user_id); v_names text[]; begin
    if coalesce(a->>'accountKind','')<>'client' and coalesce((a->'sections') ?| array['deadlines','cases'],false) then
     v_names:=mawatheeq_private.push_names(r.user_id);
     if not mawatheeq_private.push_hides(a,'date') then
      for t in select l.id,(l.state->>'due')::date-v_day left_days,coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber','') code from mawatheeq_private.case_list l join public.mawatheeq_cases c on c.id=l.id
        where not c.archived and l.state->>'due' in ((v_day+10)::text,(v_day+5)::text,(v_day+1)::text) and jsonb_typeof(l.state->'remaining')='number' and (c.lawyer_norm=any(v_names) or c.lawyer2_norm=any(v_names)) and mawatheeq_private.can_case(r.user_id,l.id) order by 2,3 limit 6 loop
       perform mawatheeq_private.push_put(r.user_id,'deadline:'||t.id||':'||(v_day+t.left_days),'مهلة طعن تقترب',concat_ws(' · ','القضية '||case when mawatheeq_private.push_hides(a,'code') then null else nullif(t.code,'') end,case t.left_days when 1 then 'آخر يوم غداً' else 'بقي '||t.left_days||' أيام' end),
        case when (a->'sections') ? 'deadlines' then 'deadlines' else 'cases' end);
      end loop;
     end if;
    end if; end;
  end if;
  exception when others then raise warning 'phone alerts: %',sqlerrm; end;
 end loop;
 -- What was given in the last minute, once the hand that gives it has rested: still theirs, still to come.
 for r in select g1.user_id,max(g1.at) at from mawatheeq_private.push_given g1 group by g1.user_id having max(g1.at)<clock_timestamp()-interval '20 seconds' or min(g1.at)<clock_timestamp()-interval '3 minutes' loop
  perform mawatheeq_private.push_as(r.user_id);
  with taken as (delete from mawatheeq_private.push_given x where x.user_id=r.user_id returning x.work_id),
   it as (select w.id,w.payload p,not coalesce(r.user_id::text in (w.payload->>'assigneeId',w.payload->>'lawyerId',w.payload->>'counselId'),false) follows from taken join mawatheeq_private.work_items w on w.id=taken.work_id
    where r.user_id::text in (w.payload->>'assigneeId',w.payload->>'lawyerId',w.payload->>'counselId',w.payload->>'clerkId') and w.payload->>'status' not in ('done','not_done','cancelled') and coalesce(w.payload->>'dueDate','')>=v_day::text)
  select count(*) filter (where p->>'kind'='hearing' and not follows) h,count(*) filter (where p->>'kind'='hearing' and follows) f,count(*) filter (where p->>'kind'<>'hearing') k,(array_agg(p order by p->>'dueDate',p->>'dueTime'))[1] p,(array_agg(id order by p->>'dueDate',p->>'dueTime'))[1] id into g from it;
  if g.h+g.f+g.k>0 and exists(select 1 from mawatheeq_private.push_choices c join mawatheeq_private.accounts a on a.id=c.user_id where c.user_id=r.user_id and c.assigned and a.enabled) then
   perform mawatheeq_private.push_put(r.user_id,'given:'||g.id||':'||extract(epoch from r.at)::bigint,
    'أُسندت إليك '||concat_ws(' و',case when g.h>0 then mawatheeq_private.push_count(g.h) end,case when g.f=1 then 'متابعة قرار جلسة' when g.f>1 then 'متابعة قرارات '||mawatheeq_private.push_count(g.f) end,case when g.k=1 then 'مهمة' when g.k=2 then 'مهمتان' when g.k between 3 and 10 then g.k||' مهام' when g.k>10 then g.k||' مهمة' end),
    case when g.h+g.f=1 and g.k=0 then concat_ws(' · ','القضية '||(select nullif(coalesce(nullif(c.payload->>'code',''),c.payload->>'autoNumber'),'') from public.mawatheeq_cases c
       where c.id=g.p->>'caseId' and not mawatheeq_private.push_hides(mawatheeq_private.access_for(r.user_id),'code')),mawatheeq_private.push_date((g.p->>'dueDate')::date),nullif(mawatheeq_private.push_place(g.p->>'location'),''))
     when g.h+g.f+g.k=1 then 'موعدها '||mawatheeq_private.push_date((g.p->>'dueDate')::date) else 'أقربها '||mawatheeq_private.push_date((g.p->>'dueDate')::date) end,
    case when g.h+g.f>0 then 'daily' else 'work' end);
  end if;
 end loop;
end $$;

-- Someone newly on a sitting or a task, by another's hand.
create or replace function mawatheeq_private.push_on_work() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into mawatheeq_private.push_given(user_id,work_id)
  select distinct d.user_id,new.id from mawatheeq_private.push_devices d where d.user_id<>new.updated_by
   and d.user_id::text in (new.payload->>'assigneeId',new.payload->>'lawyerId',new.payload->>'counselId',new.payload->>'clerkId')
   and (tg_op='INSERT' or not coalesce(d.user_id::text in (old.payload->>'assigneeId',old.payload->>'lawyerId',old.payload->>'counselId',old.payload->>'clerkId'),false))
  on conflict do nothing;
 return null;
exception when others then return null; -- An alert never stops a sitting or a task from being saved.
end $$;
drop trigger if exists push_on_work on mawatheeq_private.work_items;
create trigger push_on_work after insert or update of payload on mawatheeq_private.work_items for each row execute function mawatheeq_private.push_on_work();

-- ── Sending ──
-- The function is called only when something waits; it takes what waits by itself.
create or replace function mawatheeq_private.push_call() returns void language plpgsql security definer set search_path='' as $$
declare o mawatheeq_private.push_office%rowtype;
begin
 select * into o from mawatheeq_private.push_office;
 if o.url is null or to_regnamespace('net') is null then return; end if;
 execute 'select net.http_post(url:=$1,body:=$2,headers:=$3,timeout_milliseconds:=20000)' using o.url,jsonb_build_object('secret',o.secret),'{"Content-Type":"application/json"}'::jsonb;
end $$;
create or replace function mawatheeq_private.push_tick() returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from mawatheeq_private.push_devices) then delete from mawatheeq_private.push_given; return; end if;
 perform mawatheeq_private.push_fill();
 delete from mawatheeq_private.push_box where created_at<now()-interval '30 days';
 if exists(select 1 from mawatheeq_private.push_box where sent_at is null and tries<3 and created_at>now()-interval '3 hours' and (taken_at is null or taken_at<now()-interval '50 seconds'))
  or exists(select 1 from mawatheeq_private.push_office where keys is null) then perform mawatheeq_private.push_call(); end if;
end $$;

-- For the «push» edge function alone (service role), which must also know the word kept here.
create or replace function mawatheeq_private.push_service(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare o mawatheeq_private.push_office%rowtype; v jsonb;
begin
 select * into o from mawatheeq_private.push_office;
 if coalesce(p_data->>'secret','')<>o.secret then raise exception 'غير مسموح.' using errcode='42501'; end if;
 if p_action='keys' then
  if coalesce(p_data->'keys'->>'publicKey','') !~ '^[A-Za-z0-9_-]{87}$' or jsonb_typeof(p_data->'keys'->'privateKey') is distinct from 'object' then raise exception 'الطلب غير صالح.'; end if;
  update mawatheeq_private.push_office set keys=p_data->'keys' where keys is null;
  return jsonb_build_object('keys',(select keys from mawatheeq_private.push_office));
 elsif p_action='take' then
  with due as (select b.id from mawatheeq_private.push_box b join mawatheeq_private.push_devices d on d.id=b.device_id join mawatheeq_private.accounts a on a.id=d.user_id
    where a.enabled and b.sent_at is null and b.tries<3 and b.created_at>now()-interval '3 hours' and (b.taken_at is null or b.taken_at<now()-interval '50 seconds') order by b.id limit 200 for update of b skip locked),
   took as (update mawatheeq_private.push_box b set taken_at=clock_timestamp(),tries=b.tries+1 from due where b.id=due.id returning b.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'body',t.body,'view',t.view,'tag',t.key,'endpoint',d.endpoint,'p256dh',d.p256dh,'auth',d.auth) order by t.id),'[]') into v
   from took t join mawatheeq_private.push_devices d on d.id=t.device_id;
  return jsonb_build_object('keys',o.keys,'messages',v);
 elsif p_action='done' then
  update mawatheeq_private.push_devices d set last_sent=clock_timestamp() from mawatheeq_private.push_box b where b.device_id=d.id and b.id in (select x::bigint from jsonb_array_elements_text(p_data->'sent') x);
  update mawatheeq_private.push_box set sent_at=clock_timestamp() where id in (select x::bigint from jsonb_array_elements_text(p_data->'sent') x);
  -- That phone turned the alerts off or removed the app.
  delete from mawatheeq_private.push_devices where id in (select device_id from mawatheeq_private.push_box where id in (select x::bigint from jsonb_array_elements_text(p_data->'gone') x));
  return '{}'::jsonb;
 end if;
 raise exception 'إجراء غير معروف.';
end $$;

-- ── Each person's own choices ──
create or replace function mawatheeq_private.push_request(p_token text,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid; v_other uuid; v_id uuid; v_end text:=coalesce(p_data->>'endpoint',''); c mawatheeq_private.push_choices%rowtype;
begin
 if coalesce(p_token,'') ~ '^[a-f0-9]{64}$' then select s.user_id,s.impersonated_by into v_user,v_other from mawatheeq_private.sessions s join mawatheeq_private.accounts u on u.id=s.user_id
  where s.token_hash=extensions.digest(p_token,'sha256') and s.expires_at>clock_timestamp() and u.enabled; end if;
 if v_user is null then raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
 if v_other is not null or coalesce(mawatheeq_private.access_for(v_user)->>'accountKind','')='client' then return jsonb_build_object('off',true); end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>4000 then raise exception 'الطلب غير صالح.'; end if;
 case p_action
 when 'get' then if exists(select 1 from mawatheeq_private.push_office where keys is null) then perform mawatheeq_private.push_call(); end if;
 when 'add' then
  if v_end !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|jmt17\.google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/' or length(v_end)>1000
   or coalesce(p_data->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_data->>'auth','') !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'تعذر تشغيل التنبيهات على هذا الهاتف.'; end if;
  insert into mawatheeq_private.push_choices(user_id) values(v_user) on conflict do nothing;
  -- A phone tells one person: whoever turned the alerts on last. What waited for the one before is dropped.
  delete from mawatheeq_private.push_devices where endpoint=v_end and user_id<>v_user;
  insert into mawatheeq_private.push_devices(user_id,endpoint,p256dh,auth,name) values(v_user,v_end,p_data->>'p256dh',p_data->>'auth',left(btrim(coalesce(p_data->>'name','')),60))
   on conflict(endpoint) do update set p256dh=excluded.p256dh,auth=excluded.auth,name=excluded.name;
  delete from mawatheeq_private.push_devices where id in (select id from mawatheeq_private.push_devices where user_id=v_user order by created_at desc offset 8);
 when 'remove' then delete from mawatheeq_private.push_devices where user_id=v_user and (endpoint=v_end or id::text=p_data->>'id');
 when 'choose' then
  insert into mawatheeq_private.push_choices(user_id) values(v_user) on conflict do nothing;
  if exists(select 1 from (values(p_data->>'tomorrowAt'),(p_data->>'unrecordedAt')) t(x) where x is not null and x !~ '^([01]\d|2[0-3]):[0-5]\d$') then raise exception 'الوقت غير صحيح.'; end if;
  update mawatheeq_private.push_choices set tomorrow=coalesce((p_data->>'tomorrow')::boolean,tomorrow),tomorrow_at=coalesce((p_data->>'tomorrowAt')::time,tomorrow_at),
   unrecorded=coalesce((p_data->>'unrecorded')::boolean,unrecorded),unrecorded_at=coalesce((p_data->>'unrecordedAt')::time,unrecorded_at),
   assigned=coalesce((p_data->>'assigned')::boolean,assigned),deadline=coalesce((p_data->>'deadline')::boolean,deadline) where user_id=v_user;
 when 'try' then
  select id into v_id from mawatheeq_private.push_devices where user_id=v_user and endpoint=v_end;
  if v_id is null then raise exception 'شغّل التنبيهات على هذا الهاتف أولاً.'; end if;
  insert into mawatheeq_private.push_box(device_id,key,title,body) values(v_id,'try:'||to_char(clock_timestamp(),'YYYYMMDDHH24MI'),'تعمل التنبيهات على هذا الهاتف','تصل إليك هنا والتطبيق مغلق.') on conflict do nothing;
  if found then perform mawatheeq_private.push_call(); end if;
 else raise exception 'إجراء غير معروف.'; end case;
 select * into c from mawatheeq_private.push_choices where user_id=v_user;
 return jsonb_build_object('key',(select keys->>'publicKey' from mawatheeq_private.push_office),'here',exists(select 1 from mawatheeq_private.push_devices where user_id=v_user and endpoint=v_end),
  'choices',jsonb_build_object('tomorrow',coalesce(c.tomorrow,true),'tomorrowAt',to_char(coalesce(c.tomorrow_at,'19:00'),'HH24:MI'),'unrecorded',coalesce(c.unrecorded,true),'unrecordedAt',to_char(coalesce(c.unrecorded_at,'15:00'),'HH24:MI'),'assigned',coalesce(c.assigned,true),'deadline',coalesce(c.deadline,true)),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'name',d.name,'here',d.endpoint=v_end,'since',d.created_at) order by d.created_at) from mawatheeq_private.push_devices d where d.user_id=v_user),'[]'));
end $$;

create or replace function public.mawatheeq_push_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.push_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then raise exception '%',sqlerrm using errcode='PT409';
end $$;
create or replace function public.mawatheeq_push_service(p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.push_service(p_action,p_data);
exception when serialization_failure or deadlock_detected then raise exception '%',sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.push_names(uuid),mawatheeq_private.push_place(text),mawatheeq_private.push_rank(text),mawatheeq_private.push_hour(text),mawatheeq_private.push_date(date),mawatheeq_private.push_count(bigint),mawatheeq_private.push_hides(jsonb,text),
 mawatheeq_private.push_sittings(uuid,date),mawatheeq_private.push_put(uuid,text,text,text,text),mawatheeq_private.push_as(uuid),mawatheeq_private.push_fill(timestamp),mawatheeq_private.push_on_work(),mawatheeq_private.push_call(),mawatheeq_private.push_tick(),
 mawatheeq_private.push_service(text,jsonb),public.mawatheeq_push_service(text,jsonb),mawatheeq_private.push_request(text,text,jsonb),public.mawatheeq_push_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.push_service(text,jsonb),public.mawatheeq_push_service(text,jsonb) to service_role;
grant execute on function mawatheeq_private.push_request(text,text,jsonb),public.mawatheeq_push_request(text,text,jsonb) to anon,authenticated,service_role;

-- The clock: each minute, on the live database alone (the tests' database has neither extension).
do $$ begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') and exists(select 1 from pg_available_extensions where name='pg_net') then
  create extension if not exists pg_cron; create extension if not exists pg_net;
  perform cron.schedule('phone-alerts','* * * * *','select mawatheeq_private.push_tick()');
  perform cron.schedule('phone-alerts-log','17 1 * * *','delete from cron.job_run_details where end_time<now()-interval ''2 days''');
 end if;
exception when others then raise warning 'phone alerts: no clock here (%)',sqlerrm; -- A server without them works on, without alerts.
end $$;
commit;
