-- Full access only from the office (owner, 10 December 2026): «each employee registers his pc in the app so that if the
-- same employee tries to open the app from a different device he sees limited information», «anything outside of office
-- ip is limited. that includes phones. unless admin of course», «existing employees register from office automatically».
--
-- A device is a browser holding a random key (kept in the browser, its hash here). An employee's first computer seen at
-- an office becomes his main device by itself; any other device stays «other» until an admin makes it the main one (the
-- old one is retired). A request has full access when it comes from the employee's main device AND from an office's
-- internet address; otherwise the account's «away» permissions apply: the sections chosen for outside the office, never
-- more than the account's own, and no admin powers. The owner and admins (the staff or settings power) are never limited.
-- An office's address is followed from the office computer program (a file bridge) that runs there, or typed by an admin.
-- The limit is enforced once the owner turns it on (device_settings.enforce): devices register from the first day.
begin;

create table if not exists mawatheeq_private.offices (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  ip text check (ip is null or length(ip) <= 60),
  bridge_id uuid references mawatheeq_private.file_bridges(id) on delete set null,
  ip_seen timestamptz,
  created_by uuid references mawatheeq_private.accounts(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists mawatheeq_private.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
  key_hash bytea not null,
  label text not null default '',
  mobile boolean not null default false,
  status text not null default 'other' check (status in ('main', 'other', 'retired')),
  ip text,
  first_ip text,
  requested_at timestamptz,
  approved_by uuid references mawatheeq_private.accounts(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (user_id, key_hash)
);
create index if not exists devices_user_idx on mawatheeq_private.devices(user_id);
create table if not exists mawatheeq_private.device_settings (
  id boolean primary key default true check (id),
  enforce boolean not null default false,
  updated_by uuid references mawatheeq_private.accounts(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into mawatheeq_private.device_settings(id) values (true) on conflict do nothing;
alter table mawatheeq_private.member_access add column if not exists away jsonb;
alter table mawatheeq_private.sessions add column if not exists device_id uuid references mawatheeq_private.devices(id) on delete set null;
alter table mawatheeq_private.sessions add column if not exists away boolean not null default true;
alter table mawatheeq_private.sessions add column if not exists ip text;
alter table mawatheeq_private.offices enable row level security;
alter table mawatheeq_private.devices enable row level security;
alter table mawatheeq_private.device_settings enable row level security;
revoke all on mawatheeq_private.offices, mawatheeq_private.devices, mawatheeq_private.device_settings from public, anon, authenticated;

-- The Kuwait office follows its office computer program, the oldest one still connected.
insert into mawatheeq_private.offices(name, bridge_id)
select 'مكتب الكويت', b.id from mawatheeq_private.file_bridges b
where b.revoked_at is null and not exists (select 1 from mawatheeq_private.offices)
order by (b.name like '%الكويت%') desc, b.created_at limit 1;

-- The caller's internet address, from the request as it reached the server. Requests relayed by the server's own
-- functions (service role) carry no visitor's address: those keep what the session last had.
create or replace function mawatheeq_private.client_ip() returns text
language sql stable set search_path = '' as $$
  select nullif(btrim(coalesce(h->>'cf-connecting-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), h->>'x-real-ip', '')), '')
  from (select nullif(current_setting('request.headers', true), '')::jsonb h) x
  where coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', 'anon') <> 'service_role';
$$;

/** The owner and admins with the staff or settings power: full access anywhere. */
create or replace function mawatheeq_private.full_anywhere(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mawatheeq_members where user_id = p_user and role = 'owner')
    or coalesce(mawatheeq_private.admin_powers(p_user), '[]'::jsonb) ?| array['staff', 'settings'];
$$;

create or replace function mawatheeq_private.device_trusted(p_user uuid, p_device uuid, p_impersonated boolean, p_ip text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_impersonated or mawatheeq_private.full_anywhere(p_user)
    or (p_ip is not null
      and exists (select 1 from mawatheeq_private.devices d where d.id = p_device and d.user_id = p_user and d.status = 'main')
      and exists (select 1 from mawatheeq_private.offices o where o.ip = p_ip));
$$;

/**
 * What an account may do away from its main device at an office (owner, 10 December 2026: «as detailed as the original
 * permission screen»): a whole set of permissions of its own, chosen on the same screen, never with admin powers and
 * always of the account's own kind. None chosen: nothing.
 */
create or replace function mawatheeq_private.away_access(p_user uuid, base jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when aw is null or jsonb_typeof(aw) <> 'object' then
      base || jsonb_build_object('sections', '[]'::jsonb, 'caseScope', 'selected', 'caseIds', '[]'::jsonb, 'lawyerNames', '[]'::jsonb,
        'canEdit', false, 'canExport', false, 'adminPowers', '[]'::jsonb, 'away', true)
    else (aw - 'accountKind' - 'clientEntityIds' - 'revision')
      || jsonb_build_object('adminPowers', '[]'::jsonb, 'away', true, 'revision', coalesce(base->'revision', '0'::jsonb))
      || jsonb_strip_nulls(jsonb_build_object('accountKind', base->'accountKind', 'clientEntityIds', base->'clientEntityIds')) end
  from (select (select m.away from mawatheeq_private.member_access m where m.user_id = p_user) aw) y;
$$;

-- Every permission check reads access_for: the limit applies to the person making the request, never to colleagues
-- whose access the request looks at.
create or replace function mawatheeq_private.access_for(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
 select case when p_user::text = coalesce(current_setting('mawatheeq.away_user', true), '')
   then mawatheeq_private.away_access(p_user, base) else base end
 from (select case when exists(select 1 from mawatheeq_private.work_handovers h where h.to_user=p_user and h.status='active'
   and h.starts<=mawatheeq_private.kuwait_today() and (h.ends is null or h.ends>=mawatheeq_private.kuwait_today()))
  then mawatheeq_private.handover_access(p_user) else mawatheeq_private.access_own(p_user) end base) x;
$$;

/** Works out whether the session is at the office on its main device, keeps it with the session and marks the request. */
create or replace function mawatheeq_private.device_mark(p_token text, actor uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s mawatheeq_private.sessions%rowtype; v_ip text; v_away boolean;
begin
  select * into s from mawatheeq_private.sessions where token_hash = extensions.digest(p_token, 'sha256');
  v_ip := mawatheeq_private.client_ip();
  if v_ip is not null then
    v_away := not mawatheeq_private.device_trusted(actor, s.device_id, s.impersonated_by is not null, v_ip);
    -- Kept for later requests; never a reason to fail this one (a read-only caller cannot write).
    if s.away is distinct from v_away or s.ip is distinct from v_ip
      or (s.device_id is not null and exists (select 1 from mawatheeq_private.devices d where d.id = s.device_id
        and (d.ip is distinct from v_ip or d.last_seen < clock_timestamp() - interval '10 minutes'))) then
      begin
        update mawatheeq_private.sessions set away = v_away, ip = v_ip where token_hash = s.token_hash and (away is distinct from v_away or ip is distinct from v_ip);
        update mawatheeq_private.devices set ip = v_ip, last_seen = clock_timestamp()
        where id = s.device_id and (ip is distinct from v_ip or last_seen < clock_timestamp() - interval '10 minutes');
      exception when others then null;
      end;
    end if;
  else
    v_away := coalesce(s.away, true) and not mawatheeq_private.device_trusted(actor, s.device_id, s.impersonated_by is not null, s.ip);
  end if;
  perform set_config('mawatheeq.away_user',
    case when v_away and coalesce((select enforce from mawatheeq_private.device_settings where id), false) then actor::text else '' end, true);
  return v_away;
end $$;

create or replace function mawatheeq_private.authorize(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
  -- Serialize permission changes against in-flight data requests for this account.
  select a.id into actor from mawatheeq_private.accounts a join mawatheeq_private.sessions s on s.user_id=a.id
    where s.token_hash=extensions.digest(p_token,'sha256') and s.expires_at>clock_timestamp() and a.enabled for share of a;
  if actor is null then raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
  -- Recheck after acquiring the lock: a permission update may have revoked it.
  perform mawatheeq_private.local_request_impl(p_token,'rules','{}');
  perform mawatheeq_private.device_mark(p_token, actor);
  return actor;
end $$;

-- The office computer program keeps its office's address current.
create or replace function mawatheeq_private.office_seen(p_bridge uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_ip text := mawatheeq_private.client_ip();
begin
  if v_ip is null then return; end if;
  update mawatheeq_private.offices set ip = v_ip, ip_seen = clock_timestamp()
  where bridge_id = p_bridge and (ip is distinct from v_ip or ip_seen is null or ip_seen < clock_timestamp() - interval '10 minutes');
end $$;
do $$
declare def text; marker text := 'roots end where id=b.id;';
begin
  def := pg_get_functiondef('mawatheeq_private.files_bridge(text,text,jsonb)'::regprocedure);
  if position('office_seen' in def) > 0 then return; end if;
  if position(marker in def) = 0 then raise exception 'files_bridge changed: office_seen not added'; end if;
  execute replace(def, marker, marker || E'\n perform mawatheeq_private.office_seen(b.id);');
end $$;

create or replace function mawatheeq_private.device_json(d mawatheeq_private.devices) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'userId', d.user_id, 'label', d.label, 'mobile', d.mobile, 'status', d.status, 'ip', d.ip,
    'firstIp', d.first_ip, 'office', (select o.name from mawatheeq_private.offices o where o.ip = d.ip limit 1),
    'requestedAt', d.requested_at, 'approvedAt', d.approved_at,
    'approvedBy', (select coalesce(nullif(a.display_name, ''), a.username) from mawatheeq_private.accounts a where a.id = d.approved_by),
    'createdAt', d.created_at, 'lastSeen', d.last_seen);
$$;

create or replace function mawatheeq_private.device_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; d mawatheeq_private.devices%rowtype; v_ip text; v_office uuid; v_away boolean; v_user uuid; v_aw jsonb; v_id uuid;
  v_hash bytea; v_key text; v_enforce boolean;
begin
  actor := mawatheeq_private.authorize(p_token);
  if p_data is null or jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 20000 then raise exception 'الطلب غير صالح.'; end if;
  v_ip := mawatheeq_private.client_ip();
  v_enforce := coalesce((select enforce from mawatheeq_private.device_settings where id), false);
  if p_action in ('bind', 'status', 'request') then
    if p_action = 'bind' then
      v_key := lower(coalesce(p_data->>'key', ''));
      if v_key !~ '^[a-f0-9]{64}$' then raise exception 'مفتاح الجهاز غير صالح.'; end if;
      v_hash := extensions.digest(v_key, 'sha256');
      select * into d from mawatheeq_private.devices where user_id = actor and key_hash = v_hash;
      -- The owner looking through a staff account registers nothing for that account.
      if d.id is null and exists (select 1 from mawatheeq_private.sessions s where s.token_hash = extensions.digest(p_token, 'sha256') and s.impersonated_by is not null) then
        return jsonb_build_object('status', 'none', 'away', false, 'enforced', v_enforce, 'full', true, 'requested', false, 'office', null);
      end if;
      if d.id is null then
        select o.id into v_office from mawatheeq_private.offices o where v_ip is not null and o.ip = v_ip limit 1;
        insert into mawatheeq_private.devices(user_id, key_hash, label, mobile, status, ip, first_ip)
        values (actor, v_hash, left(coalesce(p_data->>'label', ''), 120), coalesce((p_data->>'mobile')::boolean, false),
          -- His first computer seen at an office is his main one by itself; anything else waits for an admin.
          case when v_office is not null and not coalesce((p_data->>'mobile')::boolean, false)
            and not exists (select 1 from mawatheeq_private.devices x where x.user_id = actor and x.status = 'main') then 'main' else 'other' end,
          v_ip, v_ip)
        returning * into d;
      end if;
      update mawatheeq_private.sessions set device_id = d.id where token_hash = extensions.digest(p_token, 'sha256');
    else
      select dv.* into d from mawatheeq_private.devices dv join mawatheeq_private.sessions s on s.device_id = dv.id
      where s.token_hash = extensions.digest(p_token, 'sha256');
      if p_action = 'request' then
        if d.id is null then raise exception 'لم يُسجَّل هذا الجهاز بعد. أعد تحميل الصفحة.'; end if;
        update mawatheeq_private.devices set requested_at = clock_timestamp() where id = d.id and status <> 'main' returning * into d;
      end if;
    end if;
    v_away := mawatheeq_private.device_mark(p_token, actor);
    return jsonb_build_object('status', coalesce(d.status, 'none'), 'away', v_away, 'enforced', v_enforce,
      'full', mawatheeq_private.full_anywhere(actor), 'requested', d.requested_at is not null, 'mobile', coalesce(d.mobile, false),
      'office', (select o.name from mawatheeq_private.offices o where v_ip is not null and o.ip = v_ip limit 1));
  end if;

  -- Everything else is for the owner and those who manage the staff.
  perform mawatheeq_private.require_access(exists (select 1 from public.mawatheeq_members where user_id = actor and role = 'owner')
    or coalesce(mawatheeq_private.admin_powers(actor), '[]'::jsonb) ? 'staff');
  case p_action
  when 'overview' then
    return jsonb_build_object('enforce', v_enforce, 'here', v_ip,
      'offices', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'ip', o.ip, 'ipSeen', o.ip_seen, 'bridgeId', o.bridge_id,
        'bridge', (select b.name from mawatheeq_private.file_bridges b where b.id = o.bridge_id)) order by o.created_at) from mawatheeq_private.offices o), '[]'::jsonb),
      'bridges', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'lastSeen', b.last_seen) order by b.created_at)
        from mawatheeq_private.file_bridges b where b.revoked_at is null), '[]'::jsonb),
      'requests', coalesce((select jsonb_agg(mawatheeq_private.device_json(dv) || jsonb_build_object('user',
          (select coalesce(nullif(a.display_name, ''), a.username) from mawatheeq_private.accounts a where a.id = dv.user_id)) order by dv.requested_at desc)
        from mawatheeq_private.devices dv where dv.requested_at is not null and dv.status = 'other'), '[]'::jsonb),
      -- Addresses seen in the last two weeks that are no office's: where a new office's line is picked from.
      'addresses', coalesce((select jsonb_agg(x order by x->>'lastSeen' desc) from (
        select jsonb_build_object('ip', dv.ip, 'lastSeen', max(dv.last_seen), 'people', jsonb_agg(distinct (select coalesce(nullif(a.display_name, ''), a.username)
          from mawatheeq_private.accounts a where a.id = dv.user_id))) x
        from mawatheeq_private.devices dv where dv.ip is not null and dv.last_seen > clock_timestamp() - interval '14 days'
          and not exists (select 1 from mawatheeq_private.offices o where o.ip = dv.ip)
        group by dv.ip limit 30) t), '[]'::jsonb));
  when 'devices' then
    v_user := (p_data->>'userId')::uuid;
    return jsonb_build_object('devices', coalesce((select jsonb_agg(mawatheeq_private.device_json(dv) order by (dv.status = 'main') desc, dv.last_seen desc)
        from mawatheeq_private.devices dv where dv.user_id = v_user and dv.status <> 'retired'), '[]'::jsonb),
      'away', (select m.away from mawatheeq_private.member_access m where m.user_id = v_user),
      'full', mawatheeq_private.full_anywhere(v_user), 'enforce', v_enforce);
  when 'approve' then
    select * into d from mawatheeq_private.devices where id = (p_data->>'id')::uuid for update;
    if d.id is null then raise exception 'الجهاز غير موجود.'; end if;
    update mawatheeq_private.devices set status = 'retired' where user_id = d.user_id and status = 'main' and id <> d.id;
    update mawatheeq_private.devices set status = 'main', requested_at = null, approved_by = actor, approved_at = clock_timestamp() where id = d.id;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, d.user_id::text, 'device_main:' || d.id);
    return jsonb_build_object('ok', true);
  when 'demote', 'remove' then
    select * into d from mawatheeq_private.devices where id = (p_data->>'id')::uuid for update;
    if d.id is null then raise exception 'الجهاز غير موجود.'; end if;
    if p_action = 'demote' then update mawatheeq_private.devices set status = 'other', requested_at = null where id = d.id;
    else update mawatheeq_private.devices set status = 'retired', requested_at = null where id = d.id; end if;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, d.user_id::text, 'device_' || p_action || ':' || d.id);
    return jsonb_build_object('ok', true);
  when 'save_away' then
    v_user := (p_data->>'userId')::uuid;
    v_aw := p_data->'away';
    if not exists (select 1 from mawatheeq_private.member_access where user_id = v_user) then raise exception 'حدد صلاحيات الموظف أولاً.'; end if;
    if v_aw is null or jsonb_typeof(v_aw) = 'null' then
      update mawatheeq_private.member_access set away = null where user_id = v_user;
    else
      if jsonb_typeof(v_aw) <> 'object' or length(v_aw::text) > 400000
        or jsonb_typeof(v_aw->'sections') is distinct from 'array' or jsonb_array_length(v_aw->'sections') > 40
        or exists (select 1 from jsonb_array_elements(v_aw->'sections') x where jsonb_typeof(x) <> 'string' or x#>>'{}' not in
          ('overview','cases','clients','deadlines','analytics','verification','work','conflicts','documents','daily','secretary','collections','accounting','hr','archive','files','reception'))
        or coalesce(v_aw->>'caseScope', '') not in ('all', 'selected')
        or jsonb_typeof(coalesce(v_aw->'caseIds', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(v_aw->'caseIds', '[]'::jsonb)) > 20000
        or exists (select 1 from jsonb_array_elements(coalesce(v_aw->'caseIds', '[]'::jsonb)) x where jsonb_typeof(x) <> 'string')
        or jsonb_typeof(coalesce(v_aw->'lawyerNames', '[]'::jsonb)) <> 'array'
        or jsonb_typeof(coalesce(v_aw->'canEdit', 'false'::jsonb)) <> 'boolean' or jsonb_typeof(coalesce(v_aw->'canExport', 'false'::jsonb)) <> 'boolean'
        then raise exception 'إعدادات العمل خارج المكتب غير صالحة.'; end if;
      v_aw := (v_aw - 'adminPowers' - 'revision' - 'away' - 'accountKind' - 'clientEntityIds')
        || jsonb_build_object('canEdit', coalesce((v_aw->>'canEdit')::boolean, false), 'canExport', coalesce((v_aw->>'canExport')::boolean, false));
      -- A fixed filter: the cases it matches now; later cases join and leave as they change (sync_filtered_cases).
      if v_aw->>'caseScope' = 'all' then
        v_aw := v_aw - 'caseFilters' - 'lawyerNames' || jsonb_build_object('caseIds', '[]'::jsonb);
      elsif jsonb_typeof(v_aw->'caseFilters') = 'object' and mawatheeq_private.clean_case_filters(v_aw->'caseFilters') <> '{}'::jsonb then
        v_aw := v_aw || jsonb_build_object('caseFilters', mawatheeq_private.clean_case_filters(v_aw->'caseFilters'),
          'caseIds', mawatheeq_private.filter_case_ids(mawatheeq_private.clean_case_filters(v_aw->'caseFilters')));
      else
        v_aw := v_aw - 'caseFilters';
      end if;
      update mawatheeq_private.member_access set away = v_aw where user_id = v_user;
    end if;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, v_user::text, 'device_away');
    return jsonb_build_object('ok', true, 'away', (select m.away from mawatheeq_private.member_access m where m.user_id = v_user));
  when 'presence' then
    -- Who is on which device now: each person's device of the last half hour, a phone or a computer, at an office or not.
    return coalesce((select jsonb_object_agg(t.user_id, t.x) from (
      select distinct on (dv.user_id) dv.user_id, jsonb_build_object('mobile', dv.mobile, 'label', dv.label, 'main', dv.status = 'main',
        'office', (select o.name from mawatheeq_private.offices o where o.ip = dv.ip limit 1), 'lastSeen', dv.last_seen) x
      from mawatheeq_private.devices dv where dv.last_seen > clock_timestamp() - interval '30 minutes' and dv.status <> 'retired'
      order by dv.user_id, dv.last_seen desc) t), '{}'::jsonb);
  when 'save_office' then
    if length(btrim(coalesce(p_data->>'name', ''))) not between 1 and 80 then raise exception 'اكتب اسم المكتب.'; end if;
    if coalesce(p_data->>'ip', '') <> '' and (p_data->>'ip') !~ '^[0-9a-fA-F:.]{3,60}$' then raise exception 'عنوان الإنترنت غير صالح.'; end if;
    v_id := nullif(p_data->>'id', '')::uuid;
    if v_id is null then
      insert into mawatheeq_private.offices(name, ip, bridge_id, ip_seen, created_by)
      values (btrim(p_data->>'name'), nullif(p_data->>'ip', ''), nullif(p_data->>'bridgeId', '')::uuid,
        case when coalesce(p_data->>'ip', '') <> '' then clock_timestamp() end, actor) returning id into v_id;
    else
      update mawatheeq_private.offices set name = btrim(p_data->>'name'), bridge_id = nullif(p_data->>'bridgeId', '')::uuid,
        ip = case when p_data ? 'ip' then nullif(p_data->>'ip', '') else ip end,
        ip_seen = case when p_data ? 'ip' then clock_timestamp() else ip_seen end where id = v_id;
    end if;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, v_id::text, 'office_save');
    return jsonb_build_object('id', v_id);
  when 'delete_office' then
    delete from mawatheeq_private.offices where id = (p_data->>'id')::uuid;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, coalesce(p_data->>'id', ''), 'office_delete');
    return jsonb_build_object('ok', true);
  when 'enforce' then
    perform mawatheeq_private.require_access(exists (select 1 from public.mawatheeq_members where user_id = actor and role = 'owner'));
    update mawatheeq_private.device_settings set enforce = coalesce((p_data->>'on')::boolean, false), updated_by = actor, updated_at = clock_timestamp() where id;
    insert into public.mawatheeq_audit(actor, record_id, action) values (actor, 'devices', 'device_enforce:' || coalesce((p_data->>'on')::boolean, false));
    return jsonb_build_object('enforce', coalesce((p_data->>'on')::boolean, false));
  else raise exception 'العملية المطلوبة غير متاحة.';
  end case;
