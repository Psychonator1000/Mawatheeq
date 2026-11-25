begin;
-- Files between branches never again starve the database everyone works on (owner, 25 November 2026: «it was stuck to
-- everyone, even my boss and the other lawyers»): on 25 November about 110 MB of scans and payment orders went from the
-- office computer to Egypt through the database in a morning, its small processor allowance ran out, and every screen of
-- every person timed out for twenty minutes. So:
--  * the tidying of old questions runs at most every 30 seconds, not on every look of every computer (it scanned all of
--    them, thousands, several times a second); the questions themselves stay, the record of who opened what;
--  * the counts it makes have their indexes;
--  * files read from afar go at most two at a time for the whole office, and at most 15 MB in any 10 minutes: beyond
--    that a read is asked to wait («MW429»), and the app waits and asks again by itself. Everything else is never held.
-- Safe to run again.
create table if not exists mawatheeq_private.file_tidy_at (one boolean primary key default true check (one), at timestamptz not null default '-infinity');
insert into mawatheeq_private.file_tidy_at(one) values(true) on conflict do nothing;
alter table mawatheeq_private.file_tidy_at enable row level security;
revoke all on mawatheeq_private.file_tidy_at from public,anon,authenticated;

create index if not exists file_requests_requester_idx on mawatheeq_private.file_requests(requester, created_at);
create index if not exists file_requests_open_idx on mawatheeq_private.file_requests(kind, status) where status in ('waiting','taken');
create index if not exists file_requests_done_idx on mawatheeq_private.file_requests(done_at) where kind='read';

create or replace function mawatheeq_private.file_tidy() returns void
language plpgsql security definer set search_path='' as $$
begin
 -- Once every 30 seconds at most, whoever comes first.
 update mawatheeq_private.file_tidy_at set at=now() where one and at<now()-interval '30 seconds';
 if not found then return; end if;
 delete from mawatheeq_private.file_chunks c using mawatheeq_private.file_requests r where r.id=c.request_id and r.created_at<now()-interval '1 hour';
 update mawatheeq_private.file_requests set status='failed',error='لم يُجب جهاز المكتب في الوقت.',done_at=now()
  where status in ('waiting','taken') and ((status='waiting' and created_at<now()-interval '2 minutes') or (status='taken' and taken_at<now()-interval '15 minutes'));
end $$;
revoke all on function mawatheeq_private.file_tidy() from public,anon,authenticated;

do $$
declare d text;
 old_rate text := $q$  if (select count(*) from mawatheeq_private.file_requests where requester=actor and created_at>now()-interval '1 minute')>=120 then$q$;
 new_rate text := $q$  -- Files read from afar, a few at a time for the whole office: the database is everyone's.
  if p_data->>'kind'='read' and ((select count(*) from mawatheeq_private.file_requests where kind='read' and status in ('waiting','taken'))>=2
   or (select coalesce(sum(size),0) from mawatheeq_private.file_requests where kind='read' and done_at>now()-interval '10 minutes')>15000000) then
   raise exception 'تُنقل الآن ملفات كثيرة بين الفروع؛ يكمل بعد قليل.' using errcode='MW429';
  end if;
  if (select count(*) from mawatheeq_private.file_requests where requester=actor and created_at>now()-interval '1 minute')>=120 then$q$;
 old_poll text := $q$  if p_action='poll' then return$q$;
 -- A question looked at is closed when nobody answered it in time, without waiting for the tidying.
 new_poll text := $q$  if p_action='poll' and ((r.status='waiting' and r.created_at<now()-interval '2 minutes') or (r.status='taken' and r.taken_at<now()-interval '15 minutes')) then
   update mawatheeq_private.file_requests set status='failed',error='لم يُجب جهاز المكتب في الوقت.',done_at=now() where id=r.id returning * into r;
  end if;
  if p_action='poll' then return$q$;
begin
 d := pg_get_functiondef('mawatheeq_private.files_request(text,text,jsonb)'::regprocedure);
 if position('MW429' in d)=0 then
  if position(old_rate in d)=0 or position(old_poll in d)=0 then raise exception 'files_request is not as expected'; end if;
  execute replace(replace(d,old_rate,new_rate),old_poll,new_poll);
 end if;
end $$;
notify pgrst,'reload schema';
commit;
