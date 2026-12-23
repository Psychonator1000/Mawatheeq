begin;
-- A case's papers for whoever may open the case (owner, 23 December 2026: «Open documents by case»), without the
-- «الملفات» workspace: its own folders of Al Jasim and Wafi and the loose Wafi papers carrying its code, to read only.
-- * Every question names its case; the server checks that the account may open the case, and that the folder or paper is
--   the case's, before the office computer is asked. No other folder is listed or read, and nothing is written.
-- * Folders and papers not named exactly by the code are known from the names («case_paper_names»), kept here by code when
--   someone with «الملفات» opens a case's papers. Others are told their own case's lines only, never the list.
-- * Insurance cases repeat the numbers of ordinary cases: such a number opens the ordinary case's folder to the ordinary
--   case alone; an insurance case has «ت-» and its number.
-- Safe to run again.
create table if not exists mawatheeq_private.case_paper_names (
 place text not null check (place in ('jasim','wafi')), key text not null, name text not null,
 dir boolean not null, size bigint not null default 0, modified bigint not null default 0, primary key(place,key,name));
create table if not exists mawatheeq_private.case_paper_lists (place text primary key check (place in ('jasim','wafi')), hash text not null, at timestamptz not null default now());
alter table mawatheeq_private.case_paper_names enable row level security;
alter table mawatheeq_private.case_paper_lists enable row level security;
revoke all on mawatheeq_private.case_paper_names,mawatheeq_private.case_paper_lists from public,anon,authenticated;
alter table mawatheeq_private.file_requests add column if not exists case_id text;

do $$ begin
 if not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='mawatheeq_private' and p.proname='files_request_desk') then
  alter function mawatheeq_private.files_request(text,text,jsonb) rename to files_request_desk;
 end if;
end $$;

-- Where Wafi's case folders lie inside the scanner's share (WAFI_DIR in lib/file-room.ts).
create or replace function mawatheeq_private.wafi_dir() returns text language sql immutable set search_path='' as $$ select 'اسكان بالاكواد متدوال/أكواد متداول الوافي' $$;

-- Whether a number on a case is no other person's: someone held to some cases cannot reach another case's folder by typing
-- its number on one of their own.
create or replace function mawatheeq_private.case_number_free(actor uuid,p_case text,p_field text,p_number text,p_insured boolean) returns boolean
language sql stable set search_path='' as $$
 select not exists(select 1 from public.mawatheeq_cases o where o.id<>p_case
  and case p_field when 'code' then btrim(o.payload->>'code')=p_number and (coalesce(o.payload->>'insurance','') not in ('','false'))=p_insured
   when 'code2' then substring(o.payload->>'code2' from '[0-9]+')=p_number else btrim(o.payload->>'autoNumber')=p_number end
  and not mawatheeq_private.can_case(actor,o.id)) $$;
-- The keys a case's papers go by: «j:» Al Jasim, «t:» insurance, «w:» Wafi, «n:» automated number.
create or replace function mawatheeq_private.case_paper_keys(actor uuid,p_case text) returns table(key text)
language plpgsql stable set search_path='' as $$
declare c jsonb; everything boolean; v_code text; v_two text; v_letter text; v_auto text; insured boolean;
begin
 select payload into c from public.mawatheeq_cases where id=p_case;
 if c is null then return; end if;
 everything:=mawatheeq_private.access_for(actor)->>'caseScope'='all';
 v_code:=btrim(translate(coalesce(c->>'code',''),'٠١٢٣٤٥٦٧٨٩','0123456789'));
 insured:=coalesce(c->>'insurance','') not in ('','false');
 if v_code ~ '^[0-9]{1,9}$' and (everything or mawatheeq_private.case_number_free(actor,p_case,'code',v_code,insured)) then
  if insured then key:='t:'||v_code; return next; end if;
  if not insured or not exists(select 1 from public.mawatheeq_cases o where o.payload->>'code'=c->>'code' and coalesce(o.payload->>'insurance','') in ('','false')) then
   key:='j:'||v_code; return next; end if;
 end if;
 v_two:=btrim(translate(coalesce(c->>'code2',''),'٠١٢٣٤٥٦٧٨٩','0123456789'));
 v_letter:=coalesce(nullif(btrim(coalesce(c->>'code2Letter','')),''),btrim(substring(v_two from '^[^0-9]*')));
 v_two:=btrim(substring(v_two from '[0-9].*$'));
 if v_two ~ '^[0-9]{1,5}$' and coalesce(v_letter,'') in ('','و') and (everything or mawatheeq_private.case_number_free(actor,p_case,'code2',v_two,null)) then key:='w:'||v_two; return next; end if;
 v_auto:=btrim(translate(coalesce(c->>'autoNumber',''),'٠١٢٣٤٥٦٧٨٩','0123456789'));
 if v_auto ~ '^[0-9]{6,12}$' and (everything or mawatheeq_private.case_number_free(actor,p_case,'auto',v_auto,null)) then key:='n:'||v_auto; return next; end if;
end $$;

-- A case's folders: named by its code («sure» false: perhaps not made), or known to carry it.
create or replace function mawatheeq_private.case_paper_folders(actor uuid,p_case text) returns table(place text,name text,sure boolean)
language sql stable set search_path='' as $$
 with k as (select key from mawatheeq_private.case_paper_keys(actor,p_case)), f as (
  select 'jasim' as place,substr(key,3) as name,false as sure from k where key like 'j:%'
  union all select 'jasim','ت-'||substr(key,3),false from k where key like 't:%'
  union all select 'wafi',substr(key,3),false from k where key like 'w:%'
  union all select n.place,n.name,true from mawatheeq_private.case_paper_names n join k on k.key=n.key where n.dir)
 select f.place,f.name,bool_or(f.sure) from f group by 1,2 $$;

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
 if not mawatheeq_private.has_section(actor,'files') then return mawatheeq_private.case_papers_request(actor,p_action,p_data); end if;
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

revoke all on function mawatheeq_private.files_request_desk(text,text,jsonb),mawatheeq_private.case_papers_request(uuid,text,jsonb),mawatheeq_private.case_paper_folders(uuid,text),
 mawatheeq_private.case_paper_keys(uuid,text),mawatheeq_private.case_number_free(uuid,text,text,text,boolean),mawatheeq_private.wafi_dir(),mawatheeq_private.files_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.files_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
