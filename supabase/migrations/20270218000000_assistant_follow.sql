begin;
-- «المساعد» (owner, 23 December 2026: «hi» was answered with a case asked about earlier, and 421.500 dinars became 421,500 when
-- said again): what comes with its own facts goes without the conversation before it, and an amount or a percentage the
-- facts do not have is put back as they have it. Safe to run again.
create or replace function mawatheeq_private.assistant_figures(p_text text,p_facts text) returns text
language plpgsql immutable set search_path='' as $$
declare m text; v text:=p_text;
begin
 if coalesce(p_facts,'')='' then return v; end if;
 for m in select distinct x[1] from regexp_matches(p_text,'(?<![\d.,])(\d{1,3},\d{3})(?![\d,]|\.\d)','g') x loop
  if position(m in p_facts)=0 and position(replace(m,',','.') in p_facts)>0 then v:=regexp_replace(v,'(?<![\d.,])'||m||'(?![\d,]|\.\d)',replace(m,',','.'),'g'); end if;
 end loop;
 -- «+20 اتعاب» is twenty dinars.
 for m in select distinct x[1] from regexp_matches(v,'(?<![\d.,])(\d{1,3}) ?[%٪](?= ?(?:في |من |in |of |for )?(?:ال)?(?:أتعاب|اتعاب|fees|attorney|lawyer|legal))','g') x loop
  if p_facts !~ ('(?<!\d)'||m||' ?[%٪]') then v:=regexp_replace(v,'(?<![\d.,])'||m||' ?[%٪](?= ?(?:في |من |in |of |for )?(?:ال)?(?:أتعاب|اتعاب|fees|attorney|lawyer|legal))',m,'g'); end if;
 end loop;
 return v;
end $$;
revoke all on function mawatheeq_private.assistant_figures(text,text) from public,anon,authenticated;
do $$
declare def text; old text;
begin
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 if position('''fresh''' in def)=0 then
  old:=$o$where coalesce(r.context->>'story','')<>'yes' and$o$; if position(old in def)=0 then raise exception 'assistant_station: the history is not as expected'; end if;
  def:=replace(def,old,old||$n$ coalesce(r.context->>'fresh','')<>'yes' and$n$);
  old:=$o$v_text:=left(coalesce(p_data->'answer'->>'text',''),8000);$o$; if position(old in def)=0 then raise exception 'assistant_station: the answer is not as expected'; end if;
  def:=replace(def,old,$n$v_text:=left(mawatheeq_private.assistant_figures(coalesce(p_data->'answer'->>'text',''),r.context::text),8000);$n$);
  old:=$o$status='done',answer=p_data->'answer',$o$; if position(old in def)=0 then raise exception 'assistant_station: the answer is not as expected'; end if;
  execute replace(def,old,$n$status='done',answer=(p_data->'answer')||jsonb_build_object('text',v_text),$n$);
 end if;
end $$;
commit;
