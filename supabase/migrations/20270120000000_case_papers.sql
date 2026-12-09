begin;
-- «تحضير الملفات» (owner, 9 December 2026: «a lawyer or advisor creates them inside the case file … after an advisor
-- makes a note, it shall be ready to print immediately … as for the hafza, it should go through an etemad phase and then
-- a revision phase … after revision is done, the secretaire should see a notification»; the boss: every paper of the
-- case is made inside the app in the office's own format).
-- A case's papers are kept here as their contents (not as files): «نوتة حضور جلسة» is ready at once and carries the
-- sitting's result; «حافظة مستندات», «مذكرة» and the statements («صحيفة دعوى، صحيفة استئناف، صحيفة طعن بالتمييز»)
-- go مسودة → بانتظار الاعتماد → بانتظار المراجعة → جاهزة للطباعة → طُبعت. Who approves and who reviews is set for the
-- office (محمد يحيى unless changed) and can be changed per paper by the owner or the papers' managers (محمود عبدالعال).
-- An advisor going on leave hands his work to another advisor, who confirms; while it lasts the second sees the first's
-- cases and papers as his own (`access_for` adds them; `access_own` is what the account itself was given).
-- Safe to run again.

create table if not exists mawatheeq_private.case_papers (
 id uuid primary key default gen_random_uuid(),
 case_id text not null references public.mawatheeq_cases(id) on delete cascade,
 kind text not null check(kind in ('note','bundle','memo','claim','appeal','cassation')),
 title text not null default '' check(length(title)<=200),
 fields jsonb not null default '{}' check(jsonb_typeof(fields)='object' and length(fields::text)<=300000),
 status text not null default 'draft' check(status in ('draft','approval','review','ready','printed')),
 sitting_date date,
 approver uuid references mawatheeq_private.accounts(id),
 reviewer uuid references mawatheeq_private.accounts(id),
 created_by uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default clock_timestamp(),
 updated_by uuid references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default clock_timestamp(),
 printed_by uuid references mawatheeq_private.accounts(id),
 printed_at timestamptz,
 revision integer not null default 1
);
create index if not exists case_papers_case on mawatheeq_private.case_papers(case_id,updated_at desc);
create index if not exists case_papers_open on mawatheeq_private.case_papers(status,updated_at desc) where status in ('approval','review','ready');
create table if not exists mawatheeq_private.case_paper_log (
 id bigint generated always as identity primary key,
 paper_id uuid not null references mawatheeq_private.case_papers(id) on delete cascade,
 actor uuid not null references mawatheeq_private.accounts(id),
 action text not null check(action in ('create','edit','send','approve','review','return','printed','assign','reopen')),
 status text not null,
 note text not null default '' check(length(note)<=2000),
 at timestamptz not null default clock_timestamp()
);
create index if not exists case_paper_log_paper on mawatheeq_private.case_paper_log(paper_id,id);
-- One row: who approves and who reviews by default, and who besides the owner manages them.
create table if not exists mawatheeq_private.paper_settings (
 id boolean primary key default true check(id),
 approver uuid references mawatheeq_private.accounts(id) on delete set null,
 reviewer uuid references mawatheeq_private.accounts(id) on delete set null,
 managers uuid[] not null default '{}',
 updated_by uuid references mawatheeq_private.accounts(id),
 updated_at timestamptz not null default clock_timestamp()
);
insert into mawatheeq_private.paper_settings(id,approver,reviewer,managers)
 values(true,(select id from mawatheeq_private.accounts where username='mhmd.yhya'),(select id from mawatheeq_private.accounts where username='mhmd.yhya'),
  coalesce((select array_agg(id) from mawatheeq_private.accounts where username='mahmoud.adulaal'),'{}'))
 on conflict(id) do nothing;
create table if not exists mawatheeq_private.work_handovers (
 id bigint generated always as identity primary key,
 from_user uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 to_user uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 starts date not null,
 ends date,
 note text not null default '' check(length(note)<=1000),
 status text not null default 'pending' check(status in ('pending','active','declined','ended')),
 created_by uuid not null references mawatheeq_private.accounts(id),
 created_at timestamptz not null default clock_timestamp(),
 answered_at timestamptz,
 ended_at timestamptz,
 check(from_user<>to_user),
 check(ends is null or ends>=starts)
);
create index if not exists work_handovers_to on mawatheeq_private.work_handovers(to_user) where status='active';
alter table mawatheeq_private.case_papers enable row level security;
alter table mawatheeq_private.case_paper_log enable row level security;
alter table mawatheeq_private.paper_settings enable row level security;
alter table mawatheeq_private.work_handovers enable row level security;
revoke all on mawatheeq_private.case_papers,mawatheeq_private.case_paper_log,mawatheeq_private.paper_settings,mawatheeq_private.work_handovers from public,anon,authenticated;

-- What the account itself was given stays `access_own`; `access_for` adds the work handed to it. The staff page reads and
-- saves `access_own`, so a handover never becomes part of anyone's saved permissions.
do $$
begin
 if to_regprocedure('mawatheeq_private.access_own(uuid)') is null then
  alter function mawatheeq_private.access_for(uuid) rename to access_own;
 end if;
end $$;
create or replace function mawatheeq_private.kuwait_today() returns date language sql stable set search_path='' as $$
 select (clock_timestamp() at time zone 'Asia/Kuwait')::date;
$$;
create or replace function mawatheeq_private.handover_access(p_user uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_own(p_user); g jsonb; h record; names jsonb; ids jsonb;
begin
 if a->>'caseScope'='all' then return a; end if;
 names:=case when jsonb_typeof(a->'lawyerNames')='array' then a->'lawyerNames' else '[]'::jsonb end;
 ids:=coalesce(a->'caseIds','[]'::jsonb);
 for h in select x.from_user,acc.display_name,acc.username from mawatheeq_private.work_handovers x join mawatheeq_private.accounts acc on acc.id=x.from_user
  where x.to_user=p_user and x.status='active' and x.starts<=mawatheeq_private.kuwait_today() and (x.ends is null or x.ends>=mawatheeq_private.kuwait_today()) loop
  g:=mawatheeq_private.access_own(h.from_user);
  if g->>'caseScope'='all' then return a||jsonb_build_object('caseScope','all','caseIds','[]'::jsonb,'handedFrom',true); end if;
  if jsonb_typeof(g->'lawyerNames')='array' then names:=names||(g->'lawyerNames'); end if;
  if coalesce(h.display_name,'')<>'' then names:=names||to_jsonb(h.display_name); end if;
  ids:=ids||coalesce(g->'caseIds','[]'::jsonb);
 end loop;
 return a||jsonb_build_object('lawyerNames',(select coalesce(jsonb_agg(distinct v),'[]') from jsonb_array_elements(names) v),
  'caseIds',(select coalesce(jsonb_agg(distinct v),'[]') from jsonb_array_elements(ids) v),'handedFrom',true);
end $$;
create or replace function mawatheeq_private.access_for(p_user uuid) returns jsonb
language sql stable set search_path='' as $$
 -- The owner's sections ("archive","files","reception" …) are listed in access_own.
 select case when exists(select 1 from mawatheeq_private.work_handovers h where h.to_user=p_user and h.status='active'
   and h.starts<=mawatheeq_private.kuwait_today() and (h.ends is null or h.ends>=mawatheeq_private.kuwait_today()))
  then mawatheeq_private.handover_access(p_user) else mawatheeq_private.access_own(p_user) end;
$$;
-- The staff page shows and saves what the account was given, without what is handed to it.
do $$
declare d text;
begin
 d:=pg_get_functiondef('mawatheeq_private.office_request_core(text,text,jsonb)'::regprocedure);
 if position('access_for(u.id)' in d)>0 then execute replace(d,'access_for(u.id)','access_own(u.id)');
 elsif position('access_own(u.id)' in d)=0 then raise exception 'office_request_core is not as expected';
 end if;
end $$;

create or replace function mawatheeq_private.paper_manager(p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.mawatheeq_members where user_id=p_user and role='owner')
  or p_user=any(coalesce((select managers from mawatheeq_private.paper_settings where id),'{}'));
$$;
-- Whoever prints: the secretaries (their section or their job), and the managers.
create or replace function mawatheeq_private.paper_printer(p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select mawatheeq_private.paper_manager(p_user)
  or coalesce((mawatheeq_private.access_for(p_user)->'sections') ? 'secretary',false)
  or coalesce((mawatheeq_private.access_for(p_user)->'jobRoles') ? 'secretary',false)
  or coalesce(mawatheeq_private.access_for(p_user)->>'jobRole','')='secretary';
$$;
create or replace function mawatheeq_private.paper_case_label(p_case text) returns text
language sql stable set search_path='' as $$
 select concat_ws(' · ',nullif(btrim(c.payload->>'code'),''),nullif(btrim(c.payload->>'autoNumber'),''),
  nullif(concat_ws(' ضد ',nullif(btrim(coalesce(nullif(c.payload->>'clientEntityName',''),c.payload->>'client')),''),nullif(btrim(c.payload->>'opponent'),'')),''))
 from public.mawatheeq_cases c where c.id=p_case;
$$;
create or replace function mawatheeq_private.paper_row(p mawatheeq_private.case_papers,p_user uuid,p_full boolean) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'caseId',p.case_id,'kind',p.kind,'title',p.title,'status',p.status,'sittingDate',p.sitting_date,
  'revision',p.revision,'createdAt',p.created_at,'updatedAt',p.updated_at,'printedAt',p.printed_at,
  'createdBy',jsonb_build_object('id',p.created_by,'name',mawatheeq_private.chat_name(p.created_by)),
  'updatedBy',case when p.updated_by is null then null else mawatheeq_private.chat_name(p.updated_by) end,
  'printedBy',case when p.printed_by is null then null else mawatheeq_private.chat_name(p.printed_by) end,
  'approver',case when p.approver is null then null else jsonb_build_object('id',p.approver,'name',mawatheeq_private.chat_name(p.approver)) end,
  'reviewer',case when p.reviewer is null then null else jsonb_build_object('id',p.reviewer,'name',mawatheeq_private.chat_name(p.reviewer)) end,
  'caseLabel',mawatheeq_private.paper_case_label(p.case_id),
  'lastNote',(select jsonb_build_object('action',l.action,'note',l.note,'by',mawatheeq_private.chat_name(l.actor),'at',l.at)
    from mawatheeq_private.case_paper_log l where l.paper_id=p.id order by l.id desc limit 1),
  'mine',p.created_by=p_user)
  ||case when p_full then jsonb_build_object('fields',p.fields,
   'log',coalesce((select jsonb_agg(jsonb_build_object('action',l.action,'status',l.status,'note',l.note,'by',mawatheeq_private.chat_name(l.actor),'at',l.at) order by l.id)
     from mawatheeq_private.case_paper_log l where l.paper_id=p.id),'[]'::jsonb)) else '{}'::jsonb end;
$$;

create or replace function mawatheeq_private.paper_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; a jsonb; manager boolean; printer boolean; p mawatheeq_private.case_papers%rowtype; s mawatheeq_private.paper_settings%rowtype;
 h mawatheeq_private.work_handovers%rowtype; v_id uuid; v_case text; v_kind text; v_note text; v_status text; v_now timestamptz:=clock_timestamp();
 v_seen boolean; v_edit boolean; v_was text; v_from uuid; v_to uuid; v_starts date; v_ends date;
begin
 actor:=mawatheeq_private.authorize(p_token);
 a:=mawatheeq_private.access_for(actor);
 manager:=mawatheeq_private.paper_manager(actor);
 printer:=mawatheeq_private.paper_printer(actor);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>320000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 select * into s from mawatheeq_private.paper_settings where id;
 if p_action in ('get','send','approve','review','return','printed','assign','delete','reopen') or (p_action='save' and coalesce(p_data#>>'{paper,id}','')<>'') then
  v_id:=nullif(coalesce(p_data->>'id',p_data#>>'{paper,id}'),'')::uuid;
  select * into p from mawatheeq_private.case_papers where id=v_id for update;
  if p.id is null then raise exception 'لم تعد هذه الورقة موجودة.' using errcode='42501'; end if;
  -- Seen by those who see its case, by its approver and reviewer, and by the printers once it is ready.
  v_seen:=mawatheeq_private.can_case(actor,p.case_id) or actor in (p.approver,p.reviewer) or manager
   or (printer and p.status in ('ready','printed'));
  perform mawatheeq_private.require_access(v_seen);
  if p_action<>'get' and coalesce(p_data->>'revision',p_data#>>'{paper,revision}','') not in ('',p.revision::text) then
   raise exception 'تغيرت هذه الورقة من جهاز آخر. أعد فتحها.' using errcode='40001'; end if;
 end if;
 case p_action
 when 'settings' then
  return jsonb_build_object('manager',manager,'owner',exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner'),
   'approver',case when s.approver is null then null else jsonb_build_object('id',s.approver,'name',mawatheeq_private.chat_name(s.approver)) end,
   'reviewer',case when s.reviewer is null then null else jsonb_build_object('id',s.reviewer,'name',mawatheeq_private.chat_name(s.reviewer)) end,
   'managers',coalesce((select jsonb_agg(jsonb_build_object('id',m,'name',mawatheeq_private.chat_name(m))) from unnest(s.managers) m),'[]'::jsonb),
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',coalesce(nullif(x.display_name,''),x.username),
     'jobs',coalesce(mawatheeq_private.access_own(x.id)->'jobRoles','[]'::jsonb)) order by coalesce(nullif(x.display_name,''),x.username))
    from mawatheeq_private.accounts x where x.enabled and x.username<>'admin'),'[]'::jsonb));
 when 'save_settings' then
  perform mawatheeq_private.require_access(manager);
  update mawatheeq_private.paper_settings set approver=nullif(p_data->>'approver','')::uuid,reviewer=nullif(p_data->>'reviewer','')::uuid,
   managers=case when p_data ? 'managers' and exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner')
    then (select coalesce(array_agg(distinct x::uuid),'{}') from jsonb_array_elements_text(p_data->'managers') x) else managers end,
   updated_by=actor,updated_at=v_now where id;
  return '{}'::jsonb;
 when 'list' then
  v_case:=p_data->>'caseId';
  perform mawatheeq_private.require_access(mawatheeq_private.can_case(actor,v_case));
  return jsonb_build_object('papers',coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,true) order by x.kind='note' desc,coalesce(x.sitting_date,'2100-01-01') desc,x.updated_at desc)
   from mawatheeq_private.case_papers x where x.case_id=v_case),'[]'::jsonb),
   'approver',case when s.approver is null then null else jsonb_build_object('id',s.approver,'name',mawatheeq_private.chat_name(s.approver)) end,
   'reviewer',case when s.reviewer is null then null else jsonb_build_object('id',s.reviewer,'name',mawatheeq_private.chat_name(s.reviewer)) end,
   'manager',manager,'canEdit',coalesce((a->>'canEdit')::boolean,false));
 when 'get' then
  return mawatheeq_private.paper_row(p,actor,true);
 when 'save' then
  v_kind:=coalesce(p.kind,p_data#>>'{paper,kind}');
  if p.id is null then
   v_case:=p_data#>>'{paper,caseId}';
   if v_kind not in ('note','bundle','memo','claim','appeal','cassation') then raise exception 'نوع الورقة غير صالح.'; end if;
   -- Notes are filled by anyone who sees the case («2. all»); the other papers by those who may edit cases.
   perform mawatheeq_private.require_access(mawatheeq_private.can_case(actor,v_case) and (v_kind='note' or coalesce((a->>'canEdit')::boolean,false)));
   if jsonb_typeof(p_data#>'{paper,fields}') is distinct from 'object' then raise exception 'محتوى الورقة غير صالح.'; end if;
   insert into mawatheeq_private.case_papers(case_id,kind,title,fields,status,sitting_date,approver,reviewer,created_by,updated_by,created_at,updated_at)
    values(v_case,v_kind,left(btrim(coalesce(p_data#>>'{paper,title}','')),200),p_data#>'{paper,fields}',case when v_kind='note' then 'ready' else 'draft' end,
     nullif(p_data#>>'{paper,sittingDate}','')::date,s.approver,s.reviewer,actor,actor,v_now,v_now) returning * into p;
   insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status) values(p.id,actor,'create',p.status);
   return mawatheeq_private.paper_row(p,actor,true);
  end if;
  if jsonb_typeof(p_data#>'{paper,fields}') is distinct from 'object' then raise exception 'محتوى الورقة غير صالح.'; end if;
  -- Who may change it now: anyone on the case for a note; the case's people while it is a draft; its approver while it
  -- waits for approval and its reviewer while it waits for review (and the managers at any time). Changed by the case's
  -- people after it was approved, it goes back to be approved again.
  v_edit:=manager or (p.kind='note' and mawatheeq_private.can_case(actor,p.case_id))
   or (p.status='approval' and actor=p.approver) or (p.status='review' and actor=p.reviewer)
   or (mawatheeq_private.can_case(actor,p.case_id) and coalesce((a->>'canEdit')::boolean,false));
  perform mawatheeq_private.require_access(v_edit);
  v_was:=p.status;
  v_status:=case when p.kind='note' or manager or (p.status='approval' and actor=p.approver) or (p.status='review' and actor=p.reviewer) then p.status else 'draft' end;
  update mawatheeq_private.case_papers set fields=p_data#>'{paper,fields}',title=left(btrim(coalesce(p_data#>>'{paper,title}',title)),200),
   sitting_date=case when p_data#>'{paper}' ? 'sittingDate' then nullif(p_data#>>'{paper,sittingDate}','')::date else sitting_date end,
   status=v_status,updated_by=actor,updated_at=v_now,revision=revision+1 where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note)
   values(p.id,actor,case when v_status<>v_was then 'reopen' else 'edit' end,p.status,left(coalesce(p_data->>'note',''),2000));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'send' then
  perform mawatheeq_private.require_access(p.kind<>'note' and p.status='draft' and (manager or (mawatheeq_private.can_case(actor,p.case_id) and coalesce((a->>'canEdit')::boolean,false))));
  if coalesce(p.approver,s.approver) is null or coalesce(p.reviewer,s.reviewer) is null then raise exception 'لم يُحدد المعتمد أو المراجع بعد. يحددهما مسؤول المكتب.'; end if;
  update mawatheeq_private.case_papers set status='approval',approver=coalesce(approver,s.approver),reviewer=coalesce(reviewer,s.reviewer),updated_by=actor,updated_at=v_now,revision=revision+1
   where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note) values(p.id,actor,'send',p.status,left(coalesce(p_data->>'note',''),2000));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'approve' then
  perform mawatheeq_private.require_access(p.status='approval' and (actor=p.approver or manager));
  update mawatheeq_private.case_papers set status='review',updated_by=actor,updated_at=v_now,revision=revision+1 where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note) values(p.id,actor,'approve',p.status,left(coalesce(p_data->>'note',''),2000));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'review' then
  perform mawatheeq_private.require_access(p.status='review' and (actor=p.reviewer or manager));
  update mawatheeq_private.case_papers set status='ready',updated_by=actor,updated_at=v_now,revision=revision+1 where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note) values(p.id,actor,'review',p.status,left(coalesce(p_data->>'note',''),2000));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'return' then
  v_note:=btrim(coalesce(p_data->>'note',''));
  if v_note='' then raise exception 'اكتب ما يحتاج تعديله.'; end if;
  perform mawatheeq_private.require_access((p.status='approval' and (actor=p.approver or manager)) or (p.status='review' and (actor=p.reviewer or manager))
   or (p.status='ready' and manager));
  update mawatheeq_private.case_papers set status='draft',updated_by=actor,updated_at=v_now,revision=revision+1 where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note) values(p.id,actor,'return',p.status,left(v_note,2000));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'printed' then
  perform mawatheeq_private.require_access(p.status in ('ready','printed') and (printer or mawatheeq_private.can_case(actor,p.case_id)));
  update mawatheeq_private.case_papers set status=case when kind='note' then 'ready' else 'printed' end,printed_by=actor,printed_at=v_now,revision=revision+1
   where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status) values(p.id,actor,'printed',p.status);
  return mawatheeq_private.paper_row(p,actor,true);
 when 'assign' then
  perform mawatheeq_private.require_access(manager);
  update mawatheeq_private.case_papers set approver=case when p_data ? 'approver' then nullif(p_data->>'approver','')::uuid else approver end,
   reviewer=case when p_data ? 'reviewer' then nullif(p_data->>'reviewer','')::uuid else reviewer end,updated_by=actor,updated_at=v_now,revision=revision+1
   where id=p.id returning * into p;
  insert into mawatheeq_private.case_paper_log(paper_id,actor,action,status,note) values(p.id,actor,'assign',p.status,
   concat_ws(' · ','المعتمد: '||coalesce(mawatheeq_private.chat_name(p.approver),'—'),'المراجع: '||coalesce(mawatheeq_private.chat_name(p.reviewer),'—')));
  return mawatheeq_private.paper_row(p,actor,true);
 when 'delete' then
  perform mawatheeq_private.require_access(manager or (p.created_by=actor and (p.status='draft' or p.kind='note')));
  delete from mawatheeq_private.case_papers where id=p.id;
  return '{}'::jsonb;
 -- What waits for this person: papers to approve or review, papers sent back to their author, papers ready to print
 -- (for the printers), and handovers to confirm.
 when 'inbox' then
  return jsonb_build_object('manager',manager,'printer',printer,
   'approve',coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false) order by x.updated_at) from mawatheeq_private.case_papers x
     where x.status='approval' and (x.approver=actor or (manager and x.approver is null))),'[]'::jsonb),
   'review',coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false) order by x.updated_at) from mawatheeq_private.case_papers x
     where x.status='review' and (x.reviewer=actor or (manager and x.reviewer is null))),'[]'::jsonb),
   'returned',coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false) order by x.updated_at desc) from mawatheeq_private.case_papers x
     where x.status='draft' and x.created_by=actor and (select l.action from mawatheeq_private.case_paper_log l where l.paper_id=x.id order by l.id desc limit 1)='return'),'[]'::jsonb),
   'ready',case when printer then coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false) order by x.updated_at) from mawatheeq_private.case_papers x
     where x.status='ready' and x.kind<>'note'),'[]'::jsonb) else '[]'::jsonb end,
   'waiting',coalesce((select jsonb_agg(mawatheeq_private.paper_row(x,actor,false) order by x.updated_at desc) from mawatheeq_private.case_papers x
     where x.created_by=actor and x.status in ('approval','review')),'[]'::jsonb),
   'handovers',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'from',mawatheeq_private.chat_name(x.from_user),'starts',x.starts,'ends',x.ends,'note',x.note))
     from mawatheeq_private.work_handovers x where x.to_user=actor and x.status='pending'),'[]'::jsonb),
   'stamp',(select max(x.updated_at) from mawatheeq_private.case_papers x where x.status in ('approval','review','ready','draft')));
 when 'handovers' then
  return jsonb_build_object('manager',manager,
   'list',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'from',jsonb_build_object('id',x.from_user,'name',mawatheeq_private.chat_name(x.from_user)),
     'to',jsonb_build_object('id',x.to_user,'name',mawatheeq_private.chat_name(x.to_user)),'starts',x.starts,'ends',x.ends,'note',x.note,'status',x.status,
     'createdAt',x.created_at,'answeredAt',x.answered_at,'endedAt',x.ended_at,
     'live',x.status='active' and x.starts<=mawatheeq_private.kuwait_today() and (x.ends is null or x.ends>=mawatheeq_private.kuwait_today())) order by x.created_at desc)
    from (select * from mawatheeq_private.work_handovers x where manager or actor in (x.from_user,x.to_user) order by x.created_at desc limit 100) x),'[]'::jsonb),
   'people',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',coalesce(nullif(x.display_name,''),x.username)) order by coalesce(nullif(x.display_name,''),x.username))
    from mawatheeq_private.accounts x where x.enabled and x.username<>'admin'
     and coalesce(mawatheeq_private.access_own(x.id)->'jobRoles','[]'::jsonb) ?| array['counsel','lawyer','trainee','manager']),'[]'::jsonb));
 when 'handover_create' then
  v_from:=coalesce(nullif(p_data->>'from','')::uuid,actor);
  v_to:=nullif(p_data->>'to','')::uuid;
  v_starts:=coalesce(nullif(p_data->>'starts','')::date,mawatheeq_private.kuwait_today());
  v_ends:=nullif(p_data->>'ends','')::date;
  perform mawatheeq_private.require_access(v_from=actor or manager);
  if v_to is null or v_to=v_from or not exists(select 1 from mawatheeq_private.accounts where id=v_to and enabled) then raise exception 'اختر الزميل الذي يتسلم العمل.'; end if;
  if v_ends is not null and v_ends<v_starts then raise exception 'تاريخ العودة قبل تاريخ البداية.'; end if;
  if exists(select 1 from mawatheeq_private.work_handovers x where x.from_user=v_from and x.status in ('pending','active') and (x.ends is null or x.ends>=v_starts)
   and (v_ends is null or x.starts<=v_ends)) then raise exception 'يوجد تسليم آخر قائم في هذه المدة. أنهه أولاً.'; end if;
  insert into mawatheeq_private.work_handovers(from_user,to_user,starts,ends,note,created_by) values(v_from,v_to,v_starts,v_ends,left(btrim(coalesce(p_data->>'note','')),1000),actor)
   returning * into h;
  return jsonb_build_object('id',h.id);
 when 'handover_answer' then
  select * into h from mawatheeq_private.work_handovers where id=(p_data->>'id')::bigint for update;
  perform mawatheeq_private.require_access(h.id is not null and h.to_user=actor and h.status='pending');
  update mawatheeq_private.work_handovers set status=case when coalesce((p_data->>'accept')::boolean,false) then 'active' else 'declined' end,answered_at=v_now where id=h.id;
  -- Their sessions read the access again on the next request; nothing to end.
  return '{}'::jsonb;
 when 'handover_end' then
  select * into h from mawatheeq_private.work_handovers where id=(p_data->>'id')::bigint for update;
  perform mawatheeq_private.require_access(h.id is not null and h.status in ('pending','active') and (manager or actor in (h.from_user,h.to_user)));
  update mawatheeq_private.work_handovers set status='ended',ended_at=v_now where id=h.id;
  return '{}'::jsonb;
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

create or replace function public.mawatheeq_paper_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.paper_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.kuwait_today(),mawatheeq_private.handover_access(uuid),mawatheeq_private.access_own(uuid),mawatheeq_private.access_for(uuid),
 mawatheeq_private.paper_manager(uuid),mawatheeq_private.paper_printer(uuid),mawatheeq_private.paper_case_label(text),
 mawatheeq_private.paper_row(mawatheeq_private.case_papers,uuid,boolean),mawatheeq_private.paper_request(text,text,jsonb),
 public.mawatheeq_paper_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.paper_request(text,text,jsonb),public.mawatheeq_paper_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
