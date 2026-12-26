begin;
-- A lead may have to confirm the reports of the people under him before their lines reach the cases (owner, 26 December
-- 2026: «she has to confirm them before going to sittings»). Switched on for each lead from «فريق المكتب»; everyone else's
-- reports reach the cases on sending, as before. While a report waits, nothing of it is in a case or a roll; confirming it
-- writes its lines under the name of whoever wrote the report. A lead may also return it with a word on what to change.
-- Safe to run again.
create table if not exists mawatheeq_private.report_confirmers (
 user_id uuid primary key references mawatheeq_private.accounts(id) on delete cascade, updated_by uuid, updated_at timestamptz not null default now());
alter table mawatheeq_private.report_confirmers enable row level security;
revoke all on mawatheeq_private.report_confirmers from public,anon,authenticated;
-- «confirm_state»: nothing when no confirmation was needed; else waiting, confirmed or returned.
alter table mawatheeq_private.daily_reports add column if not exists confirm_state text check (confirm_state in ('waiting','confirmed','returned')),
 add column if not exists confirm_by uuid, add column if not exists confirm_at timestamptz, add column if not exists return_note text;
create index if not exists daily_reports_waiting_idx on mawatheeq_private.daily_reports(user_id) where confirm_state in ('waiting','returned');

-- Who confirms this person's reports: the nearest one above him who confirms his team's, else someone he also answers to.
create or replace function mawatheeq_private.report_approver(p_user uuid) returns uuid language plpgsql stable set search_path='' as $$
declare v uuid:=p_user; n integer:=0;
begin
 if not exists(select 1 from mawatheeq_private.report_confirmers) then return null; end if;
 loop
  v:=mawatheeq_private.team_lead(v); n:=n+1; exit when v is null or n>40;
  if v<>p_user and exists(select 1 from mawatheeq_private.report_confirmers c join mawatheeq_private.accounts a on a.id=c.user_id and a.enabled where c.user_id=v) then return v; end if;
 end loop;
 return (select b.manager_id from mawatheeq_private.team_bosses b join mawatheeq_private.report_confirmers c on c.user_id=b.manager_id
  join mawatheeq_private.accounts a on a.id=b.manager_id and a.enabled where b.user_id=p_user and b.manager_id<>p_user order by b.created_at limit 1);
end $$;

-- The lines of a report still to be written into a case (as report_to_cases picks them), with the case each is about.
create or replace function mawatheeq_private.report_unwritten(p_payload jsonb) returns table(part text,line jsonb) language sql stable set search_path='' as $$
 select p.part,l.value from (values('hearings'),('admin')) p(part)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(p_payload->p.part)='array' then p_payload->p.part else '[]'::jsonb end) l
  join public.mawatheeq_cases c on c.id=l.value->>'caseId' and not coalesce(c.archived,false)
 where jsonb_typeof(l.value)='object' and coalesce(l.value->>'logged','')=''
  and case p.part when 'hearings' then coalesce(l.value->>'key','')='' else btrim(concat(l.value->>'text',l.value->>'result'))<>'' end $$;

