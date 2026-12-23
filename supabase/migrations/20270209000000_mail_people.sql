-- Mail opens like the chat, on its own and not inside a section (owner, 23 December 2026: «make it open like the chat one by
-- default without tying it to a workspace»). A person's mail window holds their own mailboxes, the mailboxes a colleague on
-- leave handed over with their work, the ones they were added to as a reader, and the shared mailboxes of their sections.
-- Who sees a colleague's mail is no longer set section by section: the handover carries it («also keep the email open for
-- them»), or the mailbox's owner adds readers of its incoming mail («add people into the same email to read the incoming ones»).
begin;
alter table mawatheeq_private.work_handovers add column if not exists include_mail boolean not null default false;
-- A personal mailbox belongs to no section; a shared one may be for a section, or only for the people added to it.
alter table mawatheeq_private.mail_accounts alter column workspace drop not null;
update mawatheeq_private.mail_accounts set workspace=null where owner_id is not null;
create unique index if not exists mail_accounts_owner_address on mawatheeq_private.mail_accounts(coalesce(owner_id,'00000000-0000-0000-0000-000000000000'::uuid),address) where workspace is null;
create table if not exists mawatheeq_private.mail_members(
 account_id uuid not null references mawatheeq_private.mail_accounts(id) on delete cascade,
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 added_by uuid references mawatheeq_private.accounts(id) on delete set null,
 added_at timestamptz not null default now(),
 primary key(account_id,user_id));
create index if not exists mail_members_user on mawatheeq_private.mail_members(user_id);
alter table mawatheeq_private.mail_members enable row level security;
revoke all on mawatheeq_private.mail_members from public,anon,authenticated;

-- Mail is there for every member of the staff, like the chat, unless it is switched off for the account; never for clients.
create or replace function mawatheeq_private.mail_on(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from mawatheeq_private.accounts where id=p_user and enabled)
  and coalesce(mawatheeq_private.access_for(p_user)->>'accountKind','')<>'client' and not mawatheeq_private.view_hidden(p_user,'ws:mail');
$$;

-- Why a mailbox opens for a person: «own», «handover», «shared» (its section), «member» (added to read it), or «admin», the
-- office's owner, who may read every mailbox but whose own window does not fill with other people's mail.
create or replace function mawatheeq_private.mail_via(p_user uuid,p_account uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare a mawatheeq_private.mail_accounts%rowtype;
begin
 select * into a from mawatheeq_private.mail_accounts where id=p_account;
 if a.id is null or not mawatheeq_private.mail_on(p_user) then return ''; end if;
 if a.owner_id=p_user then return 'own'; end if;
 if a.owner_id is not null and exists(select 1 from mawatheeq_private.work_handovers h where h.from_user=a.owner_id and h.to_user=p_user and h.include_mail
  and h.status='active' and h.starts<=mawatheeq_private.kuwait_today() and (h.ends is null or h.ends>=mawatheeq_private.kuwait_today())) then return 'handover'; end if;
 if a.owner_id is null and a.workspace is not null and mawatheeq_private.mail_can_open(p_user,a.workspace) then return 'shared'; end if;
 if exists(select 1 from mawatheeq_private.mail_members where account_id=a.id and user_id=p_user) then return 'member'; end if;
 return case when mawatheeq_private.mail_is_owner(p_user) then 'admin' else '' end;
end $$;

create or replace function mawatheeq_private.mail_rights(p_user uuid,p_account uuid) returns text[]
language plpgsql stable security definer set search_path='' as $$
declare via text:=mawatheeq_private.mail_via(p_user,p_account);
begin
 if via='' then return '{}'; end if;
 if via in ('own','admin') or mawatheeq_private.mail_is_owner(p_user) then return array['inbox','sent','send']; end if;
 if via='member' then return array['inbox']; end if;
 return array['inbox','sent']||case when coalesce((mawatheeq_private.access_for(p_user)->>'canEdit')::boolean,false) then array['send'] else '{}'::text[] end;
end $$;

create or replace function mawatheeq_private.mail_account_json(a mawatheeq_private.mail_accounts,p_user uuid,p_full boolean) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',a.id,'workspace',coalesce(a.workspace,''),'ownerId',coalesce(a.owner_id::text,''),'ownerName',coalesce(mawatheeq_private.mail_person(a.owner_id),''),
  'label',a.label,'address',a.address,'displayName',a.display_name,'provider',a.provider,'active',a.active,'canSend',a.smtp_host<>'',
  'lastSyncAt',a.last_sync_at,'lastError',a.last_error,'lastErrorAt',a.last_error_at,'revision',a.revision,'markSeen',a.mark_seen,
  'via',mawatheeq_private.mail_via(p_user,a.id),'rights',to_jsonb(mawatheeq_private.mail_rights(p_user,a.id)))
 ||case when p_full then jsonb_build_object('imapHost',a.imap_host,'imapPort',a.imap_port,'imapSecurity',a.imap_security,'smtpHost',a.smtp_host,'smtpPort',a.smtp_port,
  'username',a.username,'sentFolder',a.sent_folder,'sinceDays',a.since_days,
  'members',(select coalesce(jsonb_agg(m.user_id),'[]') from mawatheeq_private.mail_members m where m.account_id=a.id),
  'handedTo',(select coalesce(jsonb_agg(jsonb_build_object('name',mawatheeq_private.mail_person(h.to_user),'ends',h.ends)),'[]') from mawatheeq_private.work_handovers h
   where h.from_user=a.owner_id and h.include_mail and h.status='active' and h.starts<=mawatheeq_private.kuwait_today() and (h.ends is null or h.ends>=mawatheeq_private.kuwait_today()))) else '{}'::jsonb end;
