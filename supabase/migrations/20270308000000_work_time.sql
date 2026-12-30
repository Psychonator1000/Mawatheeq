-- «وقت العمل» (owner, 30 December 2026: «a section somewhere that shows how much time a person worked», «for everyone,
-- not just lawyers», «admins too»): how long each person of the office used the app, day by day.
--   * the open app already says it is there once a minute («ping»); it now also says how many seconds it was in front of
--     the person and in use since the last time. Nothing about what was done is kept here, only the time;
--   * a stretch of use is one row, and a pause of up to five minutes stays inside it (the pause itself is not counted);
--   * time spent inside someone else's account by «switch», clients and connection keys are never counted;
--   * read by whoever manages the staff, like «التعديلات» and «الأداء». Days are the office's (Kuwait). Kept two years.
begin;
create table if not exists mawatheeq_private.work_spells(
 id bigint generated always as identity primary key,
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 day date not null,
 started_at timestamptz not null,
 ended_at timestamptz not null,
 seconds integer not null check(seconds>0),
 check(ended_at>started_at)
);
create index if not exists work_spells_user_end on mawatheeq_private.work_spells(user_id,ended_at desc);
create index if not exists work_spells_day on mawatheeq_private.work_spells(day,user_id);
alter table mawatheeq_private.work_spells enable row level security;
revoke all on mawatheeq_private.work_spells from public,anon,authenticated;

-- Whose time is counted: the people of the office.
create or replace function mawatheeq_private.keeps_work_time(p_user uuid) returns boolean
 language sql stable security definer set search_path to '' as $$
 select exists(select 1 from mawatheeq_private.accounts a join public.mawatheeq_members m on m.user_id=a.id where a.id=p_user and a.enabled)
  and not exists(select 1 from mawatheeq_private.connection_keys k where k.account_id=p_user)
  and not exists(select 1 from mawatheeq_private.member_access x where x.user_id=p_user and x.permissions->>'accountKind'='client');
$$;

-- `p_used` seconds of use, ending now. Two open copies say the same minute once: only the time since the last one is added.
create or replace function mawatheeq_private.work_spell_add(p_user uuid,p_used numeric) returns void
 language plpgsql security definer set search_path to '' as $$
declare v_now timestamptz:=clock_timestamp(); v_day date:=(v_now at time zone 'Asia/Kuwait')::date; v_add integer; s mawatheeq_private.work_spells%rowtype;
begin
 v_add:=floor(least(150,greatest(0,coalesce(p_used,0))))::integer;
 if v_add=0 or not mawatheeq_private.keeps_work_time(p_user) then return; end if;
 select * into s from mawatheeq_private.work_spells w where w.user_id=p_user order by w.ended_at desc limit 1 for update;
 if s.id is not null then
  v_add:=least(v_add,floor(extract(epoch from v_now-s.ended_at))::integer);
  if v_add<=0 then return; end if;
  if s.day=v_day and v_now-make_interval(secs=>v_add)-s.ended_at<=interval '5 minutes' then
   update mawatheeq_private.work_spells set ended_at=v_now,seconds=seconds+v_add where id=s.id; return;
  end if;
 end if;
 insert into mawatheeq_private.work_spells(user_id,day,started_at,ended_at,seconds) values(p_user,v_day,v_now-make_interval(secs=>v_add),v_now,v_add);
 if random()<0.005 then delete from mawatheeq_private.work_spells where day<v_day-730; end if;
end $$;

-- The period as the page shows it: each person's seconds a day with the stretches (minutes from midnight), who is on the
-- app now, and the times of the sittings with whoever is on them (no case, no party: the reader may not see that file).
create or replace function mawatheeq_private.work_time(p_from date,p_to date) returns jsonb
 language sql stable security definer set search_path to '' as $$
 select jsonb_build_object(
  'now',to_jsonb(clock_timestamp()),
  'since',(select min(w.day) from mawatheeq_private.work_spells w),
  'staff',coalesce((select jsonb_agg(a.id) from mawatheeq_private.accounts a where mawatheeq_private.keeps_work_time(a.id)),'[]'),
  'seen',coalesce((select jsonb_object_agg(p.user_id,jsonb_build_object('at',p.last_seen,'away',p.away)) from mawatheeq_private.presence p),'{}'),
  'last',coalesce((select jsonb_object_agg(l.user_id,l.at) from (select w.user_id,max(w.ended_at) at from mawatheeq_private.work_spells w group by 1) l),'{}'),
  'days',coalesce((select jsonb_agg(jsonb_build_object('userId',d.user_id,'day',d.day,'seconds',d.seconds,'spells',d.spells) order by d.day,d.user_id) from (
    select w.user_id,w.day,sum(w.seconds) seconds,
     jsonb_agg(jsonb_build_array(greatest(0,floor(extract(epoch from (w.started_at at time zone 'Asia/Kuwait')-w.day::timestamp)/60)),
      least(1440,ceil(extract(epoch from (w.ended_at at time zone 'Asia/Kuwait')-w.day::timestamp)/60))) order by w.started_at) spells
    from mawatheeq_private.work_spells w where w.day between p_from and p_to group by 1,2) d),'[]'),
  'sittings',coalesce((select jsonb_agg(h.x order by h.x->>'day',h.x->>'time') from (
    select distinct on (coalesce(nullif(w.payload->>'caseId',''),w.id::text),w.payload->>'dueDate')
     jsonb_build_object('day',w.payload->>'dueDate','time',coalesce(w.payload->>'dueTime',''),'assigneeId',coalesce(w.payload->>'assigneeId',''),
      'lawyerId',coalesce(w.payload->>'lawyerId',''),'counselId',coalesce(w.payload->>'counselId','')) x
    from mawatheeq_private.work_items w
    where w.payload->>'kind'='hearing' and coalesce(w.payload->>'status','')<>'cancelled' and w.payload->>'dueDate' between p_from::text and p_to::text
    order by coalesce(nullif(w.payload->>'caseId',''),w.id::text),w.payload->>'dueDate',(coalesce(w.payload->>'lawyerId','')<>'') desc,w.id) h),'[]'));
$$;
revoke all on function mawatheeq_private.keeps_work_time(uuid),mawatheeq_private.work_spell_add(uuid,numeric),mawatheeq_private.work_time(date,date) from public,anon,authenticated;

do $$
declare d text; o text;
begin
 d:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position('work_spell_add' in d)=0 then
  o:=$q$or mawatheeq_private.presence.away is distinct from excluded.away;
$q$;
  if position(o in d)=0 then raise exception 'daily_request is not as expected'; end if;
  execute replace(d,o,o||$q$   if jsonb_typeof(p_data->'used')='number' then perform mawatheeq_private.work_spell_add(actor,(p_data->>'used')::numeric); end if;
$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.activity_request(text,text,jsonb)'::regprocedure);
 if position('work_time' in d)=0 then
  o:=$q$ if p_action<>'case_activity' then raise exception$q$;
  if position(o in d)=0 then raise exception 'activity_request is not as expected'; end if;
  execute replace(d,o,$q$ if p_action='work_time' then
  if v_to-v_from>31 then raise exception 'الفترة شهر على الأكثر.'; end if;
  return mawatheeq_private.work_time(v_from,v_to);
 end if;
$q$||o);
 end if;
end $$;
commit;
