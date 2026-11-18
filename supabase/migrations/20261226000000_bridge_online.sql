begin;
-- The office computer counts as there for ninety seconds after it was last heard from, not thirty (owner, 19 November
-- 2026: «I am connected yet it keeps on failing»): it says it is there every few seconds, but a slow answer from the
-- network share or a browser in the background can leave a gap longer than half a minute, and the page in Egypt then
-- took it for away and refused the download. Safe to run again.
create or replace function mawatheeq_private.file_bridge_json(b mawatheeq_private.file_bridges) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',b.id,'name',b.name,'roots',b.roots,'version',b.version,'lastSeen',b.last_seen,
  'online',coalesce(b.last_seen>now()-interval '90 seconds',false),'createdAt',b.created_at); $$;
revoke all on function mawatheeq_private.file_bridge_json(mawatheeq_private.file_bridges) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
