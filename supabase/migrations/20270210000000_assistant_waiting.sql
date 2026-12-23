begin;
-- The assistant's computer connects by itself when its model program is opened (owner, 23 December 2026: «a plug and play
-- solution where if I run my … it works automatically»). While that program is closed the station says what it waits for
-- instead of being counted as available, and the office manager sees it under «جهاز المساعد». Safe to run again.
alter table mawatheeq_private.assistant_stations add column if not exists waiting text not null default '';
alter table mawatheeq_private.assistant_stations add column if not exists waiting_at timestamptz;
do $do$
declare f text; r text[];
begin
 f:=pg_get_functiondef('mawatheeq_private.assistant_station(text,text,jsonb)'::regprocedure);
 if strpos(f,'waiting_at')=0 then
  foreach r slice 1 in array array[
   array[$a$set last_seen=now(),version=left(coalesce(p_data->>'version',version),40) where id=s.id;$a$,
    $b$set last_seen=case when p_action='waiting' then least(last_seen,now()-interval '31 seconds') else now() end,version=left(coalesce(p_data->>'version',version),40),
  waiting=case when p_action='waiting' and p_data->>'reason' in ('off','key','empty') then p_data->>'reason' else '' end,waiting_at=case when p_action='waiting' then now() end where id=s.id;$b$],
   array[$a$when 'hello' then return jsonb_build_object('name',s.name);$a$,$b$when 'hello','waiting' then return jsonb_build_object('name',s.name);$b$]] loop
   if strpos(f,r[1])=0 then raise exception 'assistant_station: % not found',r[1]; end if;
   f:=replace(f,r[1],r[2]);
  end loop;
  execute f;
 end if;
 f:=pg_get_functiondef('mawatheeq_private.assistant_request(text,text,jsonb)'::regprocedure);
 if strpos(f,'waiting_at')=0 then
  r:=array[$a$'name',s.name,'version',s.version,'lastSeen',s.last_seen,$a$,
   $b$'name',s.name,'version',s.version,'lastSeen',s.last_seen,'waiting',case when s.waiting_at>now()-interval '60 seconds' then s.waiting else '' end,$b$];
  if strpos(f,r[1])=0 then raise exception 'assistant_request: % not found',r[1]; end if;
  execute replace(f,r[1],r[2]);
 end if;
end $do$;
commit;
