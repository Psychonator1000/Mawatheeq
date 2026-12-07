begin;
-- «نشاط الموظفين»: what each employee did in the cases and when (owner, 7 December 2026: «add a page that makes me see
-- what each employee did whether made a new case, change anything inside each case and when»). Read from the case
-- history every save already records (mawatheeq_private.case_changes); for the office owner and accounts allowed to
-- manage staff. Nothing is written here.
create index if not exists case_changes_time_idx on mawatheeq_private.case_changes(created_at desc,id desc);
create index if not exists case_changes_actor_idx on mawatheeq_private.case_changes(actor_id,created_at desc);

create or replace function mawatheeq_private.activity_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid; v_from date; v_to date; v_who uuid; v_offset integer; v_case text; result jsonb;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>2000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 -- The owner holds every power, «staff» among them.
 if not (mawatheeq_private.admin_powers(actor) ? 'staff') then
  raise exception 'نشاط الموظفين متاح لمسؤول المكتب ومن يدير الموظفين.' using errcode='42501'; end if;
 if coalesce(p_data->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(p_data->>'to','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'اختر الفترة.'; end if;
 v_from:=(p_data->>'from')::date; v_to:=(p_data->>'to')::date;
 if v_to<v_from or v_to-v_from>366 then raise exception 'الفترة سنة على الأكثر.'; end if;
 v_who:=nullif(p_data->>'actorId','')::uuid;
 v_case:=nullif(btrim(coalesce(p_data->>'caseId','')),'');
 v_offset:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),100000));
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

create or replace function public.mawatheeq_activity_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.activity_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.activity_request(text,text,jsonb),public.mawatheeq_activity_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mawatheeq_activity_request(text,text,jsonb) to anon,authenticated;
grant execute on function mawatheeq_private.activity_request(text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
