begin;
-- «Online» on «فريق المكتب» (owner, 18 November 2026: «online sometimes goes offline suddenly even though they are online
-- or idle»): the app now says it is there while it is open at all, in front of the person or not, and whether the person
-- is away (the app in the background, or nobody has touched it for ten minutes). The chart shows away people apart from
-- those at work; closed apps still drop off after a few minutes. Safe to run again.
alter table mawatheeq_private.presence add column if not exists away boolean not null default false;

do $$
declare d text;
 old_ping text:=$q$insert into mawatheeq_private.presence(user_id,last_seen) values(actor,clock_timestamp())
   on conflict (user_id) do update set last_seen=excluded.last_seen where mawatheeq_private.presence.last_seen<clock_timestamp()-interval '20 seconds';$q$;
 new_ping text:=$q$insert into mawatheeq_private.presence(user_id,last_seen,away) values(actor,clock_timestamp(),coalesce((p_data->>'away')::boolean,false))
   on conflict (user_id) do update set last_seen=excluded.last_seen,away=excluded.away
   where mawatheeq_private.presence.last_seen<clock_timestamp()-interval '20 seconds' or mawatheeq_private.presence.away is distinct from excluded.away;$q$;
 old_seen text:=$q$'seen',(select coalesce(jsonb_object_agg(p.user_id,p.last_seen),'{}') from mawatheeq_private.presence p),$q$;
 new_seen text:=$q$'seen',(select coalesce(jsonb_object_agg(p.user_id,p.last_seen),'{}') from mawatheeq_private.presence p),
  'away',(select coalesce(jsonb_object_agg(p.user_id,true),'{}') from mawatheeq_private.presence p where p.away),$q$;
begin
 d:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position(old_ping in d)>0 then execute replace(d,old_ping,new_ping);
 elsif position('excluded.away' in d)=0 then raise exception 'daily_request ping is not as expected';
 end if;
 d:=pg_get_functiondef('mawatheeq_private.team_chart()'::regprocedure);
 if position(old_seen in d)>0 and position($q$'away',$q$ in d)=0 then execute replace(d,old_seen,new_seen);
 elsif position($q$'away',$q$ in d)=0 then raise exception 'team_chart is not as expected';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
