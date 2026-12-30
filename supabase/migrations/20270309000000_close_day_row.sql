begin;
-- The office calendar follows the case's log (owner, 30 December 2026: «Fix, then build both»). A sitting whose result
-- reached the case through a daily report, or was posted from the day's list, stayed open in «المهام والجلسات»: only
-- «تسجيل جلسة» and a confirmed sitting closed it. Now the save that writes the sitting closes the day's own row, with
-- what was decided, whichever door it came through. A case with a court sitting and an experts' one on the same day keeps
-- the other one open.
create or replace function mawatheeq_private.close_day_row(p_case text,p_entry jsonb,p_writer uuid,p_by uuid) returns void
 language plpgsql security definer set search_path to '' as $$
declare w jsonb; v_experts boolean; v_rows integer;
begin
 if coalesce(p_entry->>'kind','') not in ('جلسة','جلسة خبراء') or coalesce(p_entry->>'date','')='' then return; end if;
 v_experts:=p_entry->>'kind'='جلسة خبراء' or coalesce(p_entry->>'venue','') like '%خبراء%';
 select count(*) into v_rows from mawatheeq_private.work_items i where i.payload->>'caseId'=p_case and i.payload->>'kind'='hearing' and i.payload->>'dueDate'=p_entry->>'date' and i.payload->>'status'<>'cancelled';
 for w in select i.payload from mawatheeq_private.work_items i where i.payload->>'caseId'=p_case and i.payload->>'kind'='hearing' and i.payload->>'dueDate'=p_entry->>'date'
   and i.payload->>'status' not in ('done','not_done','cancelled')
   and (v_rows=1 or (concat_ws(' ',i.payload->>'title',i.payload->>'location') like '%خبراء%')=v_experts) loop
  perform mawatheeq_private.put_work(w||jsonb_build_object('status','done','completionNote',coalesce(nullif(btrim(p_entry->>'text'),''),nullif(btrim(p_entry->>'decision'),''),'سُجلت الجلسة في القضية')),p_writer,p_by);
 end loop;
end $$;

-- A case saved from the app: every sitting new to its log closes its day. One that waits for a lead is not in the log yet.
create or replace function mawatheeq_private.save_case_closing(p_actor uuid,p_case jsonb) returns jsonb
 language plpgsql security definer set search_path to '' as $$
declare old jsonb; c jsonb; e jsonb;
begin
 select payload into old from public.mawatheeq_cases where id=p_case->>'id';
 c:=mawatheeq_private.save_case_held(p_actor,p_case);
 for e in select x.value from jsonb_array_elements(case when jsonb_typeof(c->'procedures')='array' then c->'procedures' else '[]'::jsonb end) x
   where x.value->>'kind' in ('جلسة','جلسة خبراء') and coalesce(x.value->>'id','')<>'' and not exists(select 1 from mawatheeq_private.case_entries(old) o where o->>'id'=x.value->>'id') loop
  perform mawatheeq_private.close_day_row(c->>'id',e,p_actor,p_actor);
 end loop;
 return c;
end $$;
revoke all on function mawatheeq_private.close_day_row(text,jsonb,uuid,uuid),mawatheeq_private.save_case_closing(uuid,jsonb) from public,anon,authenticated;

do $do$
declare d text; o text;
begin
 d:=pg_get_functiondef('mawatheeq_private.local_request_impl(text,text,jsonb)'::regprocedure);
 if position('save_case_closing' in d)=0 then
  o:=$q$when 'save_case' then result:=mawatheeq_private.save_case_held(a.id,p_data->'case');$q$;
  if position(o in d)=0 then raise exception 'local_request_impl is not as expected'; end if;
  execute replace(d,o,$q$when 'save_case' then result:=mawatheeq_private.save_case_closing(a.id,p_data->'case');$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.report_to_cases(uuid,date,jsonb)'::regprocedure);
 if position('close_day_row' in d)=0 then
  o:=$q$perform mawatheeq_private.mawatheeq_save_case(c.payload||jsonb_build_object('procedures',procs||jsonb_build_array(entry),'revision',c.revision));$q$;
  if position(o in d)=0 then raise exception 'report_to_cases is not as expected'; end if;
  execute replace(d,o,o||$q$
    if part='hearings' then perform mawatheeq_private.close_day_row(c.id,entry,p_actor,p_actor); end if;$q$);
 end if;
end $do$;
commit;
