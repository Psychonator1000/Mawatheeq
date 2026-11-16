begin;
-- The open copies' check for changed cases («cases_changes») made the light form of every visible case (some 7,000,
-- about 10 MB) only to count them and fingerprint their revisions, on every refresh of every open page: on the small
-- server two computers refreshing together timed everything out (owner, 16 November 2026: «every page» slow). The
-- count and fingerprint now come from ids and revisions alone, and only the cases changed since the last look are
-- read whole. What the check returns is unchanged. Safe to run again.
do $$
declare d text; fn regprocedure;
 old_cte text:=$q$select c.id,case when coalesce((p_data->>'light')::boolean,false) then coalesce(c.light,mawatheeq_private.trim_case(c.payload)) else c.payload end payload,c.revision,c.archived,c.updated_at from public.mawatheeq_cases c$q$;
 new_cte text:=$q$select c.id,c.revision,c.archived,c.updated_at from public.mawatheeq_cases c$q$;
 old_rows text:=$q$(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'payload',v.payload,'revision',v.revision,'archived',v.archived)),'[]')$q$;
 new_rows text:=$q$(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'payload',case when coalesce((p_data->>'light')::boolean,false) then coalesce(k.light,mawatheeq_private.trim_case(k.payload)) else k.payload end,'revision',v.revision,'archived',v.archived) order by v.id),'[]')$q$;
 old_from text:=$q$from (select * from visible where updated_at>=v_since order by id limit 2001) v)$q$;
 new_from text:=$q$from (select * from visible where updated_at>=v_since order by id limit 2001) v join public.mawatheeq_cases k on k.id=v.id)$q$;
begin
 select p.oid::regprocedure into fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='mawatheeq_private' and p.proname='local_request_register';
 if fn is null then raise exception 'local_request_register is missing'; end if;
 d:=pg_get_functiondef(fn);
 if position(new_cte in d)>0 and position(new_from in d)>0 then return; end if;
 if position(old_cte in d)=0 or position(old_rows in d)=0 or position(old_from in d)=0 then raise exception 'local_request_register is not as expected'; end if;
 execute replace(replace(replace(d,old_cte,new_cte),old_rows,new_rows),old_from,new_from);
end $$;
notify pgrst,'reload schema';
commit;
