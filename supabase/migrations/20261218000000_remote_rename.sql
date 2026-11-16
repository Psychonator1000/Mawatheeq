begin;
-- Naming the day's scans from another branch (owner, 16 November 2026: «can't make me do it in egypt's side?»): a
-- colleague who may change things asks the office computer to rename a file in «المسح اليومي» or a case's folder; the
-- office computer renames it on the share and answers with the name given. Nothing else is written from afar, and the
-- question stays as the record of who renamed what. Safe to run again.
alter table mawatheeq_private.file_requests add column if not exists new_name text check (new_name is null or length(new_name)<=200);
alter table mawatheeq_private.file_requests drop constraint if exists file_requests_kind_check;
alter table mawatheeq_private.file_requests add constraint file_requests_kind_check check (kind in ('list','read','rename'));

create or replace function mawatheeq_private.files_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; r mawatheeq_private.file_requests%rowtype; b mawatheeq_private.file_bridges%rowtype; v_key text; v_id uuid; v_path text; v_to text; manage boolean;
begin
 actor:=mawatheeq_private.authorize(p_token);
 perform mawatheeq_private.require_access(mawatheeq_private.has_section(actor,'files'));
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>10000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 manage:=exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner') or coalesce(mawatheeq_private.admin_powers(actor) ? 'staff',false);
 perform mawatheeq_private.file_tidy();
 case p_action
 when 'bridges' then
  return jsonb_build_object('canManage',manage,'bridges',coalesce((select jsonb_agg(mawatheeq_private.file_bridge_json(x) order by x.last_seen desc nulls last)
   from mawatheeq_private.file_bridges x where x.revoked_at is null),'[]'));
 when 'ask' then
  select * into b from mawatheeq_private.file_bridges where id=nullif(p_data->>'bridgeId','')::uuid and revoked_at is null;
  if b.id is null then raise exception 'جهاز المكتب غير موجود أو أُوقف وصوله.'; end if;
  if coalesce(p_data->>'kind','') not in ('list','read','rename') or coalesce(p_data->>'root','') not in ('inbox','daily','cases','orders') then raise exception 'طلب غير صالح.'; end if;
  v_path:=coalesce(p_data->>'path','');
  if v_path ~ '(^|/)\.\.?(/|$)' or v_path ~ '[\\:*?"<>|]' or v_path ~ '[\x01-\x1f]' then raise exception 'مسار غير صالح.'; end if;
  -- A file renamed from afar: by someone who may change things, in the day's scans or a case's folder only, to a name
  -- that stays in the same folder.
  if p_data->>'kind'='rename' then
   perform mawatheeq_private.require_access(coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
   if p_data->>'root' not in ('daily','cases') then raise exception 'إعادة التسمية عن بُعد في المسح اليومي وملفات القضايا فقط.'; end if;
   v_to:=btrim(coalesce(p_data->>'to',''));
   if v_path='' or length(v_to) not between 1 and 200 or v_to ~ '[\\/:*?"<>|]' or v_to ~ '[\x01-\x1f]' or v_to ~ '^\.' then raise exception 'اسم غير صالح.'; end if;
  end if;
  if (select count(*) from mawatheeq_private.file_requests where requester=actor and created_at>now()-interval '1 minute')>=120 then
   raise exception 'طلبات كثيرة في دقيقة واحدة. انتظر قليلاً.'; end if;
  insert into mawatheeq_private.file_requests(bridge_id,requester,kind,root,path,depth,new_name)
   values(b.id,actor,p_data->>'kind',p_data->>'root',v_path,least(greatest(coalesce((p_data->>'depth')::integer,0),0),4),v_to) returning * into r;
  return jsonb_build_object('id',r.id);
 when 'poll','chunk','finish' then
  select * into r from mawatheeq_private.file_requests where id=nullif(p_data->>'id','')::uuid and requester=actor;
  if r.id is null then raise exception 'الطلب غير موجود.'; end if;
  if p_action='poll' then return jsonb_build_object('status',r.status,'size',r.size,'chunks',r.chunks,'mime',r.mime,'error',r.error); end if;
  if p_action='finish' then delete from mawatheeq_private.file_chunks where request_id=r.id; return '{}'; end if;
  if r.status<>'done' then raise exception 'لم يكتمل الملف بعد.'; end if;
  return jsonb_build_object('data',(select data from mawatheeq_private.file_chunks where request_id=r.id and n=(p_data->>'n')::integer));
 when 'create_bridge','revoke_bridge' then
  perform mawatheeq_private.require_access(manage);
  if p_action='revoke_bridge' then
   update mawatheeq_private.file_bridges set revoked_at=coalesce(revoked_at,now()) where id=nullif(p_data->>'id','')::uuid;
   insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'files_bridge_revoked');
   return '{}';
  end if;
  if length(btrim(coalesce(p_data->>'name','')))=0 then raise exception 'اكتب اسماً لجهاز المكتب.'; end if;
  v_key:=encode(extensions.gen_random_bytes(32),'hex');
  insert into mawatheeq_private.file_bridges(name,key_hash,created_by) values(left(btrim(p_data->>'name'),80),extensions.digest(v_key,'sha256'),actor) returning id into v_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,v_id::text,'files_bridge_created');
  return jsonb_build_object('id',v_id,'key',v_key);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