-- The marks of lines already written, kept on a copy that was open while the lead confirmed: the same case in the same
-- part, said in the same words or standing in the same place.
create or replace function mawatheeq_private.report_marks(p_new jsonb,p_old jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare part text; i integer; l jsonb; lines jsonb; mark text; v_out jsonb:=p_new;
begin
 foreach part in array array['hearings','admin'] loop
  continue when jsonb_typeof(p_new->part) is distinct from 'array' or jsonb_typeof(p_old->part) is distinct from 'array';
  lines:=p_new->part;
  for i in 0..jsonb_array_length(lines)-1 loop
   l:=lines->i;
   continue when jsonb_typeof(l) is distinct from 'object' or coalesce(l->>'caseId','')='' or coalesce(l->>'logged','')<>'' or coalesce(l->>'key','')<>'';
   select o.x->>'logged' into mark from jsonb_array_elements(p_old->part) with ordinality o(x,n)
    where o.x->>'caseId'=l->>'caseId' and coalesce(o.x->>'logged','')<>''
     and (part='hearings' or o.n=i+1 or btrim(coalesce(o.x->>'text',''))=btrim(coalesce(l->>'text','')))
     and not exists(select 1 from jsonb_array_elements(lines) t where t->>'logged'=o.x->>'logged' and o.x->>'logged'<>'exists')
    order by (o.n=i+1) desc,o.n limit 1;
   if mark is not null then lines:=jsonb_set(lines,array[i::text,'logged'],to_jsonb(mark)); end if;
  end loop;
  v_out:=jsonb_set(v_out,array[part],lines);
 end loop;
 return v_out;
end $$;

-- Where a report stands once saved: sent, it waits; confirmed, it stays so until it names a case line not written yet;
-- returned, it stays so until it is sent again.
create or replace function mawatheeq_private.report_state(p_old text,p_submit boolean,p_payload jsonb) returns text language sql stable set search_path='' as $$
 select case when p_old='waiting' then 'waiting' when p_old='returned' and not p_submit then 'returned'
  when exists(select 1 from mawatheeq_private.report_unwritten(p_payload)) then 'waiting'
  when p_old='confirmed' then 'confirmed' when p_submit then 'waiting' else p_old end $$;

-- The reports waiting for this person. When nobody confirms for their writer any more (the switch turned off, someone
-- moved), they wait with the nearest one above him, and with the office's managers when there is none: never with nobody.
create or replace function mawatheeq_private.reports_waiting(actor uuid,p_reviewer boolean) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('userId',r.user_id,'username',a.username,'displayName',coalesce(a.display_name,''),'date',r.report_date,'submittedAt',r.submitted_at,
   'hearings',(select count(*) from mawatheeq_private.report_unwritten(r.payload) u where u.part='hearings'),
   'admin',(select count(*) from mawatheeq_private.report_unwritten(r.payload) u where u.part='admin'),
   'next',(select min(u.line->>'nextDate') from mawatheeq_private.report_unwritten(r.payload) u where u.part='hearings' and u.line->>'nextDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) order by r.report_date,a.username),'[]')
 from mawatheeq_private.daily_reports r join mawatheeq_private.accounts a on a.id=r.user_id
  cross join lateral (select coalesce(mawatheeq_private.report_approver(r.user_id),(select l.id from mawatheeq_private.accounts l where l.id=mawatheeq_private.team_lead(r.user_id) and l.enabled)) lead) x
 where r.confirm_state='waiting' and r.user_id<>actor and (x.lead=actor or (x.lead is null and p_reviewer)) $$;

create or replace function mawatheeq_private.daily_row(r mawatheeq_private.daily_reports) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('userId',r.user_id,'username',a.username,'displayName',coalesce(a.display_name,''),'date',r.report_date,
  'payload',r.payload,'submittedAt',r.submitted_at,'updatedAt',r.updated_at,'revision',r.revision)
  ||case when r.confirm_state is null then '{}'::jsonb else jsonb_build_object('confirm',r.confirm_state,'confirmAt',r.confirm_at,
   'confirmBy',coalesce((select coalesce(nullif(b.display_name,''),b.username) from mawatheeq_private.accounts b where b.id=r.confirm_by),''),'returnNote',coalesce(r.return_note,'')) end
 from mawatheeq_private.accounts a where a.id=r.user_id;
$$;

-- Patched where it stands (its latest definition is the database's own).
do $do$
declare d text:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure); pair text[];
begin
 if position('report_approver' in d)=0 then
  foreach pair slice 1 in array array[
   -- Saving: held for the lead who confirms, or written into the cases as before.
   [$q$   p_data:=jsonb_set(p_data,'{payload}',mawatheeq_private.report_to_cases(actor,v_date,p_data->'payload'));
  end if;$q$,
    $q$   v_manager:=mawatheeq_private.report_approver(actor);
   if v_manager is null then
    p_data:=jsonb_set(p_data,'{payload}',mawatheeq_private.report_to_cases(actor,v_date,p_data->'payload'));
   else
    select * into r from mawatheeq_private.daily_reports where user_id=actor and report_date=v_date for update;
    p_data:=jsonb_set(p_data,'{payload}',mawatheeq_private.report_marks(p_data->'payload',r.payload));
    v_name:=mawatheeq_private.report_state(r.confirm_state,coalesce((p_data->>'submit')::boolean,false),p_data->'payload');
   end if;
  end if;$q$],
   [$q$insert into mawatheeq_private.daily_reports(user_id,report_date,payload,submitted_at)
   values(actor,v_date,p_data->'payload',case when coalesce((p_data->>'submit')::boolean,false) then clock_timestamp() end) returning * into r;$q$,
    $q$insert into mawatheeq_private.daily_reports(user_id,report_date,payload,submitted_at,confirm_state)
   values(actor,v_date,p_data->'payload',case when coalesce((p_data->>'submit')::boolean,false) then clock_timestamp() end,v_name) returning * into r;$q$],
   [$q$submitted_at=case when coalesce((p_data->>'submit')::boolean,false) then clock_timestamp() else submitted_at end
   where user_id=actor and report_date=v_date returning * into r;$q$,
    $q$submitted_at=case when coalesce((p_data->>'submit')::boolean,false) then clock_timestamp() else submitted_at end,
    confirm_state=v_name,confirm_by=case when v_name=confirm_state and v_name<>'waiting' then confirm_by end,
    confirm_at=case when v_name=confirm_state and v_name<>'waiting' then confirm_at end,return_note=case when v_name='returned' then return_note end
   where user_id=actor and report_date=v_date returning * into r;$q$],
   -- Reading: what waits for this person, whatever the day.
   [$q$  return jsonb_build_object(
   'reports',$q$,$q$  return jsonb_build_object('waiting',mawatheeq_private.reports_waiting(actor,reviewer),
   'reports',$q$],
   [$q$return result||jsonb_build_object('all',reviewer,$q$,
    $q$return result||jsonb_build_object('approver',(select jsonb_build_object('id',b.id,'name',coalesce(nullif(b.display_name,''),b.username)) from mawatheeq_private.accounts b where b.id=mawatheeq_private.report_approver(actor)),'all',reviewer,$q$],
   [$q$ elsif p_action='ping' then$q$,
    $q$ elsif p_action in ('confirm','return') then
  -- Confirmed or returned by anyone the writer is under, or by whoever reads every report; never by the writer.
  v_user:=nullif(p_data->>'userId','')::uuid;
  perform mawatheeq_private.require_access(coalesce(v_user<>actor and (reviewer or v_user in (select b.user_id from mawatheeq_private.team_below(actor) b)),false));
  -- The cases first, then the report: the same order as a save, so the two never wait for each other.
  perform pg_advisory_xact_lock(hashtext('mawatheeq-case-writes'));
  select * into r from mawatheeq_private.daily_reports where user_id=v_user and report_date=v_date for update;
  if r.user_id is null or r.submitted_at is null then raise exception 'لم يُرسل هذا التقرير بعد.'; end if;
  if r.revision is distinct from (p_data->>'revision')::integer then
   raise exception 'تغيّر التقرير منذ فتحته. اقرأه من جديد ثم اعتمده.' using errcode='40001';
  end if;
  if p_action='return' then
   v_name:=btrim(coalesce(p_data->>'note',''));
   if r.confirm_state is distinct from 'waiting' then raise exception 'هذا التقرير لا ينتظر الاعتماد.'; end if;
   if length(v_name) not between 1 and 500 then raise exception 'اكتب ما المطلوب تعديله (حتى 500 حرف).'; end if;
   update mawatheeq_private.daily_reports set confirm_state='returned',confirm_by=actor,confirm_at=clock_timestamp(),return_note=v_name where user_id=v_user and report_date=v_date returning * into r;
   return mawatheeq_private.daily_row(r);
  end if;
  if r.confirm_state is null then raise exception 'هذا التقرير لا ينتظر الاعتماد.'; end if;
  -- The revision stays, so a copy the writer has open is not refused; its marks are put back when he saves (report_marks).
  update mawatheeq_private.daily_reports set payload=mawatheeq_private.report_to_cases(v_user,v_date,r.payload),confirm_state='confirmed',confirm_by=actor,confirm_at=clock_timestamp(),return_note=null
   where user_id=v_user and report_date=v_date returning * into r;
  return mawatheeq_private.daily_row(r)||jsonb_build_object('unwritten',(select count(*) from mawatheeq_private.report_unwritten(r.payload)));

 elsif p_action='set_confirmer' then
  perform mawatheeq_private.require_access(manager);
  v_user:=nullif(p_data->>'userId','')::uuid;
  if v_user is null or not exists(select 1 from mawatheeq_private.accounts where id=v_user) then raise exception 'الحساب غير موجود.'; end if;
  if coalesce((p_data->>'on')::boolean,false) then
   insert into mawatheeq_private.report_confirmers(user_id,updated_by) values(v_user,actor) on conflict (user_id) do nothing;
  else delete from mawatheeq_private.report_confirmers where user_id=v_user; end if;
  return mawatheeq_private.team_chart();

 elsif p_action='ping' then$q$],
   -- Once a minute the open app hears what waits for this person, and which of his own reports came back.
   [$q$  return '{}'::jsonb;$q$,
    $q$  return jsonb_build_object('waiting',case when exists(select 1 from mawatheeq_private.daily_reports x where x.confirm_state='waiting') then jsonb_array_length(mawatheeq_private.reports_waiting(actor,reviewer)) else 0 end,
   'returned',(select coalesce(jsonb_agg(x.report_date order by x.report_date),'[]') from mawatheeq_private.daily_reports x where x.user_id=actor and x.confirm_state='returned'));$q$]
  ] loop
   if (length(d)-length(replace(d,pair[1],'')))/length(pair[1])<>1 then raise exception 'daily_request is not as expected: %',left(pair[1],80); end if;
   d:=replace(d,pair[1],pair[2]);
  end loop;
  execute d;
 end if;
 d:=pg_get_functiondef('mawatheeq_private.team_chart()'::regprocedure);
 if position('report_confirmers' in d)=0 then
  if position($q$  'now',to_jsonb(clock_timestamp()))$q$ in d)=0 then raise exception 'team_chart is not as expected'; end if;
  execute replace(d,$q$  'now',to_jsonb(clock_timestamp()))$q$,$q$  'confirmers',(select coalesce(jsonb_agg(c.user_id),'[]') from mawatheeq_private.report_confirmers c),
  'now',to_jsonb(clock_timestamp()))$q$);
 end if;
end $do$;
revoke all on function mawatheeq_private.report_approver(uuid),mawatheeq_private.report_unwritten(jsonb),mawatheeq_private.report_marks(jsonb,jsonb),
 mawatheeq_private.report_state(text,boolean,jsonb),mawatheeq_private.reports_waiting(uuid,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
