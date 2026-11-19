begin;
-- «الطلبات» (owner, 17 November 2026: «I am starting to lose track of the ten million things asked of me»; «all please and
-- yes my boss must see what I go through»). Anyone signed in asks for something (the app, the computers, an errand),
-- with screenshots or files; they see their own requests and every answer. Whoever holds the new «tickets» admin power
-- (the owner always) sees every request, answers, and moves it through جديد → قيد العمل → تم (or مرفوض).
-- Each request remembers where it was asked from (page, screen, the last error shown) so it can be acted on.
-- Attachments (≤5 MB, 5 a request) live in a private bucket reached through the local-files function. Safe to run again.

create table if not exists mawatheeq_private.tickets (
 id bigint generated always as identity primary key,
 created_by uuid not null references mawatheeq_private.accounts(id),
 kind text not null default 'app' check(kind in ('app','it','errand','other')),
 body text not null check(length(btrim(body)) between 1 and 4000),
 context jsonb not null default '{}' check(jsonb_typeof(context)='object' and length(context::text)<=3000),
 urgent boolean not null default false,
 status text not null default 'new' check(status in ('new','doing','done','declined')),
 handled_by uuid references mawatheeq_private.accounts(id),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 updated_by uuid references mawatheeq_private.accounts(id),
 closed_at timestamptz
);
create index if not exists tickets_mine on mawatheeq_private.tickets(created_by,updated_at desc);
create index if not exists tickets_open on mawatheeq_private.tickets(status,updated_at desc);
create table if not exists mawatheeq_private.ticket_notes (
 id bigint generated always as identity primary key,
 ticket_id bigint not null references mawatheeq_private.tickets(id) on delete cascade,
 author uuid not null references mawatheeq_private.accounts(id),
 kind text not null default 'note' check(kind in ('note','status')),
 body text not null default '' check(length(body)<=4000),
 status text check(status in ('new','doing','done','declined')),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists ticket_notes_ticket on mawatheeq_private.ticket_notes(ticket_id,id);
create table if not exists mawatheeq_private.ticket_files (
 path text primary key,
 ticket_id bigint not null references mawatheeq_private.tickets(id) on delete cascade,
 uploader uuid not null references mawatheeq_private.accounts(id),
 name text not null, size integer not null, mime text not null,
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists ticket_files_ticket on mawatheeq_private.ticket_files(ticket_id);
-- When each person last looked at each request: what changed since, by someone else, is new to them.
create table if not exists mawatheeq_private.ticket_seen (
 ticket_id bigint not null references mawatheeq_private.tickets(id) on delete cascade,
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 seen_at timestamptz not null default clock_timestamp(),
 primary key(ticket_id,user_id)
);
alter table mawatheeq_private.tickets enable row level security;
alter table mawatheeq_private.ticket_notes enable row level security;
alter table mawatheeq_private.ticket_files enable row level security;
alter table mawatheeq_private.ticket_seen enable row level security;
revoke all on mawatheeq_private.tickets,mawatheeq_private.ticket_notes,mawatheeq_private.ticket_files,mawatheeq_private.ticket_seen from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mawatheeq-tickets','mawatheeq-tickets',false,5242880,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel'])
on conflict(id) do nothing;

-- The new admin power: the owner holds it, and it can be given like the others.
do $$
declare d text;
begin
 d := pg_get_functiondef('mawatheeq_private.admin_powers(uuid)'::regprocedure);
 if position('"chat"]''::jsonb' in d)>0 then
  execute replace(d,'"chat"]''::jsonb','"chat","tickets"]''::jsonb');
 elsif position('"tickets"' in d)=0 then raise exception 'admin_powers is not as expected';
 end if;
 d := pg_get_functiondef('mawatheeq_private.save_access_powers(uuid,jsonb,integer)'::regprocedure);
 if position($q$jsonb_array_length(v_powers)>5$q$ in d)>0 and position($q$('staff','reviews','settings','backup','chat')$q$ in d)>0 then
  execute replace(replace(d,$q$jsonb_array_length(v_powers)>5$q$,$q$jsonb_array_length(v_powers)>6$q$),
   $q$('staff','reviews','settings','backup','chat')$q$,$q$('staff','reviews','settings','backup','chat','tickets')$q$);
 elsif position($q$'chat','tickets')$q$ in d)=0 then raise exception 'save_access_powers is not as expected';
 end if;
end $$;

