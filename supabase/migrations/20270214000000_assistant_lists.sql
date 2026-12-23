begin;
-- «المساعد» (owner, 23 December 2026: the week's sittings asked for in English, answered in Arabic with «I find no list»):
-- each case sent to the page names its record, so the list the app shows opens it; and a question in English is handed over
-- with the language said plainly and without the earlier Arabic answers, which it was copying. Safe to run again.
do $$
declare def text; old text; new text;
begin
 def:=pg_get_functiondef('mawatheeq_private.assistant_case(jsonb,boolean)'::regprocedure);
 old:=$o$jsonb_strip_nulls(jsonb_build_object(
  'code',$o$; new:=$n$jsonb_strip_nulls(jsonb_build_object('id',p_row->>'id',
  'code',$n$;
 if position(new in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_case is not as expected'; end if; execute replace(def,old,new); end if;
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 old:=$o$E'\n(Write "text" in English.)'$o$; new:=$n$E'\n\nIMPORTANT: the question is in English, so the value of "text" must be written in English, not Arabic. Names stay as they are.'$n$;
 if position(new in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_station: the language is not as expected'; end if; def:=replace(def,old,new);
  old:=$o$order by n desc limit 13 offset 1) x)$o$; new:=$n$order by n desc limit 13 offset 1) x where coalesce(r.context->>'lang','')<>'en' or m->>'text' !~ '[ء-ي]')$n$;
  if position(old in def)=0 then raise exception 'assistant_station: the history is not as expected'; end if; execute replace(def,old,new); end if;
end $$;
commit;
