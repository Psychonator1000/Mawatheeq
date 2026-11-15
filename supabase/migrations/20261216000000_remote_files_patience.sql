begin;
-- A big folder (the case folders, 3,199 of them on the office's share) takes the office computer minutes to list: a
-- question it is working on is given fifteen minutes; one nobody took is still closed after two (owner, 15 November
-- 2026: «my egypt side never loads»). Safe to run again.
create or replace function mawatheeq_private.file_tidy() returns void language sql security definer set search_path='' as $$
 delete from mawatheeq_private.file_chunks c using mawatheeq_private.file_requests r where r.id=c.request_id and r.created_at<now()-interval '1 hour';
 update mawatheeq_private.file_requests set status='failed',error='لم يُجب جهاز المكتب في الوقت.',done_at=now()
  where (status='waiting' and created_at<now()-interval '2 minutes') or (status='taken' and taken_at<now()-interval '15 minutes');
$$;
revoke all on function mawatheeq_private.file_tidy() from public,anon,authenticated;
commit;
