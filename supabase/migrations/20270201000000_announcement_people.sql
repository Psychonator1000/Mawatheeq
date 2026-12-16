begin;
-- Announcements for chosen people (owner, 16 December 2026: «can you add ability which specific person I want to see»):
-- an announcement goes to everyone in the office, as before, or only to the people the admin ticks. Only they see it on
-- their strip and in their list; its count and «لم يطلع بعد» are out of them. Admins still see every one.
-- And (owner, the same day: «even if I say I seen it, don't remove the notification until the admin does … particularly the
-- person who announced it»): «اطلعت» only records that it was seen; it stays on the strip until the one who posted it
-- removes it (or its end date passes). Only that person changes or removes it; the office's owner can too, should they leave.
alter table mawatheeq_private.announcements add column if not exists people uuid[];

create or replace function mawatheeq_private.announcement_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; admin boolean; n mawatheeq_private.announcements%rowtype; v_id uuid; v_body text; v_ends date; v_people uuid[]; v_to uuid[]; v_owner boolean;
 today date := (now() at time zone 'Asia/Kuwait')::date;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>4000 then raise exception 'الطلب غير صالح.'; end if;
 -- Client accounts see none of the office's announcements.
 perform mawatheeq_private.require_access(coalesce(mawatheeq_private.access_for(actor)->>'accountKind','')<>'client');
 v_owner:=exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner');
 admin:=v_owner or coalesce(mawatheeq_private.admin_powers(actor) ? 'settings',false);
 case p_action
 -- The ones running now, urgent first, newest first within a level, each with whether this person has read it.
 -- Admins also get how many of the office have read each, out of how many.
 when 'active' then
  if admin then select array_agg(p.id) into v_people from mawatheeq_private.announcement_audience() p; end if;
  return jsonb_build_object('canManage',admin,'items',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'level',x.level,'body',x.body,'endsOn',x.ends_on,
    'createdAt',x.created_at,'updatedAt',x.updated_at,'by',coalesce(nullif(b.display_name,''),b.username),'readAt',r.read_at,
    'pinnedUntil',case when x.level='urgent' then x.updated_at+interval '1 day' end,'forMe',x.people is null or actor=any(x.people),'canChange',admin and (x.created_by=actor or v_owner))
    ||case when admin then jsonb_build_object('readCount',(select count(*) from mawatheeq_private.announcement_reads q where q.announcement_id=x.id and q.user_id=any(v_people) and (x.people is null or q.user_id=any(x.people))),
     'audience',(select count(*) from unnest(v_people) u where x.people is null or u=any(x.people)),
     'people',case when x.people is null then null else coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name) from mawatheeq_private.announcement_audience() p where p.id=any(x.people)),'[]'::jsonb) end) else '{}'::jsonb end
   order by case x.level when 'urgent' then 0 when 'warning' then 1 else 2 end, x.updated_at desc)
   from mawatheeq_private.announcements x join mawatheeq_private.accounts b on b.id=x.updated_by
   left join mawatheeq_private.announcement_reads r on r.announcement_id=x.id and r.user_id=actor
   -- Sent to chosen people: only they see it (and admins, who manage it).
   where x.removed_at is null and (x.ends_on is null or x.ends_on>=today) and (admin or x.people is null or actor=any(x.people))),'[]'::jsonb));
 -- Everyone it can be sent to, for choosing (admins).
 when 'people' then
  perform mawatheeq_private.require_access(admin);
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name) from mawatheeq_private.announcement_audience() p),'[]'::jsonb);
 when 'read' then
  select * into n from mawatheeq_private.announcements where id=nullif(p_data->>'id','')::uuid and removed_at is null and (people is null or actor=any(people));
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
     where (n.people is null or p.id=any(n.people)) and not exists(select 1 from mawatheeq_private.announcement_reads r where r.announcement_id=n.id and r.user_id=p.id)),'[]'::jsonb));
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
  -- For everyone, or for chosen people of the office (owner, 16 December 2026: «which specific person I want to see»).
  if jsonb_typeof(p_data->'people')='array' and jsonb_array_length(p_data->'people')>0 then
   if jsonb_array_length(p_data->'people')>200 or exists(select 1 from jsonb_array_elements(p_data->'people') e where jsonb_typeof(e)<>'string' or e#>>'{}' !~ '^[0-9a-f-]{36}$') then raise exception 'اختر الأشخاص من القائمة.'; end if;
   select array_agg(distinct (e#>>'{}')::uuid) into v_to from jsonb_array_elements(p_data->'people') e;
   if exists(select 1 from unnest(v_to) u where u not in (select p.id from mawatheeq_private.announcement_audience() p)) then raise exception 'اختر الأشخاص من القائمة.'; end if;
  end if;
  v_id:=nullif(p_data->>'id','')::uuid;
  if v_id is null then
   insert into mawatheeq_private.announcements(level,body,ends_on,people,created_by,updated_by) values(p_data->>'level',v_body,v_ends,v_to,actor,actor) returning * into n;
  else
   select * into n from mawatheeq_private.announcements where id=v_id and removed_at is null for update;
   if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
   if n.created_by<>actor and not v_owner then raise exception 'يعدّل الإعلان من نشره فقط.'; end if;
   -- A changed text is read again by everyone; a changed level or end date alone keeps who read it.
   if n.body<>v_body then delete from mawatheeq_private.announcement_reads where announcement_id=n.id; end if;
   update mawatheeq_private.announcements set level=p_data->>'level',body=v_body,ends_on=v_ends,people=v_to,updated_by=actor,
    updated_at=case when body<>v_body or level<>p_data->>'level' then clock_timestamp() else updated_at end where id=n.id returning * into n;
  end if;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,n.id::text,'announcement_saved');
  return jsonb_build_object('id',n.id);
 when 'remove' then
  perform mawatheeq_private.require_access(admin);
  select * into n from mawatheeq_private.announcements where id=nullif(p_data->>'id','')::uuid and removed_at is null for update;
  if n.id is null then raise exception 'الإعلان غير موجود.'; end if;
  if n.created_by<>actor and not v_owner then raise exception 'يزيل الإعلان من نشره فقط.'; end if;
  update mawatheeq_private.announcements set removed_at=clock_timestamp(),removed_by=actor where id=n.id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,n.id::text,'announcement_removed');
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

notify pgrst,'reload schema';
commit;
