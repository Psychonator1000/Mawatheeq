begin;
-- Connection keys (owner, 21 December 2026: «when I ask … to check the files and make the required files without you signing
-- in or me having to be on my pc … also works with any local [assistant] as well»): a key the office's owner makes in
-- «فريق المكتب» ‹ «مفاتيح الربط», with only the permissions ticked, lets a tool outside the app read the office folders
-- (through the office computer's files program, as the app does) and create or complete collection files, with no one
-- signed in. Each key acts as its own limited account (shown in the staff list, disabled with the key), so everything it
-- does goes through the app's own checks and is recorded under its name. The key itself is shown once, kept here only as a
-- fingerprint, and comes in a request header («x-mawatheeq-key») so it need not appear anywhere else.
create table if not exists mawatheeq_private.connection_keys (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(btrim(name)) between 2 and 60),
 key_hash bytea not null unique,
 account_id uuid not null references mawatheeq_private.accounts(id),
 scopes text[] not null check (scopes <@ array['files.read','collections.write']::text[] and cardinality(scopes)>0),
 created_by uuid references mawatheeq_private.accounts(id) on delete set null,
 created_at timestamptz not null default clock_timestamp(),
 last_used_at timestamptz,
 revoked_at timestamptz
);
alter table mawatheeq_private.connection_keys enable row level security;
revoke all on mawatheeq_private.connection_keys from public, anon, authenticated;

/**
 * Who manages keys: one account only (owner, 21 December 2026: «make it so only I see this … no one else … it's for security
 * purposes»), named in the office's settings («connection_keys_owner»), set on the live database and never in this file.
 * With none named, nobody manages keys.
 */
create or replace function mawatheeq_private.keys_manager() returns uuid
language sql stable security definer set search_path = '' as $$
 select nullif(value#>>'{}','')::uuid from public.mawatheeq_settings where key='connection_keys_owner';
$$;
revoke all on function mawatheeq_private.keys_manager() from public, anon, authenticated;

/** The key manager's side: the keys, a new one (its secret shown once), and switching one off. */
create or replace function mawatheeq_private.connection_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; k mawatheeq_private.connection_keys%rowtype; v_key text; v_name text; v_scopes text[]; v_account uuid; v_sections jsonb;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>2000 then raise exception 'الطلب غير صالح.'; end if;
 -- Whether this account sees «مفاتيح الربط» at all.
 if p_action='allowed' then return to_jsonb(actor is not distinct from mawatheeq_private.keys_manager()); end if;
 perform mawatheeq_private.require_access(actor=mawatheeq_private.keys_manager() and exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner'));
 case p_action
 when 'list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'scopes',to_jsonb(x.scopes),'createdAt',x.created_at,'lastUsedAt',x.last_used_at,
    'revokedAt',x.revoked_at,'by',coalesce(nullif(a.display_name,''),a.username,'')) order by x.revoked_at nulls first, x.created_at desc)
   from mawatheeq_private.connection_keys x left join mawatheeq_private.accounts a on a.id=x.created_by),'[]'::jsonb);
 when 'create' then
  v_name:=btrim(regexp_replace(coalesce(p_data->>'name',''),'\s+',' ','g'));
  if length(v_name) not between 2 and 60 then raise exception 'اكتب اسماً للمفتاح.'; end if;
  select coalesce(array_agg(distinct s),'{}') into v_scopes from jsonb_array_elements_text(case when jsonb_typeof(p_data->'scopes')='array' then p_data->'scopes' else '[]' end) s
   where s in ('files.read','collections.write');
  if cardinality(v_scopes)=0 then raise exception 'اختر ما يُسمح للمفتاح به.'; end if;
  v_key:='mwk_'||encode(extensions.gen_random_bytes(32),'hex');
  -- Its own account: no password anyone knows, only the sections its permissions need (collection files not tied to a
  -- case are seen by accounts of all cases: within those sections only, as the app's rule).
  insert into mawatheeq_private.accounts(username,password_hash,must_change_password,display_name)
   values('key-'||encode(extensions.gen_random_bytes(5),'hex'),extensions.crypt(encode(extensions.gen_random_bytes(32),'hex'),extensions.gen_salt('bf',8)),false,v_name||' (مفتاح ربط)')
   returning id into v_account;
  insert into public.mawatheeq_members(user_id,role) values(v_account,'editor');
  v_sections:=to_jsonb(array_remove(array[case when 'files.read'=any(v_scopes) then 'files' end, case when 'collections.write'=any(v_scopes) then 'collections' end],null));
  insert into mawatheeq_private.member_access(user_id,permissions,revision,updated_by)
   values(v_account,jsonb_build_object('sections',v_sections,'caseScope',case when 'collections.write'=any(v_scopes) then 'all' else 'selected' end,'caseIds','[]'::jsonb,'canEdit','collections.write'=any(v_scopes),'canExport',false),1,actor)
   on conflict (user_id) do update set permissions=excluded.permissions,revision=mawatheeq_private.member_access.revision+1,updated_by=actor;
  insert into mawatheeq_private.connection_keys(name,key_hash,account_id,scopes,created_by) values(v_name,extensions.digest(v_key,'sha256'),v_account,v_scopes,actor) returning * into k;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,k.id::text,'connection_key_created');
  return jsonb_build_object('id',k.id,'key',v_key);
 when 'revoke' then
  update mawatheeq_private.connection_keys set revoked_at=coalesce(revoked_at,clock_timestamp()) where id=nullif(p_data->>'id','')::uuid returning * into k;
  if k.id is null then raise exception 'المفتاح غير موجود.'; end if;
  update mawatheeq_private.accounts set enabled=false where id=k.account_id;
  delete from mawatheeq_private.sessions where user_id=k.account_id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,k.id::text,'connection_key_revoked');
  return '{}';
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;
create or replace function public.mawatheeq_connection_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.connection_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;

