begin;
-- «المساعد» (owner, 30 November 2026: «a workspace for my local [assistant] … fallback reader for failed pdfs, Q and A,
-- summary provider, help navigate pages / open pages or filter a page, preset questions … should never leak, adjust,
-- or answer sensitive questions, should never say what it's running on, must only read the database and never edit it,
-- each user retains the same connection»). It runs on one computer of the office («محطة المساعد»), which connects out
-- to the server with its own key, as «برنامج الملفات» does, takes the questions and sends the answers back. It has no
-- way into the database: each question carries only what the person asking may see (gathered here with their own
-- rights), and an answer can only be words, or a page to open with its filters, which the person's own screen opens
-- with their own rights. Each person keeps one conversation, the same on any computer. Safe to run again.

create table if not exists mawatheeq_private.assistant_stations (
  id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 80),
  key_hash bytea not null unique, version text,
  created_by uuid not null references mawatheeq_private.accounts(id), created_at timestamptz not null default now(),
  last_seen timestamptz, revoked_at timestamptz
);
create table if not exists mawatheeq_private.assistant_threads (
  user_id uuid primary key references mawatheeq_private.accounts(id) on delete cascade,
  messages jsonb not null default '[]' check (jsonb_typeof(messages)='array'), updated_at timestamptz not null default now()
);
create table if not exists mawatheeq_private.assistant_requests (
  id uuid primary key default gen_random_uuid(), requester uuid not null references mawatheeq_private.accounts(id),
  kind text not null check (kind in ('ask','read')), question text not null default '' check (length(question)<=4000),
  context jsonb, images jsonb,
  status text not null default 'waiting' check (status in ('waiting','taken','done','failed')),
  answer jsonb, error text,
  created_at timestamptz not null default now(), taken_at timestamptz, done_at timestamptz
);
create index if not exists assistant_requests_open_idx on mawatheeq_private.assistant_requests(status,created_at) where status in ('waiting','taken');
create index if not exists assistant_requests_requester_idx on mawatheeq_private.assistant_requests(requester,created_at);
do $$ declare t text; begin
 foreach t in array array['assistant_stations','assistant_threads','assistant_requests'] loop
  execute format('alter table mawatheeq_private.%I enable row level security',t);
  execute format('revoke all on mawatheeq_private.%I from public,anon,authenticated',t);
 end loop; end $$;

-- Questions nobody answered in three minutes are closed; what was sent with a question is not kept once answered.
create or replace function mawatheeq_private.assistant_tidy() returns void language sql security definer set search_path='' as $$
 update mawatheeq_private.assistant_requests set status='failed',error='لم يُجب المساعد في الوقت.',done_at=now(),context=null,images=null
  where status in ('waiting','taken') and created_at<now()-interval '3 minutes';
 update mawatheeq_private.assistant_requests set context=null,images=null where status in ('done','failed') and (context is not null or images is not null);
$$;
create or replace function mawatheeq_private.assistant_online() returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from mawatheeq_private.assistant_stations where revoked_at is null and last_seen>now()-interval '30 seconds') $$;
-- The last messages of a conversation, at most 40, oldest first.
create or replace function mawatheeq_private.assistant_add(p_user uuid,p_message jsonb) returns void language sql security definer set search_path='' as $$
 insert into mawatheeq_private.assistant_threads(user_id,messages) values(p_user,jsonb_build_array(p_message))
 on conflict (user_id) do update set updated_at=now(),messages=(select coalesce(jsonb_agg(m order by n),'[]') from (
   select m,n from jsonb_array_elements(mawatheeq_private.assistant_threads.messages||jsonb_build_array(p_message)) with ordinality t(m,n)
   order by n desc limit 40) x);
$$;

