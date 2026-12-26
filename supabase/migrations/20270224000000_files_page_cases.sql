begin;
-- The files page opens sooner (26 December 2026). It reads the office's cases 2,000 at a time, and each batch joined
-- every case of the office to its client before keeping its own 2,000: four times the work, 0.4 s a batch on the live
-- database and 1.6 s when it was not in memory. The batch is now picked first. The same rows in the same order, and who
-- may ask is unchanged. Safe to run again.
create or replace function mawatheeq_private.department_request_insflag(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; a jsonb; w text; v_offset integer; v_limit integer; v_all boolean; v_names text[]; result jsonb;
begin
 if p_action<>'cases_page' then return mawatheeq_private.department_request_case_checks(p_token,p_action,p_data); end if;
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>250000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 w:=p_data->>'workspace';
 if w='archive' then perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'archive'));
 else perform mawatheeq_private.require_access(w in ('secretary','collections','accounting','files') and mawatheeq_private.has_section(actor,w)); end if;
 v_offset:=greatest(0,least(coalesce((p_data->>'offset')::integer,0),1000000));
 v_limit:=greatest(1,least(coalesce((p_data->>'limit')::integer,500),2000));
 a:=mawatheeq_private.access_for(actor);
 v_all:=a->>'caseScope'='all';
 if not v_all and jsonb_typeof(a->'lawyerNames')='array' then
  select array_agg(mawatheeq_private.normalized(x)) into v_names from jsonb_array_elements_text(a->'lawyerNames') x;
 end if;
 -- The batch is picked first, by the cases' own order; only its cases are then read and joined to their clients.
 select coalesce(jsonb_agg(to_jsonb(t) order by t.id),'[]') into result from (
  select cs.id,coalesce(cs.payload->>'code','') as code,coalesce(cs.payload->>'autoNumber','') as "autoNumber",
   coalesce(cs.payload->>'client','') as client,coalesce(cs.payload->>'clientGroup','') as "clientGroup",
   coalesce(e.payload->>'name','') as "clientEntityName",coalesce(cs.payload->>'opponent','') as opponent,cs.revision,cs.archived
  from (select c.id,c.payload,c.revision,c.archived from public.mawatheeq_cases c
   where v_all or (a->'caseIds') ? c.id
    or (v_names is not null and mawatheeq_private.normalized(c.payload->>'lawyer')<>'' and mawatheeq_private.normalized(c.payload->>'lawyer')=any(v_names))
   order by c.id limit v_limit offset v_offset) cs
  left join mawatheeq_private.client_entities e on e.id::text=cs.payload->>'clientEntityId') t;
 return result;
end $$;
revoke all on function mawatheeq_private.department_request_insflag(text,text,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