end $$;

-- A case saved joins or leaves the lists of the accounts whose filters it matches: their own and, now, their set for
-- outside the office.
create or replace function mawatheeq_private.sync_filtered_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l mawatheeq_private.case_list; m record; fits boolean;
begin
 select * into l from mawatheeq_private.case_list where id=new.id;
 for m in select user_id,permissions from mawatheeq_private.member_access where jsonb_typeof(permissions->'caseFilters')='object' for update loop
  fits:=mawatheeq_private.case_fits(new.payload,l,m.permissions->'caseFilters');
  if fits and not coalesce((m.permissions->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{caseIds}',coalesce(permissions->'caseIds','[]')||jsonb_build_array(new.id)) where user_id=m.user_id;
  elsif not fits and coalesce((m.permissions->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set permissions=jsonb_set(permissions,'{caseIds}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements(permissions->'caseIds') x where x#>>'{}'<>new.id),'[]')) where user_id=m.user_id;
  end if;
 end loop;
 for m in select user_id,away from mawatheeq_private.member_access where jsonb_typeof(away->'caseFilters')='object' for update loop
  fits:=mawatheeq_private.case_fits(new.payload,l,m.away->'caseFilters');
  if fits and not coalesce((m.away->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set away=jsonb_set(away,'{caseIds}',coalesce(away->'caseIds','[]')||jsonb_build_array(new.id)) where user_id=m.user_id;
  elsif not fits and coalesce((m.away->'caseIds') ? new.id,false) then
   update mawatheeq_private.member_access set away=jsonb_set(away,'{caseIds}',
    coalesce((select jsonb_agg(x) from jsonb_array_elements(away->'caseIds') x where x#>>'{}'<>new.id),'[]')) where user_id=m.user_id;
  end if;
 end loop;
 return new;
end $$;

create or replace function public.mawatheeq_device_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.device_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;

revoke all on function mawatheeq_private.client_ip(), mawatheeq_private.full_anywhere(uuid), mawatheeq_private.device_trusted(uuid, uuid, boolean, text),
  mawatheeq_private.away_access(uuid, jsonb), mawatheeq_private.device_mark(text, uuid), mawatheeq_private.office_seen(uuid), mawatheeq_private.device_json(mawatheeq_private.devices),
  mawatheeq_private.device_request(text, text, jsonb), public.mawatheeq_device_request(text, text, jsonb) from public, anon, authenticated;
grant execute on function mawatheeq_private.device_request(text, text, jsonb), public.mawatheeq_device_request(text, text, jsonb) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
commit;