create or replace function mawatheeq_private.ticket_admin(p_token text,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select mawatheeq_private.admin_powers(p_user) ? 'tickets'
  and not exists(select 1 from mawatheeq_private.sessions where token_hash=extensions.digest(coalesce(p_token,''),'sha256') and impersonated_by is not null);
$$;

create or replace function mawatheeq_private.ticket_row(t mawatheeq_private.tickets,p_user uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',t.id,'kind',t.kind,'body',t.body,'urgent',t.urgent,'status',t.status,
  'createdAt',t.created_at,'updatedAt',t.updated_at,'closedAt',t.closed_at,'mine',t.created_by=p_user,
  'by',jsonb_build_object('id',t.created_by,'name',mawatheeq_private.chat_name(t.created_by)),
  'handledBy',case when t.handled_by is null then null else mawatheeq_private.chat_name(t.handled_by) end,
  'page',coalesce(t.context->>'page',''),
  'notes',(select count(*) from mawatheeq_private.ticket_notes n where n.ticket_id=t.id and n.kind='note'),
  'files',(select count(*) from mawatheeq_private.ticket_files f where f.ticket_id=t.id),
  'unread',t.updated_by is distinct from p_user and t.updated_at>coalesce((select s.seen_at from mawatheeq_private.ticket_seen s where s.ticket_id=t.id and s.user_id=p_user),'-infinity'));
$$;

create or replace function mawatheeq_private.ticket_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; admin boolean; t mawatheeq_private.tickets%rowtype; v_id bigint; v_body text; v_status text; v_path text; v_now timestamptz:=clock_timestamp();
begin
 actor:=mawatheeq_private.authorize(p_token);
 admin:=mawatheeq_private.ticket_admin(p_token,actor);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>12000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 if p_action in ('get','note','status','seen','file_upload') then
  v_id:=nullif(p_data->>'id','')::bigint;
  select * into t from mawatheeq_private.tickets where id=v_id for update;
  perform mawatheeq_private.require_access(t.id is not null and (t.created_by=actor or admin));
 end if;
 case p_action
 -- What the header button needs: whether this person sees the whole queue, and how many requests changed for them.
 when 'summary' then
  return jsonb_build_object('admin',admin,
   'unread',(select count(*) from mawatheeq_private.tickets x where (x.created_by=actor or admin)
     and x.updated_by is distinct from actor and x.updated_at>coalesce((select s.seen_at from mawatheeq_private.ticket_seen s where s.ticket_id=x.id and s.user_id=actor),'-infinity')
     and (x.status in ('new','doing') or x.created_by=actor)),
   'open',(select count(*) from mawatheeq_private.tickets x where (x.created_by=actor or admin) and x.status in ('new','doing')),
   'stamp',(select max(x.updated_at) from mawatheeq_private.tickets x where x.created_by=actor or admin));
 when 'list' then
  v_status:=coalesce(nullif(p_data->>'status',''),'open');
  return jsonb_build_object('admin',admin,'tickets',coalesce((select jsonb_agg(mawatheeq_private.ticket_row(x,actor) order by x.urgent and x.status in ('new','doing') desc,x.updated_at desc)
   from (select * from mawatheeq_private.tickets x
    where (x.created_by=actor or (admin and coalesce(p_data->>'scope','')<>'mine'))
     and case v_status when 'open' then x.status in ('new','doing') when 'closed' then x.status in ('done','declined') when 'all' then true else x.status=v_status end
    order by x.updated_at desc limit 200) x),'[]'::jsonb),
   'counts',(select jsonb_build_object('new',count(*) filter(where status='new'),'doing',count(*) filter(where status='doing'),
     'done',count(*) filter(where status='done'),'declined',count(*) filter(where status='declined'))
    from mawatheeq_private.tickets x where x.created_by=actor or (admin and coalesce(p_data->>'scope','')<>'mine')));
 when 'get' then
  insert into mawatheeq_private.ticket_seen(ticket_id,user_id,seen_at) values(t.id,actor,v_now)
   on conflict(ticket_id,user_id) do update set seen_at=v_now;
  return mawatheeq_private.ticket_row(t,actor)||jsonb_build_object('unread',false,'context',case when admin then t.context else '{}'::jsonb end,
   'thread',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'body',n.body,'status',n.status,'at',n.created_at,
     'by',mawatheeq_private.chat_name(n.author),'mine',n.author=actor) order by n.id) from mawatheeq_private.ticket_notes n where n.ticket_id=t.id),'[]'::jsonb),
   'attachments',coalesce((select jsonb_agg(jsonb_build_object('path',f.path,'name',f.name,'size',f.size,'mime',f.mime) order by f.created_at)
     from mawatheeq_private.ticket_files f where f.ticket_id=t.id),'[]'::jsonb));
 when 'create' then
  v_body:=btrim(coalesce(p_data->>'body',''));
  if v_body='' then raise exception 'اكتب ما تحتاجه.'; end if;
  if length(v_body)>4000 then raise exception 'الطلب طويل جداً.'; end if;
  if coalesce(p_data->>'kind','app') not in ('app','it','errand','other') then raise exception 'الطلب غير صالح.'; end if;
  if (select count(*) from mawatheeq_private.tickets where created_by=actor and created_at>v_now-interval '1 hour')>=30 then
   raise exception 'أرسلت طلبات كثيرة خلال ساعة. انتظر قليلاً.'; end if;
  insert into mawatheeq_private.tickets(created_by,kind,body,context,urgent,updated_by,updated_at,created_at)
   values(actor,coalesce(p_data->>'kind','app'),v_body,
    case when jsonb_typeof(p_data->'context')='object' and length((p_data->'context')::text)<=3000 then p_data->'context' else '{}'::jsonb end,
    coalesce((p_data->>'urgent')::boolean,false),actor,v_now,v_now) returning id into v_id;
  insert into mawatheeq_private.ticket_seen(ticket_id,user_id,seen_at) values(v_id,actor,v_now);
  return jsonb_build_object('id',v_id);
 when 'note' then
  v_body:=btrim(coalesce(p_data->>'body',''));
  if v_body='' or length(v_body)>4000 then raise exception 'اكتب الرد (حتى 4000 حرف).'; end if;
  insert into mawatheeq_private.ticket_notes(ticket_id,author,kind,body) values(t.id,actor,'note',v_body);
  update mawatheeq_private.tickets set updated_at=v_now,updated_by=actor where id=t.id;
  insert into mawatheeq_private.ticket_seen(ticket_id,user_id,seen_at) values(t.id,actor,v_now) on conflict(ticket_id,user_id) do update set seen_at=v_now;
  return '{}'::jsonb;
 -- Only the queue's people move a request; the one who asked may withdraw their own while it is still new.
 when 'status' then
  v_status:=p_data->>'status';
  if v_status not in ('new','doing','done','declined') then raise exception 'الحالة غير صالحة.'; end if;
  if not admin and not (t.created_by=actor and t.status='new' and v_status='declined') then
   raise exception 'لا تملك صلاحية تغيير حالة الطلب.' using errcode='42501'; end if;
  v_body:=left(btrim(coalesce(p_data->>'note','')),4000);
  if v_status<>t.status or admin and p_data ? 'urgent' then
   update mawatheeq_private.tickets set status=v_status,updated_at=v_now,updated_by=actor,
    handled_by=case when admin and v_status<>'new' then actor else handled_by end,
    urgent=case when admin and p_data ? 'urgent' then coalesce((p_data->>'urgent')::boolean,urgent) else urgent end,
    closed_at=case when v_status in ('done','declined') then v_now else null end where id=t.id;
   if v_status<>t.status then insert into mawatheeq_private.ticket_notes(ticket_id,author,kind,body,status) values(t.id,actor,'status',v_body,v_status);
   elsif v_body<>'' then insert into mawatheeq_private.ticket_notes(ticket_id,author,kind,body) values(t.id,actor,'note',v_body); end if;
   insert into mawatheeq_private.ticket_seen(ticket_id,user_id,seen_at) values(t.id,actor,v_now) on conflict(ticket_id,user_id) do update set seen_at=v_now;
  end if;
  return '{}'::jsonb;
 when 'seen' then
  insert into mawatheeq_private.ticket_seen(ticket_id,user_id,seen_at) values(t.id,actor,v_now) on conflict(ticket_id,user_id) do update set seen_at=v_now;
  return '{}'::jsonb;
 when 'file_upload' then
  if coalesce((p_data->>'size')::integer,0) not between 1 and 5242880 then raise exception 'حجم الملف يجب ألا يتجاوز 5 ميغابايت.'; end if;
  if coalesce(p_data->>'mime','') not in ('image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/msword','application/vnd.ms-excel') then raise exception 'نوع الملف غير مدعوم. الصور وPDF وWord وExcel فقط.'; end if;
  if (select count(*) from mawatheeq_private.ticket_files where ticket_id=t.id)>=5 then raise exception 'خمسة مرفقات على الأكثر لكل طلب.'; end if;
  v_path:='tickets/'||t.id::text||'/'||gen_random_uuid()::text;
  insert into mawatheeq_private.ticket_files(path,ticket_id,uploader,name,size,mime) values(v_path,t.id,actor,left(coalesce(nullif(btrim(p_data->>'name'),''),'ملف'),160),(p_data->>'size')::integer,p_data->>'mime');
  return jsonb_build_object('path',v_path);
 when 'file_download' then
  select f.path into v_path from mawatheeq_private.ticket_files f join mawatheeq_private.tickets x on x.id=f.ticket_id
   where f.path=p_data->>'path' and (x.created_by=actor or admin);
  perform mawatheeq_private.require_access(v_path is not null);
  return jsonb_build_object('path',v_path,'name',(select name from mawatheeq_private.ticket_files where path=v_path));
 -- An upload the browser could not finish is forgotten, so it does not count against the five.
 when 'file_forget' then
  delete from mawatheeq_private.ticket_files f using mawatheeq_private.tickets x
   where f.path=p_data->>'path' and x.id=f.ticket_id and f.uploader=actor returning f.path into v_path;
  perform mawatheeq_private.require_access(v_path is not null);
  return jsonb_build_object('path',v_path);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

-- «Changed elsewhere» returned once as a conflict, never retried without end by the API layer (see 20261105000000_no_retry_loops).
create or replace function public.mawatheeq_ticket_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.ticket_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.ticket_admin(text,uuid),mawatheeq_private.ticket_row(mawatheeq_private.tickets,uuid),
 mawatheeq_private.ticket_request(text,text,jsonb),public.mawatheeq_ticket_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.ticket_request(text,text,jsonb),public.mawatheeq_ticket_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