/**
 * The key's side: the key from the request header («x-mawatheeq-key»), or given with the request by a tool that cannot
 * set headers. Each request runs as the key's own account, through the same checks as the app, in a session that lasts
 * only for that request.
 *  whoami                  the key's name and permissions
 *  files {call,data}       the office folders through the office computer (files.read): bridges, ask (a listing or a
 *                          file only), poll, chunk, finish; as the files page does
 *  collections.files       the collection files and the clients, to check against before creating (collections.write)
 *  collections.save {record}  a collection file created, or completed (collections.write)
 */
create or replace function mawatheeq_private.connect(p_action text, p_data jsonb default '{}', p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text; k mawatheeq_private.connection_keys%rowtype; v_token text; v_out jsonb; v_rec jsonb; v_call text; v_by text;
begin
 v_key:=coalesce(nullif(p_key,''),nullif(btrim(coalesce((nullif(current_setting('request.headers',true),'')::jsonb)->>'x-mawatheeq-key','')),''));
 if v_key is null or v_key !~ '^mwk_[a-f0-9]{64}$' then raise exception 'مفتاح الربط غير صالح.' using errcode='28000'; end if;
 select * into k from mawatheeq_private.connection_keys where key_hash=extensions.digest(v_key,'sha256') and revoked_at is null;
 if k.id is null then raise exception 'مفتاح الربط غير صالح أو أُوقف.' using errcode='28000'; end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>200000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 update mawatheeq_private.connection_keys set last_used_at=clock_timestamp() where id=k.id;
 select coalesce(nullif(a.display_name,''),a.username) into v_by from mawatheeq_private.accounts a where a.id=k.created_by;
 if p_action='whoami' then return jsonb_build_object('name',k.name,'scopes',to_jsonb(k.scopes),'for',v_by); end if;
 -- A session for this request alone, as the key's account.
 v_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into mawatheeq_private.sessions(token_hash,user_id,expires_at,away) values(extensions.digest(v_token,'sha256'),k.account_id,clock_timestamp()+interval '2 minutes',false);
 begin
  case p_action
  when 'files' then
   if not 'files.read'=any(k.scopes) then raise exception 'لا يملك المفتاح قراءة الملفات.' using errcode='42501'; end if;
   v_call:=coalesce(p_data->>'call','');
   if v_call not in ('bridges','ask','poll','chunk','finish') then raise exception 'طلب غير صالح.'; end if;
   if v_call='ask' and coalesce(p_data->'data'->>'kind','') not in ('list','read') then raise exception 'المفتاح يقرأ فقط.' using errcode='42501'; end if;
   v_out:=mawatheeq_private.files_request(v_token, v_call, coalesce(p_data->'data','{}'::jsonb));
  when 'collections.files' then
   if not 'collections.write'=any(k.scopes) then raise exception 'لا يملك المفتاح ملفات التحصيل.' using errcode='42501'; end if;
   v_out:=jsonb_build_object(
    'files',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'revision',r.revision,'archived',r.archived,'payload',r.payload,'updatedAt',r.updated_at)) from mawatheeq_private.department_records r where r.workspace='collections' and r.kind='file'),'[]'::jsonb),
    'clients',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',coalesce(c.payload->>'name',''))) from mawatheeq_private.client_entities c where c.merged_into is null),'[]'::jsonb));
  when 'collections.save' then
   if not 'collections.write'=any(k.scopes) then raise exception 'لا يملك المفتاح ملفات التحصيل.' using errcode='42501'; end if;
   v_rec:=p_data->'record';
   if jsonb_typeof(v_rec) is distinct from 'object' or jsonb_typeof(v_rec->'payload') is distinct from 'object' then raise exception 'بيانات الملف غير صالحة.'; end if;
   -- A collection file only, never archived or moved from here; a new one says who asked for it.
   if coalesce((v_rec->>'revision')::integer,0)=0 and btrim(coalesce(v_rec->'payload'->>'notes',''))='' then
    v_rec:=jsonb_set(v_rec,'{payload,notes}',to_jsonb('أُنشئ بمفتاح الربط «'||k.name||'»'||coalesce(' بطلب من '||v_by,'')||'.'));
   end if;
   v_out:=mawatheeq_private.department_request(v_token,'save_record',jsonb_build_object('workspace','collections','record',
    jsonb_build_object('id',coalesce(nullif(v_rec->>'id',''),gen_random_uuid()::text),'workspace','collections','kind','file','caseId','','subjectId','',
     'payload',v_rec->'payload','revision',coalesce((v_rec->>'revision')::integer,0),'archived',false)));
  else raise exception 'العملية المطلوبة غير متاحة.';
  end case;
 exception when others then
  delete from mawatheeq_private.sessions where token_hash=extensions.digest(v_token,'sha256');
  raise;
 end;
 delete from mawatheeq_private.sessions where token_hash=extensions.digest(v_token,'sha256');
 return v_out;
end $$;
create or replace function public.mawatheeq_connect(p_action text, p_data jsonb default '{}', p_key text default null) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.connect(p_action, p_data, p_key);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
revoke all on function mawatheeq_private.connection_request(text,text,jsonb), public.mawatheeq_connection_request(text,text,jsonb),
 mawatheeq_private.connect(text,jsonb,text), public.mawatheeq_connect(text,jsonb,text) from public;
grant execute on function mawatheeq_private.connection_request(text,text,jsonb), public.mawatheeq_connection_request(text,text,jsonb),
 mawatheeq_private.connect(text,jsonb,text), public.mawatheeq_connect(text,jsonb,text) to anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
