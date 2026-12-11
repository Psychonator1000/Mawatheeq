begin;
-- «سجل النشاط» (owner, 11 December 2026: «as the creator of the app and the database, shouldn't I have a clear log of each
-- online, navigation, entry or any report … only me»): one line for each sign-in, sign-out, switch into an account,
-- failed sign-in, section and case opened, print, export and file download, upload or delete, with the address it came
-- from. Read by the owner accounts only, never by an admin. Page and case views are kept 90 days, the rest a year.
create table if not exists mawatheeq_private.activity_log(
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  user_id uuid,
  kind text not null check (kind in ('login','switch','logout','login_failed','section','case','print','export','download','upload','delete')),
  detail jsonb not null default '{}',
  ip text,
  impersonated_by uuid
);
create index if not exists activity_log_time_idx on mawatheeq_private.activity_log(at desc, id desc);
create index if not exists activity_log_user_idx on mawatheeq_private.activity_log(user_id, at desc);
alter table mawatheeq_private.activity_log enable row level security;
revoke all on mawatheeq_private.activity_log from public, anon, authenticated;

/** Adds one line; never the reason a request fails. Now and then clears what is past keeping. */
create or replace function mawatheeq_private.activity_add(p_user uuid, p_kind text, p_detail jsonb default '{}', p_by uuid default null, p_ip text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  begin
    insert into mawatheeq_private.activity_log(user_id, kind, detail, ip, impersonated_by)
    values (p_user, p_kind, coalesce(p_detail, '{}'), left(coalesce(p_ip, mawatheeq_private.client_ip()), 60), p_by);
    if random() < 0.002 then
      delete from mawatheeq_private.activity_log
      where at < clock_timestamp() - interval '1 year' or (kind in ('section', 'case') and at < clock_timestamp() - interval '90 days');
    end if;
  exception when others then null;
  end;
end $$;

-- Signing in (by password or passkey) and an owner opening an account by «switch» both start a session.
create or replace function mawatheeq_private.activity_session_started() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform mawatheeq_private.activity_add(new.user_id, case when new.impersonated_by is null then 'login' else 'switch' end, '{}', new.impersonated_by);
  return new;
end $$;
drop trigger if exists activity_session_started on mawatheeq_private.sessions;
create trigger activity_session_started after insert on mawatheeq_private.sessions
  for each row execute function mawatheeq_private.activity_session_started();

-- A wrong password counts a failure on the account (and locks it at the eighth).
create or replace function mawatheeq_private.activity_login_failed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.failures > coalesce(old.failures, 0) or (new.locked_until is not null and new.locked_until is distinct from old.locked_until) then
    perform mawatheeq_private.activity_add(new.id, 'login_failed',
      case when new.locked_until is not null and new.locked_until is distinct from old.locked_until then '{"locked":true}'::jsonb else '{}'::jsonb end);
  end if;
  return new;
end $$;
drop trigger if exists activity_login_failed on mawatheeq_private.accounts;
create trigger activity_login_failed after update of failures, locked_until on mawatheeq_private.accounts
  for each row execute function mawatheeq_private.activity_login_failed();

-- A username no account has: every try is counted per username before the password is looked at.
create or replace function mawatheeq_private.activity_unknown_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from mawatheeq_private.accounts a where a.username = new.username) then
    perform mawatheeq_private.activity_add(null, 'login_failed', jsonb_build_object('username', left(new.username, 100)));
  end if;
  return new;
end $$;
drop trigger if exists activity_unknown_user on mawatheeq_private.login_attempts;
create trigger activity_unknown_user after insert or update on mawatheeq_private.login_attempts
  for each row execute function mawatheeq_private.activity_unknown_user();

-- Signing out.
do $$
declare d text := pg_get_functiondef('mawatheeq_private.local_request_impl(text,text,jsonb)'::regprocedure);
  old text := $q$if p_action='logout' then delete from mawatheeq_private.sessions where token_hash=v_hash;$q$;
  new text := $q$if p_action='logout' then perform mawatheeq_private.activity_add(a.id,'logout','{}',(select s.impersonated_by from mawatheeq_private.sessions s where s.token_hash=v_hash)); delete from mawatheeq_private.sessions where token_hash=v_hash;$q$;
begin
  if position(new in d) > 0 then return; end if;
  if position(old in d) = 0 then raise exception 'activity log: sign-out not found'; end if;
  execute replace(d, old, new);
end $$;

/** The owner accounts, in their own session (never an account opened by «switch»). */
create or replace function mawatheeq_private.activity_owner(p_token text, actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mawatheeq_members m where m.user_id = actor and m.role = 'owner')
    and not exists (select 1 from mawatheeq_private.sessions s where s.token_hash = extensions.digest(p_token, 'sha256') and s.impersonated_by is not null);
$$;

