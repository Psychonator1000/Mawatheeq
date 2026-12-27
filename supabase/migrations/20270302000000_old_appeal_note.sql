-- «تم الطعن» on a judgment nobody appealed (the office, 27 December 2026): the notes brought in with the old records speak
-- of the appeal against the first judgment. Once the case has moved to another degree they say nothing about the judgment
-- of the new one, and reading them as its appeal hid its deadline.
do $do$
declare d text:=pg_get_functiondef('mawatheeq_private.case_state(jsonb,jsonb,date)'::regprocedure);
 old text:=$q$position('تم الاستئناف' in coalesce(p->>'legacyNotes',''))>0 or position('يوجد استئناف' in coalesce(p->>'executionLegacy',''))>0$q$;
 new text:=$q$(not coalesce(jsonb_typeof(p->'stages')='array' and jsonb_array_length(p->'stages')>0,false) and (position('تم الاستئناف' in coalesce(p->>'legacyNotes',''))>0 or position('يوجد استئناف' in coalesce(p->>'executionLegacy',''))>0))$q$;
begin
 if position(new in d)>0 then return; end if;
 if (length(d)-length(replace(d,old,'')))/length(old)<>1 then raise exception 'case_state is not as expected'; end if;
 execute replace(d,old,new);
end $do$;
-- The cases list keeps each case's state for the day: worked out again for the cases this changes.
update mawatheeq_private.case_list l set state=mawatheeq_private.case_state(c.payload,l.state_rules,l.state_day)
 from public.mawatheeq_cases c where c.id=l.id and jsonb_typeof(c.payload->'stages')='array'
  and (c.payload->>'legacyNotes' like '%تم الاستئناف%' or c.payload->>'executionLegacy' like '%يوجد استئناف%');
