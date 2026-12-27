-- The assistant's answers and each morning's brief read a case's state as it was last worked out, which could be days
-- old: «days left» was wrong by as much (found live on 27 December 2026, three days behind). They now have every state
-- worked out for the day first, as the cases list always did.
do $do$
declare x record; d text;
begin
 for x in select * from (values
  ('assistant_request(text,text,jsonb)',$q$ perform mawatheeq_private.assistant_tidy();
$q$,$q$ perform mawatheeq_private.assistant_tidy();
 if p_action in ('lookup','facts') then perform mawatheeq_private.case_list_fresh(); end if;
$q$),
  ('night_next()',$q$  perform mawatheeq_private.night_scan(v_day);$q$,$q$  perform mawatheeq_private.case_list_fresh(); perform mawatheeq_private.night_scan(v_day);$q$),
  ('night_request(text,text,jsonb)',$q$  f:=mawatheeq_private.night_day(actor,v_day);$q$,$q$  perform mawatheeq_private.case_list_fresh(); f:=mawatheeq_private.night_day(actor,v_day);$q$)) t(fn,old,new) loop
  d:=pg_get_functiondef(('mawatheeq_private.'||x.fn)::regprocedure);
  if position(x.new in d)>0 then continue; end if;
  if (length(d)-length(replace(d,x.old,'')))/length(x.old)<>1 then raise exception '% is not as expected',x.fn; end if;
  execute replace(d,x.old,x.new);
 end loop;
end $do$;