create or replace function mawatheeq_private.activity_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; v_from date; v_to date; v_who uuid; v_offset integer; v_case text; result jsonb; v_by uuid; e jsonb; v_kind text; v_kinds text[];
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>(case when p_action='log' then 20000 else 2000 end) then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 -- What the app reports as it is used: sections and cases opened, prints and exports. Anyone signed in.
 if p_action='log' then
  if jsonb_typeof(p_data->'events')<>'array' or jsonb_array_length(p_data->'events')>50 then raise exception 'الطلب غير صالح.'; end if;
  select s.impersonated_by into v_by from mawatheeq_private.sessions s where s.token_hash=extensions.digest(p_token,'sha256');
  for e in select value from jsonb_array_elements(p_data->'events') loop
   continue when jsonb_typeof(e)<>'object' or coalesce(e->>'kind','') not in ('section','case','print','export');
   if e->>'kind'='case' then
    continue when not exists(select 1 from public.mawatheeq_cases c where c.id=left(coalesce(e->>'caseId',''),100));
    perform mawatheeq_private.activity_add(actor,'case',jsonb_build_object('caseId',left(e->>'caseId',100)),v_by);
   else
    perform mawatheeq_private.activity_add(actor,e->>'kind',jsonb_strip_nulls(jsonb_build_object('section',left(e->>'section',80),'title',left(e->>'title',200))),v_by);
   end if;
  end loop;
  return '{}'::jsonb;
 end if;
 if coalesce(p_data->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_data->>'to','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'اختر الفترة.'; end if;
 v_from:=(p_data->>'from')::date; v_to:=(p_data->>'to')::date;
 if v_to<v_from or v_to-v_from>366 then raise exception 'الفترة سنة على الأكثر.'; end if;
 v_who:=nullif(p_data->>'actorId','')::uuid;
 v_case:=nullif(btrim(coalesce(p_data->>'caseId','')),'');
 v_offset:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),100000));
 -- «سجل النشاط»: the owner accounts only.
 if p_action='log_read' then
  if not mawatheeq_private.activity_owner(p_token,actor) then raise exception 'سجل النشاط لمالك المكتب وحده.' using errcode='42501'; end if;
  v_kinds:=case p_data->>'kind' when 'sign' then array['login','switch','logout','login_failed'] when 'browse' then array['section','case']
   when 'files' then array['download','upload','delete'] when 'out' then array['print','export'] else null end;
  with picked as (
   select x.* from mawatheeq_private.activity_log x
   where x.at>=(v_from::timestamp at time zone 'Asia/Kuwait') and x.at<((v_to+1)::timestamp at time zone 'Asia/Kuwait')
     and (v_who is null or x.user_id=v_who) and (v_kinds is null or x.kind=any(v_kinds)) and (v_case is null or x.detail->>'caseId'=v_case)
  ), people as (
   select p.user_id,
    count(*) filter (where p.kind in ('login','switch')) logins,
    count(*) filter (where p.kind='login_failed') failed,
    count(*) filter (where p.kind in ('login','switch') and p.ip is not null and not exists(select 1 from mawatheeq_private.offices o where o.ip=p.ip)) outside,
    count(distinct p.detail->>'caseId') filter (where p.kind='case') cases,
    count(*) filter (where p.kind='download') downloads,
    count(*) filter (where p.kind in ('print','export')) outs,
    max(p.at) last_at
   from picked p group by p.user_id
  ), page as (
   select p.* from picked p order by p.at desc,p.id desc limit 100 offset v_offset
  )
  select jsonb_build_object(
   'people',coalesce((select jsonb_agg(jsonb_build_object('userId',pe.user_id,'name',coalesce(nullif(a.display_name,''),a.username,'اسم مستخدم غير موجود'),
     'logins',pe.logins,'failed',pe.failed,'outside',pe.outside,'cases',pe.cases,'downloads',pe.downloads,'outs',pe.outs,'lastAt',pe.last_at) order by pe.last_at desc)
    from people pe left join mawatheeq_private.accounts a on a.id=pe.user_id),'[]'),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'at',g.at,'kind',g.kind,'userId',g.user_id,
     'name',coalesce(nullif(a.display_name,''),a.username,''),'by',coalesce(nullif(b.display_name,''),b.username),
     'detail',g.detail||case when g.detail ? 'caseId' then jsonb_build_object('case',mawatheeq_private.paper_case_label(g.detail->>'caseId')) else '{}'::jsonb end,
     'ip',g.ip,'office',(select o.name from mawatheeq_private.offices o where o.ip=g.ip order by o.name limit 1)) order by g.at desc,g.id desc)
    from page g left join mawatheeq_private.accounts a on a.id=g.user_id left join mawatheeq_private.accounts b on b.id=g.impersonated_by),'[]'),
   'online',coalesce((select jsonb_agg(jsonb_build_object('userId',pr.user_id,'name',coalesce(nullif(a.display_name,''),a.username),'lastSeen',pr.last_seen,'away',coalesce(pr.away,false))
     order by coalesce(nullif(a.display_name,''),a.username))
    from mawatheeq_private.presence pr join mawatheeq_private.accounts a on a.id=pr.user_id where pr.last_seen>clock_timestamp()-interval '210 seconds'),'[]'),
   'total',(select count(*) from picked)) into result;
  return result;
 end if;
 -- The owner holds every power, «staff» among them.
 if not (mawatheeq_private.admin_powers(actor) ? 'staff') then
  raise exception 'نشاط الموظفين متاح لمسؤول المكتب ومن يدير الموظفين.' using errcode='42501'; end if;
 if p_action<>'case_activity' then raise exception 'إجراء غير معروف.'; end if;
 with picked as (
  select x.* from mawatheeq_private.case_changes x
  where x.created_at>=(v_from::timestamp at time zone 'Asia/Kuwait') and x.created_at<((v_to+1)::timestamp at time zone 'Asia/Kuwait')
    and (v_who is null or x.actor_id=v_who) and (v_case is null or x.case_id=v_case)
 ), people as (
  select p.actor_id, count(*) filter (where p.before_payload is null) created, count(*) filter (where p.before_payload is not null) changed,
   count(distinct p.case_id) cases, max(p.created_at) last_at
  from picked p group by p.actor_id
 ), page as (
  select p.* from picked p order by p.created_at desc,p.id desc limit 100 offset v_offset
 )
 select jsonb_build_object(
  'people',coalesce((select jsonb_agg(jsonb_build_object('actorId',pe.actor_id,'name',coalesce(nullif(a.display_name,''),a.username,'تحديث بيانات'),
    'created',pe.created,'changed',pe.changed,'cases',pe.cases,'lastAt',pe.last_at) order by pe.created+pe.changed desc)
   from people pe left join mawatheeq_private.accounts a on a.id=pe.actor_id),'[]'),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'caseId',g.case_id,'revision',g.revision,'created',g.before_payload is null,
    'actorId',g.actor_id,'actor',coalesce(nullif(a.display_name,''),a.username,'تحديث بيانات'),'createdAt',g.created_at,
    'code',g.after_payload->>'code','autoNumber',g.after_payload->>'autoNumber','client',coalesce(nullif(g.after_payload->>'clientEntityName',''),g.after_payload->>'client'),
    'opponent',g.after_payload->>'opponent','archived',coalesce((g.after_payload->>'archived')::boolean,false),
    'fields',case when g.before_payload is null then '[]'::jsonb else coalesce((select jsonb_agg(k.key order by k.key) from jsonb_each(g.after_payload) k
      where k.key not in ('revision','updatedAt','updatedBy') and k.value is distinct from g.before_payload->k.key),'[]'::jsonb)
      || coalesce((select jsonb_agg(b.key order by b.key) from jsonb_each(g.before_payload) b where not g.after_payload ? b.key),'[]'::jsonb) end)
    order by g.created_at desc,g.id desc)
   from page g left join mawatheeq_private.accounts a on a.id=g.actor_id),'[]'),
  'total',(select count(*) from picked)) into result;
 return result;
