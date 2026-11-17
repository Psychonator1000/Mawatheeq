begin;
-- A hearing may have nobody responsible yet (owner, 17 November 2026: «why am I responsible? … just leave it empty»):
-- the roll import gave every hearing whose lawyer has no account to whoever ran the import; it now leaves it to nobody,
-- for the sessions clerk to give out. Saving such a hearing is accepted; a task still needs someone. Safe to run again.
do $$
declare fn regprocedure; d text; n text;
begin
 -- The roll import: no stand-in for a lawyer without an account.
 fn := 'mawatheeq_private.import_roll(jsonb,text,boolean,uuid)'::regprocedure;
 d := pg_get_functiondef(fn);
 if position('v_assignee:=p_actor;' in d)>0 then
  if position($q$'assigneeId',v_assignee,$q$ in d)=0 then raise exception 'import_roll is not as expected'; end if;
  n := replace(replace(d,'v_assignee:=p_actor;','v_assignee:=null;'),$q$'assigneeId',v_assignee,$q$,$q$'assigneeId',coalesce(v_assignee::text,''),$q$);
  execute n;
 end if;

 -- Saving work (older chain): a hearing without anyone is accepted.
 fn := 'mawatheeq_private.office_request_impl(text,text,jsonb)'::regprocedure;
 d := pg_get_functiondef(fn);
 if position($q$if not exists(select 1 from mawatheeq_private.accounts a join public.mawatheeq_members m on m.user_id=a.id where a.id=(item->>'assigneeId')::uuid and a.enabled) then$q$ in d)>0 then
  execute replace(d,$q$if not exists(select 1 from mawatheeq_private.accounts a join public.mawatheeq_members m on m.user_id=a.id where a.id=(item->>'assigneeId')::uuid and a.enabled) then$q$,
   $q$if (coalesce(item->>'assigneeId','')<>'' or item->>'kind'<>'hearing') and not exists(select 1 from mawatheeq_private.accounts a join public.mawatheeq_members m on m.user_id=a.id where a.id=nullif(item->>'assigneeId','')::uuid and a.enabled) then$q$);
 elsif position($q$where a.id=nullif(item->>'assigneeId','')::uuid and a.enabled) then$q$ in d)=0 then raise exception 'office_request_impl is not as expected';
 end if;

 -- Saving work (current chain): the same.
 fn := 'mawatheeq_private.office_request_core(text,text,jsonb)'::regprocedure;
 d := pg_get_functiondef(fn);
 if position($q$  if not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id
    where u.id=(item->>'assigneeId')::uuid and u.enabled$q$ in d)>0 then
  execute replace(d,$q$  if not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id
    where u.id=(item->>'assigneeId')::uuid and u.enabled$q$,
   $q$  if (coalesce(item->>'assigneeId','')<>'' or item->>'kind'<>'hearing') and not exists(select 1 from mawatheeq_private.accounts u join public.mawatheeq_members m on m.user_id=u.id
    where u.id=nullif(item->>'assigneeId','')::uuid and u.enabled$q$);
 elsif position($q$where u.id=nullif(item->>'assigneeId','')::uuid and u.enabled$q$ in d)=0 then raise exception 'office_request_core is not as expected';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
