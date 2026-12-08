-- A case keeps the automatic numbers of the records merged into it (payload.otherAutoNumbers): a claim declared
-- «كأن لم تكن» and filed again, or a number from an older roll. The roll import finds the case by any of them, so a
-- roll that still shows the other number adds its sessions to the same case instead of opening a duplicate.
do $$
declare d text;
begin
 d := pg_get_functiondef('mawatheeq_private.import_roll(jsonb,text,boolean,uuid)'::regprocedure);
 if position($q$where payload->>'autoNumber'=c->>'autoNumber' and not archived;$q$ in d)>0 then
  execute replace(d,$q$where payload->>'autoNumber'=c->>'autoNumber' and not archived;$q$,
   $q$where (payload->>'autoNumber'=c->>'autoNumber' or coalesce(payload->'otherAutoNumbers','[]'::jsonb) ? (c->>'autoNumber')) and not archived;$q$);
 elsif position('otherAutoNumbers' in d)=0 then raise exception 'import_roll is not as expected';
 end if;
end $$;