-- A person of the office (never a client's account): their conversation, a question, its answer.
create or replace function mawatheeq_private.assistant_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; a jsonb; r mawatheeq_private.assistant_requests%rowtype; v_key text; v_id uuid; manage boolean; v_q text; facts jsonb;
begin
 actor:=mawatheeq_private.authorize(p_token); a:=mawatheeq_private.access_for(actor);
 if coalesce(a->>'accountKind','')='client' then raise exception 'لا تملك صلاحية هذه العملية أو السجل.' using errcode='42501'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>2500000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 manage:=exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner') or coalesce(mawatheeq_private.admin_powers(actor) ? 'staff',false);
 perform mawatheeq_private.assistant_tidy();
 case p_action
 when 'state' then
  return jsonb_build_object('online',mawatheeq_private.assistant_online(),'canManage',manage,
   'messages',coalesce((select messages from mawatheeq_private.assistant_threads where user_id=actor),'[]'),
   'stations',case when manage then coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'version',s.version,'lastSeen',s.last_seen,
     'online',coalesce(s.last_seen>now()-interval '30 seconds',false)) order by s.created_at) from mawatheeq_private.assistant_stations s where s.revoked_at is null),'[]') else '[]' end);
 -- The cases this person may see that match what they typed (by the same rules as the register), a few lines each.
 when 'facts' then
  v_q:=left(btrim(coalesce(p_data->>'q','')),80);
  if v_q='' or not mawatheeq_private.can_read_cases(actor) then return '[]'; end if;
  facts:=mawatheeq_private.case_list_request(p_token,jsonb_build_object('filters',jsonb_build_object('search',v_q),'limit',8));
  return coalesce(facts->'rows',facts,'[]');
 when 'ask','read' then
  if not mawatheeq_private.assistant_online() then raise exception 'المساعد غير متاح الآن.'; end if;
  if (select count(*) from mawatheeq_private.assistant_requests where requester=actor and created_at>now()-interval '1 minute')>=12 then
   raise exception 'أسئلة كثيرة في دقيقة واحدة. انتظر قليلاً.'; end if;
  if exists(select 1 from mawatheeq_private.assistant_requests where requester=actor and status in ('waiting','taken')) then
   raise exception 'المساعد يجيب على سؤالك السابق.'; end if;
  v_q:=btrim(coalesce(p_data->>'question',''));
  if p_action='ask' and length(v_q) not between 1 and 2000 then raise exception 'اكتب سؤالاً.'; end if;
  if p_action='read' and (jsonb_typeof(p_data->'images') is distinct from 'array' or jsonb_array_length(p_data->'images') not between 1 and 4
   or length((p_data->'images')::text)>2400000) then raise exception 'صفحات غير صالحة.'; end if;
  insert into mawatheeq_private.assistant_requests(requester,kind,question,context,images)
   values(actor,p_action,v_q,case when jsonb_typeof(p_data->'context')='object' and length((p_data->'context')::text)<=200000 then p_data->'context' end,
    case when p_action='read' then p_data->'images' end) returning * into r;
  if p_action='ask' then perform mawatheeq_private.assistant_add(actor,jsonb_build_object('role','user','text',v_q,'at',now())); end if;
  return jsonb_build_object('id',r.id);
 when 'poll' then
  select * into r from mawatheeq_private.assistant_requests where id=nullif(p_data->>'id','')::uuid and requester=actor;
  if r.id is null then raise exception 'الطلب غير موجود.'; end if;
  return jsonb_build_object('status',r.status,'answer',r.answer,'error',r.error);
 when 'clear' then
  delete from mawatheeq_private.assistant_threads where user_id=actor; return '{}';
 when 'create_station','revoke_station' then
  perform mawatheeq_private.require_access(manage);
  if p_action='revoke_station' then
   update mawatheeq_private.assistant_stations set revoked_at=coalesce(revoked_at,now()) where id=nullif(p_data->>'id','')::uuid;
   insert into public.mawatheeq_audit(actor,record_id,action) values(actor,coalesce(p_data->>'id',''),'assistant_station_revoked');
   return '{}';
  end if;
  if length(btrim(coalesce(p_data->>'name','')))=0 then raise exception 'اكتب اسماً للجهاز.'; end if;
  v_key:=encode(extensions.gen_random_bytes(32),'hex');
  insert into mawatheeq_private.assistant_stations(name,key_hash,created_by) values(left(btrim(p_data->>'name'),80),extensions.digest(v_key,'sha256'),actor) returning id into v_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,v_id::text,'assistant_station_created');
  return jsonb_build_object('id',v_id,'key',v_key);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

