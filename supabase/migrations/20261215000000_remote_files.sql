begin;
-- «الملفات» from another branch (owner, 15 November 2026: «make me see the files and download them here from egypt when I
-- connect my account to the kuwaiti pc»). The folders stay on the office's network share. «برنامج الملفات» on the office
-- computer connects out to the server with its own key and answers what a person elsewhere asks: a folder's listing, or
-- one file. The answer passes through the server in pieces only until it is fetched, and is never kept longer than an
-- hour. Nothing is written, moved or deleted from afar. The requests stay as the record of who looked at what.
-- Safe to run again.

create table if not exists mawatheeq_private.file_bridges (
  id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 80),
  key_hash bytea not null unique, roots jsonb not null default '{}', version text,
  created_by uuid not null references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
  last_seen timestamptz, revoked_at timestamptz
);
create table if not exists mawatheeq_private.file_requests (
  id uuid primary key default gen_random_uuid(), bridge_id uuid not null references mawatheeq_private.file_bridges(id),
  requester uuid not null references mawatheeq_private.accounts(id), kind text not null check (kind in ('list','read')),
  root text not null check (root in ('inbox','daily','cases','orders')), path text not null default '' check (length(path)<=1000),
  depth integer not null default 0 check (depth between 0 and 4),
  status text not null default 'waiting' check (status in ('waiting','taken','done','failed')),
  size bigint, chunks integer, mime text, error text,
  created_at timestamptz not null default now(), taken_at timestamptz, done_at timestamptz
);
create index if not exists file_requests_bridge_idx on mawatheeq_private.file_requests(bridge_id,status,created_at);
create table if not exists mawatheeq_private.file_chunks (
  request_id uuid not null references mawatheeq_private.file_requests(id) on delete cascade, n integer not null check (n between 0 and 199),
  data text not null, primary key (request_id,n)
);
do $$ declare t text; begin
 foreach t in array array['file_bridges','file_requests','file_chunks'] loop
  execute format('alter table mawatheeq_private.%I enable row level security',t);
  execute format('revoke all on mawatheeq_private.%I from public,anon,authenticated',t);
 end loop; end $$;

-- Answers left behind: pieces older than an hour go, and a question nobody answered within two minutes is closed.
create or replace function mawatheeq_private.file_tidy() returns void language sql security definer set search_path='' as $$
 delete from mawatheeq_private.file_chunks c using mawatheeq_private.file_requests r where r.id=c.request_id and r.created_at<now()-interval '1 hour';
 update mawatheeq_private.file_requests set status='failed',error='لم يُجب جهاز المكتب في الوقت.',done_at=now()
  where status in ('waiting','taken') and created_at<now()-interval '2 minutes';
$$;

create or replace function mawatheeq_private.file_bridge_json(b mawatheeq_private.file_bridges) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',b.id,'name',b.name,'roots',b.roots,'version',b.version,'lastSeen',b.last_seen,
  'online',coalesce(b.last_seen>now()-interval '30 seconds',false),'createdAt',b.created_at); $$;

-- A person with «الملفات»: the office computers that answer, a question to one of them, its answer piece by piece.
create or replace function mawatheeq_private.files_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; r mawatheeq_private.file_requests%rowtype; b mawatheeq_private.file_bridges%rowtype; v_key text; v_id uuid; v_path text; manage boolean;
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
  if coalesce(p_data->>'kind','') not in ('list','read') or coalesce(p_data->>'root','') not in ('inbox','daily','cases','orders') then raise exception 'طلب غير صالح.'; end if;
  v_path:=coalesce(p_data->>'path','');
  if v_path ~ '(^|/)\.\.?(/|$)' or v_path ~ '[\\:*?"<>|]' or v_path ~ '[\x01-\x1f]' then raise exception 'مسار غير صالح.'; end if;
  if (select count(*) from mawatheeq_private.file_requests where requester=actor and created_at>now()-interval '1 minute')>=120 then
   raise exception 'طلبات كثيرة في دقيقة واحدة. انتظر قليلاً.'; end if;
  insert into mawatheeq_private.file_requests(bridge_id,requester,kind,root,path,depth)
   values(b.id,actor,p_data->>'kind',p_data->>'root',v_path,least(greatest(coalesce((p_data->>'depth')::integer,0),0),4)) returning * into r;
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
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'root',root,'path',path,'depth',depth) order by created_at),'[]') into taken from took;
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

create or replace function public.mawatheeq_files_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select mawatheeq_private.files_request(p_token,p_action,p_data); $$;
create or replace function public.mawatheeq_files_bridge(p_key text,p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select mawatheeq_private.files_bridge(p_key,p_action,p_data); $$;
revoke all on function mawatheeq_private.file_tidy(),mawatheeq_private.file_bridge_json(mawatheeq_private.file_bridges),
 mawatheeq_private.files_request(text,text,jsonb),mawatheeq_private.files_bridge(text,text,jsonb),
 public.mawatheeq_files_request(text,text,jsonb),public.mawatheeq_files_bridge(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.files_request(text,text,jsonb),mawatheeq_private.files_bridge(text,text,jsonb),
 public.mawatheeq_files_request(text,text,jsonb),public.mawatheeq_files_bridge(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
