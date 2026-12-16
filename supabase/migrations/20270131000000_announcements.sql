begin;
-- Announcements (owner, 16 December 2026: the office's management wants announcements «in a strip line»; «announcement
-- makers are admins only»): a line across the top of every page for everyone in the office (not client accounts), in
-- three levels, until its end date. Each person hides it with «اطلعت» once read; an urgent one stays for its first day
-- even then. Admins (the owner, or staff with the settings power) write, change and remove them, and see who has read
-- each. A changed text is shown again to everyone.
create table if not exists mawatheeq_private.announcements (
 id uuid primary key default gen_random_uuid(),
 level text not null check (level in ('urgent','warning','notice')),
 body text not null check (length(btrim(body)) between 1 and 300),
 ends_on date,
 created_by uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default clock_timestamp(),
 updated_by uuid not null references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default clock_timestamp(),
 removed_at timestamptz,
 removed_by uuid references mawatheeq_private.accounts(id)
);
create table if not exists mawatheeq_private.announcement_reads (
 announcement_id uuid not null references mawatheeq_private.announcements(id) on delete cascade,
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 read_at timestamptz not null default clock_timestamp(),
 primary key (announcement_id, user_id)
);
alter table mawatheeq_private.announcements enable row level security;
alter table mawatheeq_private.announcement_reads enable row level security;
revoke all on mawatheeq_private.announcements, mawatheeq_private.announcement_reads from public, anon, authenticated;

/** Everyone the announcements are for: enabled office accounts, not client accounts. */
create or replace function mawatheeq_private.announcement_audience() returns table(id uuid, name text)
language sql stable security definer set search_path = '' as $$
 select a.id, coalesce(nullif(a.display_name,''),a.username) from mawatheeq_private.accounts a
 join public.mawatheeq_members m on m.user_id=a.id
 where a.enabled and coalesce(mawatheeq_private.access_for(a.id)->>'accountKind','')<>'client';
$$;

create or replace function mawatheeq_private.announcement_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; admin boolean; n mawatheeq_private.announcements%rowtype; v_id uuid; v_body text; v_ends date; v_people uuid[];
 today date := (now() at time zone 'Asia/Kuwait')::date;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>4000 then raise exception 'الطلب غير صالح.'; end if;
 -- Client accounts see none of the office's announcements.
 perform mawatheeq_private.require_access(coalesce(mawatheeq_private.access_for(actor)->>'accountKind','')<>'client');
 admin:=exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner') or coalesce(mawatheeq_private.admin_powers(actor) ? 'settings',false);
 case p_action
 -- The ones running now, urgent first, newest first within a level, each with whether this person has read it.
 -- Admins also get how many of the office have read each, out of how many.
 when 'active' then
  if admin then select array_agg(p.id) into v_people from mawatheeq_private.announcement_audience() p; end if;
  return jsonb_build_object('canManage',admin,'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'level',x.level,'body',x.body,'endsOn',x.ends_on,
    'createdAt',x.created_at,'updatedAt',x.updated_at,'by',coalesce(nullif(b.display_name,''),b.username),'readAt',r.read_at,
    'pinnedUntil',case when x.level='urgent' then x.updated_at+interval '1 day' end)
    ||case when admin then jsonb_build_object('readCount',(select count(*) from mawatheeq_private.announcement_reads q where q.announcement_id=x.id and q.user_id=any(v_people)),
     'audience',coalesce(cardinality(v_people),0)) else '{}'::jsonb end
   order by case x.level when 'urgent' then 0 when 'warning' then 1 else 2 end, x.updated_at desc)
   from mawatheeq_private.announcements x join mawatheeq_private.accounts b on b.id=x.updated_by
   left join mawatheeq_private.announcement_reads r on r.announcement_id=x.id and r.user_id=actor
   where x.removed_at is null and (x.ends_on is null or x.ends_on>=today)),'[]'::jsonb));
 when 'read' then
  select * into n from mawatheeq_private.announcements where id=nullif(p_data->>'id','')::uuid and removed_at is null;
  if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
  insert into mawatheeq_private.announcement_reads(announcement_id,user_id) values(n.id,actor) on conflict do nothing;
  return '{}';
 -- Who has read one and who has not yet (admins).
 when 'readers' then
  perform mawatheeq_private.require_access(admin);
  select * into n from mawatheeq_private.announcements where id=nullif(p_data->>'id','')::uuid;
  if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
  return jsonb_build_object(
   'read',coalesce((select jsonb_agg(jsonb_build_object('name',p.name,'at',r.read_at) order by r.read_at) from mawatheeq_private.announcement_reads r
     join mawatheeq_private.announcement_audience() p on p.id=r.user_id where r.announcement_id=n.id),'[]'::jsonb),
   'unread',coalesce((select jsonb_agg(p.name order by p.name) from mawatheeq_private.announcement_audience() p
     where not exists(select 1 from mawatheeq_private.announcement_reads r where r.announcement_id=n.id and r.user_id=p.id)),'[]'::jsonb));
 when 'save' then
  perform mawatheeq_private.require_access(admin);
  v_body:=btrim(regexp_replace(coalesce(p_data->>'body',''),'\s+',' ','g'));
  if length(v_body) not between 1 and 300 then raise exception 'اكتب نص الإعلان (300 حرف على الأكثر).'; end if;
  if coalesce(p_data->>'level','') not in ('urgent','warning','notice') then raise exception 'اختر درجة الإعلان.'; end if;
  if coalesce(p_data->>'endsOn','')<>'' then
   if p_data->>'endsOn' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ الانتهاء غير صالح.'; end if;
   v_ends:=(p_data->>'endsOn')::date;
   if v_ends<today then raise exception 'تاريخ الانتهاء مضى.'; end if;
  end if;
  v_id:=nullif(p_data->>'id','')::uuid;
  if v_id is null then
   insert into mawatheeq_private.announcements(level,body,ends_on,created_by,updated_by) values(p_data->>'level',v_body,v_ends,actor,actor) returning * into n;
  else
   select * into n from mawatheeq_private.announcements where id=v_id and removed_at is null for update;
   if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
   -- A changed text is read again by everyone; a changed level or end date alone keeps who read it.
   if n.body<>v_body then delete from mawatheeq_private.announcement_reads where announcement_id=n.id; end if;
   update mawatheeq_private.announcements set level=p_data->>'level',body=v_body,ends_on=v_ends,updated_by=actor,
    updated_at=case when body<>v_body or level<>p_data->>'level' then clock_timestamp() else updated_at end where id=n.id returning * into n;
  end if;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,n.id::text,'announcement_saved');
  return jsonb_build_object('id',n.id);
 when 'remove' then
  perform mawatheeq_private.require_access(admin);
  update mawatheeq_private.announcements set removed_at=clock_timestamp(),removed_by=actor where id=nullif(p_data->>'id','')::uuid and removed_at is null returning * into n;
  if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,n.id::text,'announcement_removed');
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

create or replace function public.mawatheeq_announcement_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.announcement_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
revoke all on function mawatheeq_private.announcement_request(text,text,jsonb), public.mawatheeq_announcement_request(text,text,jsonb), mawatheeq_private.announcement_audience() from public;
grant execute on function mawatheeq_private.announcement_request(text,text,jsonb), public.mawatheeq_announcement_request(text,text,jsonb) to anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
