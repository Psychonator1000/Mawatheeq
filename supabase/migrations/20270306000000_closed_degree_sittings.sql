-- The sittings of a degree the case has left (the office, 30 December 2026: «ما تقدر تعدل قرار أو تغير درجة الجلسة»):
-- whoever holds «تعديل وحذف الجلسات والإجراءات» changes them as he does those of the degree it is at now, and moves a
-- sitting to the degree it was held in. Everything else of a closed degree stays shut to all but the owner and the
-- reviews power.
create or replace function mawatheeq_private.only_sittings_differ(a jsonb,b jsonb) returns boolean language sql immutable set search_path='' as $$
 with e as (select s.k,x.value v,x.ordinality n,coalesce(x.value->>'kind' in ('جلسة','جلسة خبراء'),false) sits from (values ('a',a),('b',b)) s(k,p)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.p->'procedures')='array' then s.p->'procedures' else '[]'::jsonb end) with ordinality x)
 select a-'procedures'=b-'procedures'
  and (select coalesce(jsonb_agg(v order by n),'[]') from e where k='a' and not sits)=(select coalesce(jsonb_agg(v order by n),'[]') from e where k='b' and not sits)
  -- One written anew is a sitting with its own mark and a day.
  and not exists(select 1 from e x where x.k='b' and x.sits and (coalesce(x.v->>'id','')='' or coalesce(x.v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
   and not exists(select 1 from e o where o.k='a' and o.v=x.v)) $$;
revoke all on function mawatheeq_private.only_sittings_differ(jsonb,jsonb) from public,anon,authenticated;

do $$
declare d text; f text; t text;
begin
 d:=pg_get_functiondef('mawatheeq_private.mawatheeq_save_case(jsonb)'::regprocedure);
 if position('only_sittings_differ' in d)>0 then return; end if;
 f:='where n.value=prev) then';
 -- As with every other power, none of it while signed in as someone else («mawatheeq.power» is empty then).
 t:='where n.value=prev or (n.value->>''id''=prev->>''id'' and coalesce(current_setting(''mawatheeq.power'',true),'''')<>'''''||E'\n'
  ||'     and coalesce(mawatheeq_private.access_for((select auth.uid()))->''adminPowers'',''[]''::jsonb) ? ''records'' and mawatheeq_private.only_sittings_differ(prev,n.value))) then';
 if (length(d)-length(replace(d,f,'')))<>length(f) then raise exception 'mawatheeq_save_case is not as expected'; end if;
 execute replace(d,f,t);
end $$;