$$;

create or replace function mawatheeq_private.mail_request(p_token text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; admin boolean; a mawatheeq_private.mail_accounts%rowtype; m mawatheeq_private.mail_messages%rowtype; v_folder text; v_q text; v_limit integer; v_ids uuid[]; v_one uuid; result jsonb;
begin
 actor:=mawatheeq_private.authorize(p_token);
 perform set_config('request.jwt.claim.sub',actor::text,true);
 admin:=mawatheeq_private.mail_admin(p_token,actor);
 case p_action
 when 'context' then
  return jsonb_build_object('me',actor,'admin',admin,'on',mawatheeq_private.mail_on(actor),
   'accounts',(select coalesce(jsonb_agg(mawatheeq_private.mail_account_json(x,actor,admin or x.owner_id=actor) order by (x.owner_id=actor) desc nulls last,x.label,x.address),'[]') from mawatheeq_private.mail_accounts x
     where admin or cardinality(mawatheeq_private.mail_rights(actor,x.id))>0),
   -- Colleagues, for whose mailbox it is and who is added to read it.
   'members',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',coalesce(nullif(x.display_name,''),x.username),'username',x.username) order by coalesce(nullif(x.display_name,''),x.username)),'[]')
     from mawatheeq_private.accounts x join public.mawatheeq_members mm on mm.user_id=x.id where mawatheeq_private.mail_on(x.id)),
   -- Windows opened before mail left the sections still read this until they are refreshed.
   'workspaces','[]'::jsonb);

 when 'counts' then
  -- Unread incoming mail for the envelope: one's own window only. Messages fetched on a mailbox's first sync count as already read.
  with mine as (select x.id from mawatheeq_private.mail_accounts x where x.active and mawatheeq_private.mail_via(actor,x.id) not in ('','admin')),
  unread as (select mm.* from mawatheeq_private.mail_messages mm join mine on mine.id=mm.account_id
   where mm.folder='inbox' and not mm.initial and not exists(select 1 from mawatheeq_private.mail_reads rr where rr.message_id=mm.id and rr.user_id=actor))
  select jsonb_build_object('total',(select count(*) from unread),'byWorkspace','{}'::jsonb,
   'latest',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'accountId',u.account_id,'fromName',u.from_name,'fromAddr',u.from_addr,'subject',u.subject,'sentAt',u.sent_at) order by u.sent_at desc),'[]')
     from (select * from unread order by sent_at desc limit 8) u),
   'errors',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'address',x.address,'error',x.last_error)),'[]') from mawatheeq_private.mail_accounts x
     where x.active and x.last_error<>'' and (x.owner_id=actor or (admin and x.id in (select id from mine)))))
  into result;
  return result;

 when 'list' then
  perform mawatheeq_private.require_access(mawatheeq_private.mail_on(actor));
  v_folder:=coalesce(nullif(p_data->>'folder',''),'inbox');
  v_q:=nullif(btrim(coalesce(p_data->>'q','')),'');
  if v_q is not null then v_q:='%'||replace(replace(replace(left(v_q,200),'\','\\'),'%','\%'),'_','\_')||'%'; end if;
  v_limit:=least(greatest(coalesce((p_data->>'limit')::integer,50),1),200);
  v_one:=nullif(p_data->>'accountId','')::uuid;
  perform mawatheeq_private.require_access(v_one is null or cardinality(mawatheeq_private.mail_rights(actor,v_one))>0);
  -- All of one's own window together; a colleague's mailbox the office's owner may read only when it is chosen.
  return (with acc as materialized (
    select ac.id,mawatheeq_private.mail_rights(actor,ac.id) rights from mawatheeq_private.mail_accounts ac
    where case when v_one is null then mawatheeq_private.mail_via(actor,ac.id) not in ('','admin') else ac.id=v_one end),
   pick as (
    select mm,mm.sent_at s,mm.id i from mawatheeq_private.mail_messages mm join acc on acc.id=mm.account_id
    where (v_folder='all' or mm.folder=v_folder) and mm.folder=any(acc.rights)
     and (v_q is null or mm.subject ilike v_q or mm.from_addr ilike v_q or mm.from_name ilike v_q or mm.snippet ilike v_q or mm.to_list::text ilike v_q)
     and (coalesce(p_data->>'filter','')='' or (p_data->>'filter'='unread' and mm.folder='inbox' and not mm.initial and not exists(select 1 from mawatheeq_private.mail_reads rr where rr.message_id=mm.id and rr.user_id=actor))
       or (p_data->>'filter'='open' and mm.folder='inbox' and mm.state='open') or (p_data->>'filter'='mine' and mm.assigned_to=actor))
     and (coalesce(p_data->>'before','')='' or mm.sent_at<(p_data->>'before')::timestamptz)
    order by mm.sent_at desc,mm.id limit v_limit)
   select coalesce(jsonb_agg(mawatheeq_private.mail_summary_json(pick.mm,actor) order by pick.s desc,pick.i),'[]') from pick);

 when 'get' then
  select * into m from mawatheeq_private.mail_messages where id=(p_data->>'id')::uuid;
  perform mawatheeq_private.require_access(m.id is not null and m.folder=any(mawatheeq_private.mail_rights(actor,m.account_id)));
  if m.folder='inbox' then
   insert into mawatheeq_private.mail_reads(message_id,user_id) values(m.id,actor) on conflict do nothing;
   -- Read in the original mailbox only when someone who answers from it reads it: a reader or the office's owner looking in leaves it as it was.
   if mawatheeq_private.mail_via(actor,m.account_id) in ('own','handover','shared') then perform mawatheeq_private.mail_queue_seen(array[m.id],true); end if;
  end if;
  return mawatheeq_private.mail_summary_json(m,actor)||jsonb_build_object('cc',m.cc_list,'replyTo',m.reply_to,'messageId',m.message_id,'inReplyTo',m.in_reply_to,
   'text',m.body_text,'html',m.body_html,'attachmentList',m.attachments,'note',m.note,'canSend','send'=any(mawatheeq_private.mail_rights(actor,m.account_id)),
   -- Who may follow it up: the people this mailbox opens for.
   'people',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',mawatheeq_private.mail_person(x.id)) order by mawatheeq_private.mail_person(x.id)),'[]')
     from mawatheeq_private.accounts x where x.enabled and m.folder=any(mawatheeq_private.mail_rights(x.id,m.account_id))),
   'readBy',(select coalesce(jsonb_agg(jsonb_build_object('name',mawatheeq_private.mail_person(rr.user_id),'at',rr.read_at) order by rr.read_at),'[]') from mawatheeq_private.mail_reads rr where rr.message_id=m.id));

 when 'mark' then
  if jsonb_typeof(p_data->'ids')<>'array' then raise exception 'بيانات غير صالحة.'; end if;
  v_ids:=array(select mm.id from mawatheeq_private.mail_messages mm where mm.id in (select (y#>>'{}')::uuid from jsonb_array_elements(p_data->'ids') y)
   and mm.folder='inbox' and 'inbox'=any(mawatheeq_private.mail_rights(actor,mm.account_id)));
  if coalesce((p_data->>'read')::boolean,true) then
   insert into mawatheeq_private.mail_reads(message_id,user_id) select x,actor from unnest(v_ids) x on conflict do nothing;
  else
   delete from mawatheeq_private.mail_reads where user_id=actor and message_id=any(v_ids);
   update mawatheeq_private.mail_messages set initial=false where id=any(v_ids) and initial;
  end if;
  perform mawatheeq_private.mail_queue_seen(array(select mm.id from mawatheeq_private.mail_messages mm where mm.id=any(v_ids)
   and mawatheeq_private.mail_via(actor,mm.account_id) in ('own','handover','shared')),coalesce((p_data->>'read')::boolean,true));
  return jsonb_build_object('ok',true);

 when 'set_state' then
  select * into m from mawatheeq_private.mail_messages where id=(p_data->>'id')::uuid;
  perform mawatheeq_private.require_access(m.id is not null and m.folder=any(mawatheeq_private.mail_rights(actor,m.account_id))
   and coalesce((mawatheeq_private.access_for(actor)->>'canEdit')::boolean,false));
  if coalesce(p_data->>'assignedTo','')<>'' and not (m.folder=any(mawatheeq_private.mail_rights((p_data->>'assignedTo')::uuid,m.account_id))) then raise exception 'اختر موظفاً يُفتح له هذا البريد.'; end if;
  update mawatheeq_private.mail_messages set state=case when p_data ? 'state' then coalesce(nullif(p_data->>'state',''),state) else state end,
   assigned_to=case when p_data ? 'assignedTo' then nullif(p_data->>'assignedTo','')::uuid else assigned_to end,
   note=case when p_data ? 'note' then left(coalesce(p_data->>'note',''),1000) else note end where id=m.id returning * into m;
  return mawatheeq_private.mail_summary_json(m,actor)||jsonb_build_object('note',m.note);

 when 'delete_account' then
  select * into a from mawatheeq_private.mail_accounts where id=(p_data->>'id')::uuid;
  perform mawatheeq_private.require_access(a.id is not null and (admin or a.owner_id=actor));
  perform mawatheeq_private.mail_secret_drop(a.secret_id);
  delete from mawatheeq_private.mail_accounts where id=a.id;
  return jsonb_build_object('ok',true);

 when 'set_active' then
  select * into a from mawatheeq_private.mail_accounts where id=(p_data->>'id')::uuid;
  perform mawatheeq_private.require_access(a.id is not null and (admin or a.owner_id=actor));
  update mawatheeq_private.mail_accounts set active=coalesce((p_data->>'active')::boolean,true),last_error='',revision=revision+1 where id=a.id returning * into a;
  return mawatheeq_private.mail_account_json(a,actor,true);

 when 'set_members' then
  -- Readers of a mailbox's incoming mail, chosen by its owner or the administrator.
  select * into a from mawatheeq_private.mail_accounts where id=(p_data->>'id')::uuid for update;
  perform mawatheeq_private.require_access(a.id is not null and (admin or a.owner_id=actor));
  if jsonb_typeof(p_data->'users') is distinct from 'array' then raise exception 'بيانات غير صالحة.'; end if;
  v_ids:=array(select distinct (y#>>'{}')::uuid from jsonb_array_elements(p_data->'users') y);
  if exists(select 1 from unnest(v_ids) u where not mawatheeq_private.mail_on(u) and not exists(select 1 from mawatheeq_private.mail_members where account_id=a.id and user_id=u)) then
   raise exception 'اختر موظفاً يُفتح له البريد.'; end if;
  delete from mawatheeq_private.mail_members where account_id=a.id and not (user_id=any(v_ids));
  insert into mawatheeq_private.mail_members(account_id,user_id,added_by) select a.id,u,actor from unnest(v_ids) u where u is distinct from a.owner_id on conflict do nothing;
  return mawatheeq_private.mail_account_json(a,actor,true);
 else raise exception 'Unsupported mail action';
 end case;
end $$;
drop function if exists mawatheeq_private.mail_request_core(text,text,jsonb);
drop table if exists mawatheeq_private.mail_visibility;

-- Connecting a mailbox names no section; and the handover carries the mail when asked to.
do $do$
declare f text; r text[];
begin
 f:=pg_get_functiondef('mawatheeq_private.mail_service_core(text,text,jsonb)'::regprocedure);
 foreach r slice 1 in array array[
  array[$a$if coalesce(l->>'workspace','') not in ('legal',$a$,$b$if coalesce(l->>'workspace','') not in ('','legal',$b$],
  array[$a$mawatheeq_private.mail_can_open(actor,l->>'workspace')$a$,$b$mawatheeq_private.mail_on(actor)$b$],
  array[$a$values(l->>'workspace',v_owner,$a$,$b$values(case when v_owner is null then nullif(l->>'workspace','') end,v_owner,$b$],
  array[$a$set workspace=l->>'workspace',$a$,$b$set workspace=case when v_owner is null then nullif(l->>'workspace','') end,$b$]] loop
  if strpos(f,r[1])=0 then raise exception 'mail_service_core: % not found',r[1]; end if;
  f:=replace(f,r[1],r[2]);
 end loop;
 execute f;
 f:=pg_get_functiondef('mawatheeq_private.paper_request(text,text,jsonb)'::regprocedure);
 foreach r slice 1 in array array[
  array[$a$'starts',x.starts,'ends',x.ends,'note',x.note))$a$,$b$'starts',x.starts,'ends',x.ends,'note',x.note,'mail',x.include_mail))$b$],
  array[$a$'starts',x.starts,'ends',x.ends,'note',x.note,'status',x.status,$a$,$b$'starts',x.starts,'ends',x.ends,'note',x.note,'mail',x.include_mail,'status',x.status,$b$],
  -- Whose mail this person may hand over: their own, and anyone's for the administrator.
  array[$a$'list',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'from',jsonb_build_object($a$,$b$'mailAdmin',mawatheeq_private.mail_admin(p_token,actor),
   'mailboxes',coalesce((select jsonb_agg(distinct ma.owner_id) from mawatheeq_private.mail_accounts ma where ma.owner_id=actor or (ma.owner_id is not null and mawatheeq_private.mail_admin(p_token,actor))),'[]'::jsonb),
   'list',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'from',jsonb_build_object($b$],
  -- Any colleague may take the work over: a secretary's leave is covered by a secretary.
  array[$a$and coalesce(mawatheeq_private.access_own(x.id)->'jobRoles','[]'::jsonb) ?| array['counsel','lawyer','trainee','manager'])$a$,$b$and coalesce(mawatheeq_private.access_own(x.id)->>'accountKind','')<>'client')$b$],
  array[$a$if v_ends is not null and v_ends<v_starts then$a$,$b$if coalesce((p_data->>'mail')::boolean,false) then
   perform mawatheeq_private.require_access(v_from=actor or mawatheeq_private.mail_admin(p_token,actor));
   if not mawatheeq_private.mail_on(v_to) then raise exception 'البريد مغلق لحساب هذا الزميل. فعّله من صلاحياته أو سلّم العمل بلا بريد.'; end if;
  end if;
  if v_ends is not null and v_ends<v_starts then$b$],
  array[$a$work_handovers(from_user,to_user,starts,ends,note,created_by) values($a$,$b$work_handovers(include_mail,from_user,to_user,starts,ends,note,created_by) values(coalesce((p_data->>'mail')::boolean,false),$b$]] loop
  if strpos(f,r[1])=0 then raise exception 'paper_request: % not found',r[1]; end if;
  f:=replace(f,r[1],r[2]);
 end loop;
 execute f;
end $do$;
revoke all on function mawatheeq_private.mail_on(uuid),mawatheeq_private.mail_via(uuid,uuid),mawatheeq_private.mail_rights(uuid,uuid),
 mawatheeq_private.mail_account_json(mawatheeq_private.mail_accounts,uuid,boolean) from public,anon,authenticated;
commit;
