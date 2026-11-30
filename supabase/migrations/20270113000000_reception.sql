begin;
-- «الاستقبال» (owner, 30 November 2026: «add a new workspace for a reception. all they do is report "daily movements"
-- and reservations with the advisors»): the day's visitors (who came, for whom, why, in and out) and the bookings with
-- the office's advisors and lawyers (one at a time each: two bookings of the same person never overlap). Given as the
-- section «reception»; the advisors and lawyers see their own bookings. Safe to run again.

-- Saving permissions accepts «reception»; everything else stays in the existing functions.
do $$ begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='mawatheeq_private' and p.proname='save_access_reception') then
  alter function mawatheeq_private.save_access(uuid,jsonb,integer) rename to save_access_reception;
 end if;
end $$;
create or replace function mawatheeq_private.save_access(p_user uuid,p_permissions jsonb,p_revision integer) returns jsonb
language plpgsql set search_path='' as $$
declare desk boolean:=false; p jsonb:=p_permissions; result jsonb;
begin
 if jsonb_typeof(p) is not distinct from 'object' and jsonb_typeof(p->'sections') is not distinct from 'array' then
  desk:=p->'sections' ? 'reception';
  p:=jsonb_set(p,'{sections}',coalesce((select jsonb_agg(s) from jsonb_array_elements(p->'sections') s where s<>'"reception"'::jsonb),'[]'));
 end if;
 result:=mawatheeq_private.save_access_reception(p_user,p,p_revision);
 if desk then
  update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{sections}',(permissions->'sections')||'["reception"]'::jsonb)
   where user_id=p_user returning permissions||jsonb_build_object('revision',revision) into result;
  update mawatheeq_private.access_changes set after_permissions=jsonb_set(after_permissions,'{sections}',coalesce(after_permissions->'sections','[]'::jsonb)||'["reception"]'::jsonb)
   where id=(select max(id) from mawatheeq_private.access_changes where user_id=p_user);
 end if;
 return result;
end $$;
revoke all on function mawatheeq_private.save_access(uuid,jsonb,integer),mawatheeq_private.save_access_reception(uuid,jsonb,integer) from public,anon,authenticated;

-- The owner's full access includes the new section.
do $$ declare d text; begin
 d:=pg_get_functiondef('mawatheeq_private.access_for(uuid)'::regprocedure);
 if position('"reception"' in d)=0 then
  if position('"files"]' in d)=0 then raise exception 'access_for is not as expected'; end if;
  execute replace(d,'"files"]','"files","reception"]');
 end if;
end $$;

-- A section of the team chart may stand for the files room or the reception, as for the other workspaces.
alter table mawatheeq_private.team_areas drop constraint if exists team_areas_workspace_check;
alter table mawatheeq_private.team_areas add constraint team_areas_workspace_check
 check (workspace is null or workspace in ('legal','secretary','collections','accounting','hr','archive','files','reception'));