end $$;

/**
 * Files moved through the file server (downloads, uploads, deletes), told by the server after the database allowed them,
 * with the visitor's address it saw. The server only: never the app's own key.
 */
create or replace function mawatheeq_private.activity_service(p_token text, p_kind text, p_detail jsonb, p_ip text) returns void
language plpgsql security definer set search_path = '' as $$
declare s mawatheeq_private.sessions%rowtype;
begin
  if p_kind not in ('download', 'upload', 'delete') or p_token !~ '^[a-f0-9]{64}$' then return; end if;
  select * into s from mawatheeq_private.sessions where token_hash = extensions.digest(p_token, 'sha256') and expires_at > clock_timestamp();
  if s.user_id is null then return; end if;
  perform mawatheeq_private.activity_add(s.user_id, p_kind,
    jsonb_strip_nulls(jsonb_build_object('area', left(p_detail->>'area', 20), 'name', left(p_detail->>'name', 200), 'caseId', left(p_detail->>'caseId', 100))),
    s.impersonated_by, nullif(left(coalesce(p_ip, ''), 60), ''));
end $$;
create or replace function public.mawatheeq_activity_service(p_token text, p_kind text, p_detail jsonb, p_ip text) returns void
language sql volatile security invoker set search_path = '' as $$ select mawatheeq_private.activity_service(p_token, p_kind, p_detail, p_ip) $$;
revoke all on function mawatheeq_private.activity_service(text, text, jsonb, text), public.mawatheeq_activity_service(text, text, jsonb, text) from public, anon, authenticated;
grant execute on function mawatheeq_private.activity_service(text, text, jsonb, text), public.mawatheeq_activity_service(text, text, jsonb, text) to service_role;
revoke all on function mawatheeq_private.activity_add(uuid, text, jsonb, uuid, text), mawatheeq_private.activity_owner(text, uuid) from public, anon, authenticated;
notify pgrst,'reload schema';
commit;