-- The station with its key: says it is there, takes the next question (with the conversation so far), answers it.
create or replace function mawatheeq_private.assistant_station(p_key text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare s mawatheeq_private.assistant_stations%rowtype; r mawatheeq_private.assistant_requests%rowtype; v_text text;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' then raise exception 'مفتاح المحطة غير صالح.' using errcode='28000'; end if;
 select * into s from mawatheeq_private.assistant_stations where key_hash=extensions.digest(p_key,'sha256') and revoked_at is null;
 if s.id is null then raise exception 'مفتاح المحطة غير صالح أو أُوقف.' using errcode='28000'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>200000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 update mawatheeq_private.assistant_stations set last_seen=now(),version=left(coalesce(p_data->>'version',version),40) where id=s.id;
 case p_action
 when 'hello' then return jsonb_build_object('name',s.name);
 when 'next' then
  perform mawatheeq_private.assistant_tidy();
  update mawatheeq_private.assistant_requests q set status='taken',taken_at=now()
   where q.id=(select id from mawatheeq_private.assistant_requests where status='waiting' order by created_at limit 1 for update skip locked)
   returning q.* into r;
  if r.id is null then return jsonb_build_object('request',null); end if;
  return jsonb_build_object('request',jsonb_build_object('id',r.id,'kind',r.kind,'question',r.question,'context',r.context,'images',r.images,
   'person',(select display_name from mawatheeq_private.accounts where id=r.requester),
   'history',case when r.kind='ask' then coalesce((select jsonb_agg(m) from (select m from jsonb_array_elements((select messages from mawatheeq_private.assistant_threads where user_id=r.requester)) with ordinality t(m,n) order by n desc limit 13 offset 1) x),'[]') else '[]' end));
 when 'answer','fail' then
  select * into r from mawatheeq_private.assistant_requests where id=nullif(p_data->>'id','')::uuid for update;
  if r.id is null or r.status<>'taken' then raise exception 'الطلب غير موجود أو انتهى.'; end if;
  if p_action='fail' then
   update mawatheeq_private.assistant_requests set status='failed',error=left(coalesce(p_data->>'error','تعذر.'),300),done_at=now(),context=null,images=null where id=r.id;
   return '{}';
  end if;
  if jsonb_typeof(p_data->'answer') is distinct from 'object' then raise exception 'إجابة غير صالحة.'; end if;
  v_text:=left(coalesce(p_data->'answer'->>'text',''),8000);
  update mawatheeq_private.assistant_requests set status='done',answer=p_data->'answer',done_at=now(),context=null,images=null where id=r.id;
  if r.kind='ask' then perform mawatheeq_private.assistant_add(r.requester,jsonb_build_object('role','assistant','text',v_text,
   'open',case when jsonb_typeof(p_data->'answer'->'open')='object' then p_data->'answer'->'open' end,'at',now())); end if;
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

-- A conflict is answered once as «changed elsewhere», never retried without end by the API layer (as every entry point).
create or replace function public.mawatheeq_assistant_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.assistant_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
create or replace function public.mawatheeq_assistant_station(p_key text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.assistant_station(p_key,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.assistant_tidy(),mawatheeq_private.assistant_online(),mawatheeq_private.assistant_add(uuid,jsonb),
 mawatheeq_private.assistant_request(text,text,jsonb),mawatheeq_private.assistant_station(text,text,jsonb),
 public.mawatheeq_assistant_request(text,text,jsonb),public.mawatheeq_assistant_station(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.mawatheeq_assistant_request(text,text,jsonb),public.mawatheeq_assistant_station(text,text,jsonb) to anon,authenticated;
grant execute on function mawatheeq_private.assistant_request(text,text,jsonb),mawatheeq_private.assistant_station(text,text,jsonb) to anon,authenticated;
grant usage on schema mawatheeq_private to anon,authenticated;
notify pgrst,'reload schema';
commit;