create table if not exists mawatheeq_private.reception_visits (
 id uuid primary key default gen_random_uuid(),
 day date not null,
 name text not null check (length(btrim(name)) between 1 and 160),
 phone text not null default '' check (length(phone)<=40),
 host_id uuid references mawatheeq_private.accounts(id) on delete set null,
 host_name text not null default '' check (length(host_name)<=120),
 purpose text not null default '' check (length(purpose)<=400),
 time_in text not null default '' check (time_in='' or time_in ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 time_out text not null default '' check (time_out='' or time_out ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 notes text not null default '' check (length(notes)<=1000),
 booking_id uuid,
 revision integer not null default 1,
 created_by uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default now()
);
create index if not exists reception_visits_day on mawatheeq_private.reception_visits(day);
create table if not exists mawatheeq_private.reception_bookings (
 id uuid primary key default gen_random_uuid(),
 advisor_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 day date not null,
 start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 minutes integer not null default 30 check (minutes between 10 and 240),
 client_name text not null check (length(btrim(client_name)) between 1 and 160),
 phone text not null default '' check (length(phone)<=40),
 purpose text not null default '' check (length(purpose)<=400),
 status text not null default 'booked' check (status in ('booked','arrived','done','cancelled','noshow')),
 notes text not null default '' check (length(notes)<=1000),
 revision integer not null default 1,
 created_by uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default now(),
 updated_by uuid references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default now()
);
create index if not exists reception_bookings_day on mawatheeq_private.reception_bookings(day,advisor_id);
alter table mawatheeq_private.reception_visits enable row level security;
alter table mawatheeq_private.reception_bookings enable row level security;
revoke all on mawatheeq_private.reception_visits,mawatheeq_private.reception_bookings from public,anon,authenticated;

-- Whom bookings are made with: the enabled accounts whose jobs include advising or lawyering.
create or replace function mawatheeq_private.reception_advisors() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',coalesce(nullif(a.display_name,''),a.username)) order by coalesce(nullif(a.display_name,''),a.username)),'[]')
 from mawatheeq_private.accounts a join mawatheeq_private.member_access m on m.user_id=a.id
 where a.enabled and (coalesce(m.permissions->'jobRoles','[]'::jsonb) ?| array['counsel','lawyer'] or m.permissions->>'jobRole' in ('counsel','lawyer'))
$$;
create or replace function mawatheeq_private.minute_of(t text) returns integer language sql immutable set search_path='' as $$
 select split_part(t,':',1)::integer*60+split_part(t,':',2)::integer $$;
revoke all on function mawatheeq_private.reception_advisors(),mawatheeq_private.minute_of(text) from public,anon,authenticated;

create or replace function mawatheeq_private.reception_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; desk boolean; edit boolean; v jsonb; d date; d2 date; r_id uuid; rev integer; booking mawatheeq_private.reception_bookings%rowtype;
 visit_row mawatheeq_private.reception_visits%rowtype; v_host uuid; v_name text; v_adv uuid; v_start integer; v_min integer;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>20000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 desk:=mawatheeq_private.has_section(actor,'reception');
 edit:=desk and coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false);
 case p_action
 -- The day at the desk: its visitors, its bookings, and whom bookings and visits are for.
 when 'day' then
  perform mawatheeq_private.require_access(desk);
  d:=coalesce(nullif(p_data->>'date','')::date,(clock_timestamp() at time zone 'Asia/Kuwait')::date);
  return jsonb_build_object('date',d,'canEdit',edit,
   'visits',coalesce((select jsonb_agg(to_jsonb(x)-'created_by'-'updated_by'||jsonb_build_object('host',coalesce(nullif(h.display_name,''),h.username,x.host_name)) order by x.time_in,x.created_at)
     from mawatheeq_private.reception_visits x left join mawatheeq_private.accounts h on h.id=x.host_id where x.day=d),'[]'),
   'bookings',coalesce((select jsonb_agg(to_jsonb(b)-'created_by'-'updated_by'||jsonb_build_object('advisor',coalesce(nullif(a.display_name,''),a.username)) order by b.start_time,a.username)
     from mawatheeq_private.reception_bookings b join mawatheeq_private.accounts a on a.id=b.advisor_id where b.day=d),'[]'),
   'advisors',mawatheeq_private.reception_advisors(),
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',coalesce(nullif(a.display_name,''),a.username)) order by coalesce(nullif(a.display_name,''),a.username))
     from mawatheeq_private.accounts a where a.enabled),'[]'));
 -- An advisor's or lawyer's own bookings, for any account.
 when 'mine' then
  d:=coalesce(nullif(p_data->>'from','')::date,(clock_timestamp() at time zone 'Asia/Kuwait')::date); d2:=coalesce(nullif(p_data->>'to','')::date,d+30);
  if d2-d>92 then d2:=d+92; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'day',b.day,'start_time',b.start_time,'minutes',b.minutes,'client_name',b.client_name,'phone',b.phone,'purpose',b.purpose,'status',b.status) order by b.day,b.start_time)
   from mawatheeq_private.reception_bookings b where b.advisor_id=actor and b.day between d and d2 and b.status<>'cancelled'),'[]');
 when 'save_visit' then
  perform mawatheeq_private.require_access(edit);
  v:=p_data->'visit'; if jsonb_typeof(v)<>'object' then raise exception 'بيانات الزيارة غير صالحة.'; end if;
  v_host:=nullif(v->>'host_id','')::uuid;
  if v_host is not null and not exists(select 1 from mawatheeq_private.accounts where id=v_host) then raise exception 'الموظف غير موجود.'; end if;
  r_id:=nullif(v->>'id','')::uuid;
  if r_id is null or not exists(select 1 from mawatheeq_private.reception_visits where id=r_id) then
   insert into mawatheeq_private.reception_visits(id,day,name,phone,host_id,host_name,purpose,time_in,time_out,notes,booking_id,created_by,updated_by)
    values(coalesce(r_id,gen_random_uuid()),coalesce(nullif(v->>'day','')::date,(clock_timestamp() at time zone 'Asia/Kuwait')::date),btrim(coalesce(v->>'name','')),btrim(coalesce(v->>'phone','')),
     v_host,btrim(coalesce(v->>'host_name','')),btrim(coalesce(v->>'purpose','')),coalesce(v->>'time_in',''),coalesce(v->>'time_out',''),btrim(coalesce(v->>'notes','')),nullif(v->>'booking_id','')::uuid,actor,actor)
    returning * into visit_row;
  else
   rev:=coalesce((v->>'revision')::integer,0);
   update mawatheeq_private.reception_visits set name=btrim(coalesce(v->>'name','')),phone=btrim(coalesce(v->>'phone','')),host_id=v_host,host_name=btrim(coalesce(v->>'host_name','')),
    purpose=btrim(coalesce(v->>'purpose','')),time_in=coalesce(v->>'time_in',''),time_out=coalesce(v->>'time_out',''),notes=btrim(coalesce(v->>'notes','')),
    revision=revision+1,updated_by=actor,updated_at=now()
    where id=r_id and revision=rev returning * into visit_row;
   if visit_row.id is null then raise exception 'عُدّلت هذه الزيارة من جهاز آخر. حدّث الصفحة.' using errcode='PT409'; end if;
  end if;
  return to_jsonb(visit_row)-'created_by'-'updated_by';
 when 'delete_visit' then
  perform mawatheeq_private.require_access(edit);
  delete from mawatheeq_private.reception_visits where id=nullif(p_data->>'id','')::uuid;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'reception_visit_deleted');
  return '{}';
 when 'save_booking' then
  perform mawatheeq_private.require_access(edit);
  v:=p_data->'booking'; if jsonb_typeof(v)<>'object' then raise exception 'بيانات الحجز غير صالحة.'; end if;
  v_adv:=nullif(v->>'advisor_id','')::uuid;
  if v_adv is null or not exists(select 1 from jsonb_array_elements(mawatheeq_private.reception_advisors()) x where x->>'id'=v_adv::text) then raise exception 'اختر المستشار أو المحامي.'; end if;
  if coalesce(v->>'start_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'اختر وقت الموعد.'; end if;
  d:=nullif(v->>'day','')::date; if d is null then raise exception 'اختر يوم الموعد.'; end if;
  v_start:=mawatheeq_private.minute_of(v->>'start_time'); v_min:=coalesce(nullif(v->>'minutes','')::integer,30);
  r_id:=nullif(v->>'id','')::uuid;
  -- One person, one booking at a time.
  select * into booking from mawatheeq_private.reception_bookings b where b.advisor_id=v_adv and b.day=d and b.status in ('booked','arrived') and b.id is distinct from r_id
   and mawatheeq_private.minute_of(b.start_time)<v_start+v_min and v_start<mawatheeq_private.minute_of(b.start_time)+b.minutes limit 1;
  if booking.id is not null then raise exception 'يتعارض مع حجز آخر لنفس المستشار في %: %.',booking.start_time,booking.client_name; end if;
  if r_id is null or not exists(select 1 from mawatheeq_private.reception_bookings where id=r_id) then
   insert into mawatheeq_private.reception_bookings(id,advisor_id,day,start_time,minutes,client_name,phone,purpose,notes,created_by,updated_by)
    values(coalesce(r_id,gen_random_uuid()),v_adv,d,v->>'start_time',v_min,btrim(coalesce(v->>'client_name','')),btrim(coalesce(v->>'phone','')),btrim(coalesce(v->>'purpose','')),btrim(coalesce(v->>'notes','')),actor,actor)
    returning * into booking;
  else
   rev:=coalesce((v->>'revision')::integer,0);
   update mawatheeq_private.reception_bookings set advisor_id=v_adv,day=d,start_time=v->>'start_time',minutes=v_min,client_name=btrim(coalesce(v->>'client_name','')),
    phone=btrim(coalesce(v->>'phone','')),purpose=btrim(coalesce(v->>'purpose','')),notes=btrim(coalesce(v->>'notes','')),revision=revision+1,updated_by=actor,updated_at=now()
    where id=r_id and revision=rev returning * into booking;
   if booking.id is null then raise exception 'عُدّل هذا الحجز من جهاز آخر. حدّث الصفحة.' using errcode='PT409'; end if;
  end if;
  return to_jsonb(booking)-'created_by'-'updated_by';
 -- A booking's progress: the client arrived (written in the day's movements too), the meeting ended, nobody came, cancelled.
 when 'booking_status' then
  perform mawatheeq_private.require_access(edit);
  if coalesce(p_data->>'status','') not in ('booked','arrived','done','cancelled','noshow') then raise exception 'حالة غير صالحة.'; end if;
  update mawatheeq_private.reception_bookings set status=p_data->>'status',revision=revision+1,updated_by=actor,updated_at=now()
   where id=nullif(p_data->>'id','')::uuid returning * into booking;
  if booking.id is null then raise exception 'الحجز غير موجود.'; end if;
  if booking.status='arrived' and not exists(select 1 from mawatheeq_private.reception_visits where booking_id=booking.id) then
   insert into mawatheeq_private.reception_visits(day,name,phone,host_id,purpose,time_in,booking_id,created_by,updated_by)
    values(booking.day,booking.client_name,booking.phone,booking.advisor_id,coalesce(nullif(booking.purpose,''),'موعد محجوز'),
     to_char(clock_timestamp() at time zone 'Asia/Kuwait','HH24:MI'),booking.id,actor,actor);
  end if;
  if booking.status='done' then
   update mawatheeq_private.reception_visits set time_out=to_char(clock_timestamp() at time zone 'Asia/Kuwait','HH24:MI'),revision=revision+1,updated_at=now()
    where booking_id=booking.id and time_out='';
  end if;
  return to_jsonb(booking)-'created_by'-'updated_by';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;
create or replace function public.mawatheeq_reception_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.reception_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.reception_request(text,text,jsonb),public.mawatheeq_reception_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mawatheeq_reception_request(text,text,jsonb) to anon,authenticated;
grant execute on function mawatheeq_private.reception_request(text,text,jsonb) to anon,authenticated;
grant usage on schema mawatheeq_private to anon,authenticated;
notify pgrst,'reload schema';
commit;
