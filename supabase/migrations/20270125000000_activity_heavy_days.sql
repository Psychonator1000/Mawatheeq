begin;
-- «سجل النشاط»: the days a person took far more than a working day needs (owner, 11 December 2026, after staff copied
-- files out to rival offices): 50 cases opened, 20 files downloaded or 20 prints and exports in one day. Each person's
-- line names those days, and the page shows them in red.
do $$
declare d text := pg_get_functiondef('mawatheeq_private.activity_request(text,text,jsonb)'::regprocedure);
  a1 text := $q$max(p.at) last_at
   from picked p group by p.user_id
  ), page as ($q$;
  b1 text := $q$max(p.at) last_at
   from picked p group by p.user_id
  ), days as (
   select p.user_id, (p.at at time zone 'Asia/Kuwait')::date d,
    count(distinct p.detail->>'caseId') filter (where p.kind='case') cases,
    count(*) filter (where p.kind='download') downloads,
    count(*) filter (where p.kind in ('print','export')) outs
   from picked p group by 1,2
  ), page as ($q$;
  a2 text := $q$'outs',pe.outs,'lastAt',pe.last_at)$q$;
  b2 text := $q$'outs',pe.outs,'lastAt',pe.last_at,
     'heavy',coalesce((select jsonb_agg(jsonb_build_object('day',dd.d,'cases',dd.cases,'downloads',dd.downloads,'outs',dd.outs) order by dd.d desc)
      from days dd where dd.user_id is not distinct from pe.user_id and (dd.cases>=50 or dd.downloads>=20 or dd.outs>=20)),'[]'))$q$;
  a3 text := $q$'online',coalesce($q$;
  b3 text := $q$'limits',jsonb_build_object('cases',50,'downloads',20,'outs',20),
   'online',coalesce($q$;
begin
  if position('''heavy''' in d) > 0 then return; end if;
  if position(a1 in d) = 0 or position(a2 in d) = 0 or position(a3 in d) = 0 then raise exception 'activity log: summary not found'; end if;
  execute replace(replace(replace(d, a1, b1), a2, b2), a3, b3);
end $$;
notify pgrst,'reload schema';
commit;
