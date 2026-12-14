begin;
-- The task list in time (14 December 2026: an advisor who sees cases by her name opened the app on her phone and got
-- «canceling statement due to statement timeout»): each of the office's tasks was checked against her cases one by
-- one, about 3 ms a task, over seven seconds for 2,137 tasks, and again for every page of 500. The same rule
-- (can_work_payload, or a general task of her own) now works out her cases once and keeps the tasks on them.
create or replace function mawatheeq_private.work_visible_ids(p_user uuid) returns setof uuid
language sql stable set search_path = '' as $$
 with a as (select mawatheeq_private.access_for(p_user) acc, coalesce(mawatheeq_private.can_access_work(p_user),false) ok),
 names as (select mawatheeq_private.normalized(x) n from a, jsonb_array_elements_text(case when jsonb_typeof(a.acc->'lawyerNames')='array' and a.acc->>'caseScope'='selected' then a.acc->'lawyerNames' else '[]'::jsonb end) x),
 cases as (
  select c.id from public.mawatheeq_cases c where exists(select 1 from names where (c.lawyer_norm<>'' and names.n=c.lawyer_norm) or (c.lawyer2_norm<>'' and names.n=c.lawyer2_norm))
  union select jsonb_array_elements_text(case when jsonb_typeof(a.acc->'caseIds')='array' then a.acc->'caseIds' else '[]'::jsonb end) from a)
 select w.id from mawatheeq_private.work_items w, a where a.ok and case when coalesce(w.payload->>'caseId','')<>''
   then a.acc->>'caseScope'='all' or w.payload->>'caseId' in (select id from cases)
   else a.acc->>'caseScope'='all' or w.payload->>'assigneeId'=p_user::text or w.created_by=p_user end;
$$;
revoke all on function mawatheeq_private.work_visible_ids(uuid) from public, anon, authenticated;
grant execute on function mawatheeq_private.work_visible_ids(uuid) to anon, authenticated, service_role;
do $$
declare d text := pg_get_functiondef('mawatheeq_private.office_request_core(text,text,jsonb)'::regprocedure);
  a text := $q$(select * from mawatheeq_private.work_items where mawatheeq_private.can_work_payload(actor,payload) or
     (mawatheeq_private.can_access_work(actor) and coalesce(payload->>'caseId','')='' and created_by=actor) order by id limit 500 offset v_offset) t;$q$;
  b text := $q$(select * from mawatheeq_private.work_items where id in (select mawatheeq_private.work_visible_ids(actor)) order by id limit 500 offset v_offset) t;$q$;
begin
  if position(b in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'fast work page: task list not found'; end if;
  execute replace(d, a, b);
end $$;
notify pgrst,'reload schema';
commit;
