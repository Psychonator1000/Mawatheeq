begin;
-- The departments' case list also carries each case's «ترقيم 2» (owner, 13 December 2026: the firm uses Al Jasim and
-- Wafi codes at the same time; the files page reads, names and files scans by either). Safe to run again.
do $$
declare d text := pg_get_functiondef('mawatheeq_private.department_request(text,text,jsonb)'::regprocedure);
  a text := $q$jsonb_build_object('insurance',coalesce((c.payload->>'insurance')::boolean,false))$q$;
  b text := $q$jsonb_build_object('insurance',coalesce((c.payload->>'insurance')::boolean,false),'code2',coalesce(c.payload->>'code2',''),'code2Letter',coalesce(c.payload->>'code2Letter',''))$q$;
begin
  if position(b in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'department case wafi: case list not found'; end if;
  execute replace(d, a, b);
end $$;
notify pgrst,'reload schema';
commit;