-- «برنامج الملفات» with its key: says it is there (and which folders it has), takes the questions, sends the answers.
create or replace function mawatheeq_private.files_bridge(p_key text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b mawatheeq_private.file_bridges%rowtype; r mawatheeq_private.file_requests%rowtype; taken jsonb; v_n integer;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'مفتاح جهاز المكتب غير صالح.' using errcode='28000'; end if;
 select * into b from mawatheeq_private.file_bridges where key_hash=extensions.digest(p_key,'sha256') and revoked_at is null;
 if b.id is null then raise exception 'مفتاح جهاز المكتب غير صالح أو أُوقف.' using errcode='28000'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>1500000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 update mawatheeq_private.file_bridges set last_seen=now(),version=left(coalesce(p_data->>'version',version),40),
  roots=case when jsonb_typeof(p_data->'roots')='object' and length((p_data->'roots')::text)<4000 then p_data->'roots' else roots end where id=b.id;
 case p_action
 when 'hello' then return jsonb_build_object('name',b.name);
 when 'next' then
  perform mawatheeq_private.file_tidy();
  with picked as (select id from mawatheeq_private.file_requests where bridge_id=b.id and status='waiting' order by created_at limit 4 for update skip locked),
   took as (update mawatheeq_private.file_requests q set status='taken',taken_at=now() from picked where q.id=picked.id returning q.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'root',root,'path',path,'depth',depth,'to',new_name) order by created_at),'[]') into taken from took;
  return jsonb_build_object('requests',taken,'busy',exists(select 1 from mawatheeq_private.file_requests where bridge_id=b.id and created_at>now()-interval '3 minutes'));
 when 'chunk','done','fail' then
  select * into r from mawatheeq_private.file_requests where id=nullif(p_data->>'id','')::uuid and bridge_id=b.id for update;
  if r.id is null or r.status<>'taken' then raise exception 'الطلب غير موجود أو انتهى.'; end if;
  if p_action='fail' then
   update mawatheeq_private.file_requests set status='failed',error=left(coalesce(p_data->>'error','تعذر.'),300),done_at=now() where id=r.id;
   delete from mawatheeq_private.file_chunks where request_id=r.id; return '{}';
  end if;
  if p_action='chunk' then
   v_n:=(p_data->>'n')::integer;
   if v_n is null or v_n not between 0 and 199 or length(coalesce(p_data->>'data',''))>1100000 or coalesce(p_data->>'data','') !~ '^[A-Za-z0-9+/=]*$' then raise exception 'جزء غير صالح.'; end if;
   insert into mawatheeq_private.file_chunks(request_id,n,data) values(r.id,v_n,p_data->>'data') on conflict (request_id,n) do update set data=excluded.data;
   return '{}';
  end if;
  v_n:=(p_data->>'chunks')::integer;
  if v_n is null or v_n<>(select count(*) from mawatheeq_private.file_chunks where request_id=r.id) then raise exception 'لم تصل كل الأجزاء.'; end if;
  update mawatheeq_private.file_requests set status='done',size=(p_data->>'size')::bigint,chunks=v_n,mime=left(coalesce(p_data->>'mime',''),80),done_at=now() where id=r.id;
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

-- Replaced in place: the grants of 20261215000000_remote_files stay as they were.
notify pgrst,'reload schema';
commit;
