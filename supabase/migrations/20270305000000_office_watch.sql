-- The office computer that answers for the files, when it goes quiet (owner, 29 December 2026: «Build offline alert»): the
-- owner is told in the app five minutes after its last word and when it is back, and a case's papers say since when.
-- Nothing new is kept: `file_bridges.last_seen` is written by the office computer's own questions.

-- Told to one account alone, the one named in the settings as `connection_keys_owner`; anyone else's app hears «not for
-- you» once and does not ask again.
create or replace function mawatheeq_private.office_watch(p_actor uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when p_actor is distinct from mawatheeq_private.keys_manager() then jsonb_build_object('mine',false)
  else jsonb_build_object('mine',true)||coalesce((select jsonb_build_object('name',b.name,'seen',b.last_seen,'away',b.last_seen<now()-interval '5 minutes')
   from mawatheeq_private.file_bridges b where b.revoked_at is null and b.last_seen is not null order by b.last_seen desc limit 1),'{}') end $$;
revoke all on function mawatheeq_private.office_watch(uuid) from public,anon,authenticated;

create or replace function mawatheeq_private.case_papers_request(actor uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare v_case text; r mawatheeq_private.file_requests%rowtype; b mawatheeq_private.file_bridges%rowtype; v_path text; v_rel text; v_place text; v_kind text; v_first text;
begin
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>10000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 if p_action in ('poll','chunk','finish') then
  select * into r from mawatheeq_private.file_requests where id=nullif(p_data->>'id','')::uuid and requester=actor and case_id is not null;
  v_case:=r.case_id;
 else v_case:=nullif(p_data->>'caseId',''); end if;
 -- Without a case, only «الملفات» asks; a client's own account never does.
 perform mawatheeq_private.require_access(v_case is not null and coalesce(mawatheeq_private.access_for(actor)->>'accountKind','')<>'client' 
  and exists(select 1 from public.mawatheeq_cases where id=v_case) and mawatheeq_private.can_case(actor,v_case));
 perform mawatheeq_private.file_tidy();
 case p_action
 when 'bridges' then
  return jsonb_build_object('canManage',false,'bridges',coalesce((select jsonb_agg(mawatheeq_private.file_bridge_json(x) order by x.last_seen desc nulls last)
   from mawatheeq_private.file_bridges x where x.revoked_at is null and x.last_seen>now()-interval '90 seconds'),'[]'));
 when 'case_folder' then
  return jsonb_build_object(
   -- Its last word, and whether it is there now (then it is this folder that it does not reach).
   'seen',(select max(x.last_seen) from mawatheeq_private.file_bridges x where x.revoked_at is null),
   'on',exists(select 1 from mawatheeq_private.file_bridges x where x.revoked_at is null and x.last_seen>now()-interval '90 seconds'),
   'bridge',(select mawatheeq_private.file_bridge_json(x) from mawatheeq_private.file_bridges x where x.revoked_at is null and x.last_seen>now()-interval '90 seconds'
     and coalesce((x.roots->'cases'->>'ok')::boolean,false) order by x.last_seen desc limit 1),
   'folders',(select coalesce(jsonb_agg(jsonb_build_object('place',f.place,'name',f.name,'sure',f.sure) order by f.place,f.sure,f.name),'[]') from mawatheeq_private.case_paper_folders(actor,v_case) f),
   'loose',(select coalesce(jsonb_agg(distinct jsonb_build_object('name',n.name,'size',n.size,'modified',n.modified)),'[]') from mawatheeq_private.case_paper_names n
     where n.place='wafi' and not n.dir and n.key in (select key from mawatheeq_private.case_paper_keys(actor,v_case))));
 when 'ask' then
  select * into b from mawatheeq_private.file_bridges where id=nullif(p_data->>'bridgeId','')::uuid and revoked_at is null;
  if b.id is null then raise exception 'جهاز المكتب غير موجود أو أُوقف وصوله.'; end if;
  v_kind:=coalesce(p_data->>'kind',''); v_path:=coalesce(p_data->>'path','');
  if v_kind not in ('list','read') then raise exception 'مستندات القضية للعرض فقط من هنا.' using errcode='42501'; end if;
  if v_path='' or v_path ~ '(^|/)\.\.?(/|$)' or v_path ~ '//' or v_path ~ '[\\:*?"<>|]' or v_path ~ '[\x01-\x1f]' then raise exception 'مسار غير صالح.'; end if;
  if p_data->>'root'='cases' then v_place:='jasim'; v_rel:=v_path;
  elsif p_data->>'root'='inbox' and starts_with(v_path,mawatheeq_private.wafi_dir()||'/') then v_place:='wafi'; v_rel:=substr(v_path,length(mawatheeq_private.wafi_dir())+2);
  end if;
  v_first:=split_part(coalesce(v_rel,''),'/',1);
  perform mawatheeq_private.require_access(v_first<>'' and (
   -- One of the case's folders, or a paper in it.
   (((v_kind='list' and v_rel=v_first) or (v_kind='read' and v_rel<>v_first and split_part(v_rel,'/',2)<>''))
     and exists(select 1 from mawatheeq_private.case_paper_folders(actor,v_case) f where f.place=v_place and f.name=v_first))
   -- A loose Wafi paper carrying its code.
   or (v_kind='read' and v_place='wafi' and v_rel=v_first and exists(select 1 from mawatheeq_private.case_paper_names n
     where n.place='wafi' and not n.dir and n.name=v_first and n.key in (select key from mawatheeq_private.case_paper_keys(actor,v_case))))));
  -- Files read from afar, a few at a time for the whole office, as in «الملفات».
  if v_kind='read' and ((select count(*) from mawatheeq_private.file_requests where kind='read' and status in ('waiting','taken'))>=2
   or (select coalesce(sum(size),0) from mawatheeq_private.file_requests where kind='read' and done_at>now()-interval '10 minutes')>15000000) then
   raise exception 'تُنقل الآن ملفات كثيرة بين الفروع؛ يكمل بعد قليل.' using errcode='MW429';
  end if;
  if (select count(*) from mawatheeq_private.file_requests where requester=actor and created_at>now()-interval '1 minute')>=120 then
   raise exception 'طلبات كثيرة في دقيقة واحدة. انتظر قليلاً.'; end if;
  insert into mawatheeq_private.file_requests(bridge_id,requester,kind,root,path,depth,case_id) values(b.id,actor,v_kind,p_data->>'root',v_path,0,v_case) returning * into r;
  return jsonb_build_object('id',r.id);
 when 'poll' then
  if (r.status='waiting' and r.created_at<now()-interval '2 minutes') or (r.status='taken' and r.taken_at<now()-interval '15 minutes') then
   update mawatheeq_private.file_requests set status='failed',error='لم يُجب جهاز المكتب في الوقت.',done_at=now() where id=r.id returning * into r;
  end if;
  return jsonb_build_object('status',r.status,'size',r.size,'chunks',r.chunks,'mime',r.mime,'error',r.error);
 when 'chunk' then
  if r.status<>'done' then raise exception 'لم يكتمل الملف بعد.'; end if;
  return jsonb_build_object('data',(select data from mawatheeq_private.file_chunks where request_id=r.id and n=(p_data->>'n')::integer));
 when 'finish' then delete from mawatheeq_private.file_chunks where request_id=r.id; return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

create or replace function mawatheeq_private.files_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; result jsonb; v_place text;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_action='office_watch' then return mawatheeq_private.office_watch(actor); end if;
 -- A case's own papers are asked for only when no office computer answers: the answer says since when, to everyone alike.
 if p_action='case_folder' or not mawatheeq_private.has_section(actor,'files') then return mawatheeq_private.case_papers_request(actor,p_action,p_data); end if;
 if p_action='names' then
  -- The names lying in one of the two places by the codes they carry, replaced whole.
  v_place:=coalesce(p_data->>'place','');
  if v_place not in ('jasim','wafi') or coalesce(p_data->>'hash','') !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_data->'rows') is distinct from 'array'
   or jsonb_array_length(p_data->'rows')>30000 or length(p_data::text)>6000000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
  perform pg_advisory_xact_lock(hashtext('case-paper-names-'||v_place));
  delete from mawatheeq_private.case_paper_names where place=v_place;
  insert into mawatheeq_private.case_paper_names(place,key,name,dir,size,modified)
   select v_place,k,x->>'n',coalesce((x->>'d')::boolean,false),coalesce((x->>'s')::numeric,0)::bigint,coalesce((x->>'m')::numeric,0)::bigint
   from jsonb_array_elements(p_data->'rows') x cross join lateral jsonb_array_elements_text(x->'k') k
   where k ~ '^[jwtn]:[0-9]{1,12}$' and length(coalesce(x->>'n','')) between 1 and 400 and x->>'n' !~ '[/\\]' on conflict do nothing;
  insert into mawatheeq_private.case_paper_lists(place,hash,at) values(v_place,p_data->>'hash',now()) on conflict(place) do update set hash=excluded.hash,at=excluded.at;
  return '{}';
 end if;
 result:=mawatheeq_private.files_request_desk(p_token,p_action,p_data);
 if p_action='bridges' then
  result:=result||jsonb_build_object('names',(select coalesce(jsonb_object_agg(l.place,jsonb_build_object('hash',l.hash,'recent',l.at>now()-interval '10 minutes')),'{}') from mawatheeq_private.case_paper_lists l));
 end if;
 return result;
end $$;
