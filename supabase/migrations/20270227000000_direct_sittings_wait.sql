begin;
-- The sittings a lead's people put straight into a case wait for him as their reports do (owner, 26 December 2026:
-- «yeah sure all in 1st of jan», on whether sittings posted outside the report should wait too). Whatever button they
-- are entered from, the server keeps them here until whoever confirms their reports confirms them; the rest of what was
-- saved with them is saved at once. Nothing changes for anyone whose reports nobody confirms. Safe to run again.
create table if not exists mawatheeq_private.held_sittings (
 id uuid primary key default gen_random_uuid(),
 case_id text not null references public.mawatheeq_cases(id) on delete cascade,
 user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
 -- The entry for the case's log, and the date for the office's calendar («المهام والجلسات»): either, or both for one sitting.
 entry jsonb, item jsonb,
 state text not null default 'waiting' check (state in ('waiting','confirmed','returned')),
 note text, settled_by uuid, settled_at timestamptz, created_at timestamptz not null default clock_timestamp(),
 check (entry is not null or item is not null));
alter table mawatheeq_private.held_sittings enable row level security;
revoke all on mawatheeq_private.held_sittings from public,anon,authenticated;
create index if not exists held_sittings_user_idx on mawatheeq_private.held_sittings(user_id) where state<>'confirmed';
create index if not exists held_sittings_case_idx on mawatheeq_private.held_sittings(case_id);

-- What puts a case on the roll: a sitting, or the filing of a claim with its first date (lib/case-desk.ts, setsNext).
create or replace function mawatheeq_private.sets_sitting(p jsonb) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p->>'kind' in ('جلسة','جلسة خبراء') or (p->>'kind'='قيد الدعوى' and coalesce(p->>'followup','')<>''),false) $$;
-- What a sitting says, to tell a changed one from the same one sent back with the rest of the case.
create or replace function mawatheeq_private.sitting_says(p jsonb) returns text language sql immutable set search_path='' as $$
 select concat_ws('|',coalesce(p->>'kind',''),coalesce(p->>'date',''),coalesce(p->>'venue',''),coalesce(p->>'court',''),coalesce(p->>'decision',''),coalesce(p->>'text',''),
  coalesce(p->>'followup',''),coalesce(p->>'nextTime',''),coalesce(p->>'expert',''),coalesce(p->>'expert2',''),coalesce(p->>'expert3',''),coalesce(p->>'expertFloor',''),coalesce(p->>'expertOffice','')) $$;
-- Every entry of a case's log, of this level and of the ones closed before it.
create or replace function mawatheeq_private.case_entries(p jsonb) returns setof jsonb language sql immutable set search_path='' as $$
 select value from jsonb_array_elements(case when jsonb_typeof(p->'procedures')='array' then p->'procedures' else '[]'::jsonb end)
 union all select x.value from jsonb_array_elements(case when jsonb_typeof(p->'stages')='array' then p->'stages' else '[]'::jsonb end) s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value->'procedures')='array' then s.value->'procedures' else '[]'::jsonb end) x $$;
-- Whether a report's hearings name this case: a line added from the day's list carries it in its key («h:case:day»).
create or replace function mawatheeq_private.report_names(p_payload jsonb,p_case text) returns boolean language sql immutable set search_path='' as $$
 select exists(select 1 from jsonb_array_elements(case when jsonb_typeof(p_payload->'hearings')='array' then p_payload->'hearings' else '[]'::jsonb end) l
  where l.value->>'caseId'=p_case or starts_with(coalesce(l.value->>'key',''),'h:'||p_case||':')) $$;

-- One held sitting as the app shows it, the case named by what the reader may see of it.
create or replace function mawatheeq_private.held_json(h mawatheeq_private.held_sittings,p_viewer uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare a jsonb:=mawatheeq_private.access_for(p_viewer); c jsonb; v_lead uuid:=mawatheeq_private.report_approver(h.user_id);
begin
 select mawatheeq_private.case_for_view(x.payload,coalesce(a->'view','{}'::jsonb),coalesce(a->>'accountKind','')) into c from public.mawatheeq_cases x where x.id=h.case_id;
 return jsonb_build_object('id',h.id,'caseId',h.case_id,'userId',h.user_id,'state',h.state,'note',coalesce(h.note,''),
  'name',(select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.accounts u where u.id=h.user_id),
  'to',coalesce((select coalesce(nullif(u.display_name,''),u.username) from mawatheeq_private.accounts u where u.id=coalesce(case when h.state='returned' then h.settled_by end,v_lead)),''),
  'kind',coalesce(h.entry->>'kind','موعد'),'date',coalesce(h.entry->>'date',h.item->>'dueDate',''),'court',coalesce(nullif(h.entry->>'court',''),h.item->>'location',''),
  'text',coalesce(nullif(h.entry->>'text',''),h.item->>'title',''),'next',coalesce(case when h.entry is null then h.item->>'dueDate' else h.entry->>'followup' end,''),
  'time',coalesce(case when h.entry is null then h.item->>'dueTime' else h.entry->>'nextTime' end,''),
  'code',coalesce(nullif(c->>'code',''),c->>'autoNumber',''),'client',coalesce(nullif(c->>'clientEntityName',''),c->>'client',''),'opponent',coalesce(c->>'opponent',''));
end $$;

create or replace function mawatheeq_private.hold_sitting(p_user uuid,p_case text,p_entry jsonb,p_item jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare h mawatheeq_private.held_sittings;
begin
 if p_entry is not null then
  -- Entered again, corrected or after it came back: it takes the place of the one before it.
  delete from mawatheeq_private.held_sittings x where x.case_id=p_case and x.user_id=p_user and x.state<>'confirmed' and x.entry is not null
   and (x.entry->>'id'=p_entry->>'id' or (x.entry->>'date'=p_entry->>'date' and x.entry->>'kind'=p_entry->>'kind'));
 else
  -- The next date a waiting sitting sets goes with it: one sitting is one thing to confirm.
  update mawatheeq_private.held_sittings set item=p_item where id=(select x.id from mawatheeq_private.held_sittings x where x.case_id=p_case and x.user_id=p_user and x.state='waiting'
    and x.entry->>'followup'=p_item->>'dueDate' order by x.created_at desc limit 1) returning * into h;
  if h.id is not null then return mawatheeq_private.held_json(h,p_user); end if;
  delete from mawatheeq_private.held_sittings x where x.case_id=p_case and x.user_id=p_user and x.state<>'confirmed' and x.entry is null
   and (x.item->>'id'=p_item->>'id' or x.item->>'dueDate'=p_item->>'dueDate');
 end if;
 insert into mawatheeq_private.held_sittings(case_id,user_id,entry,item) values(p_case,p_user,p_entry,p_item) returning * into h;
 return mawatheeq_private.held_json(h,p_user);
end $$;

-- Saving a case: the sittings in it that are new, or no longer say what they said, wait; everything else is saved.
create or replace function mawatheeq_private.save_case_held(p_actor uuid,p_case jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare old jsonb; x jsonb; o jsonb; c jsonb; v_keep jsonb:='[]'; v_new jsonb:='[]'; v_held jsonb:='[]'; v_records boolean; a jsonb;
begin
 if jsonb_typeof(p_case)='object' then p_case:=p_case-'heldSittings'; end if;
 if jsonb_typeof(p_case->'procedures') is distinct from 'array' or mawatheeq_private.report_approver(p_actor) is null then return mawatheeq_private.mawatheeq_save_case(p_case); end if;
 a:=mawatheeq_private.access_for(p_actor);
 -- «تعديل وحذف الجلسات والإجراءات» is given to a few by name: with it a recorded sitting is still changed at once.
 v_records:=coalesce(a->'adminPowers','[]'::jsonb) ? 'records';
 select payload into old from public.mawatheeq_cases where id=p_case->>'id';
 for x in select value from jsonb_array_elements(p_case->'procedures') loop
  if jsonb_typeof(x)='object' and mawatheeq_private.sets_sitting(x) then
   o:=null;
   select e into o from mawatheeq_private.case_entries(old) e where mawatheeq_private.sitting_says(e)=mawatheeq_private.sitting_says(x) or e->>'id'=x->>'id'
    order by (mawatheeq_private.sitting_says(e)=mawatheeq_private.sitting_says(x)) desc limit 1;
   if o is null or (not v_records and mawatheeq_private.sitting_says(o)<>mawatheeq_private.sitting_says(x)) then
    v_new:=v_new||jsonb_build_array(x);
    if o is not null then v_keep:=v_keep||jsonb_build_array(o); end if;
    continue;
   end if;
  end if;
  v_keep:=v_keep||jsonb_build_array(x);
 end loop;
 if not v_records and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(old->'procedures')='array' then old->'procedures' else '[]'::jsonb end) e where mawatheeq_private.sets_sitting(e.value)
   and not exists(select 1 from mawatheeq_private.case_entries(p_case) n where n->>'id'=e.value->>'id' or mawatheeq_private.sitting_says(n)=mawatheeq_private.sitting_says(e.value))) then
  raise exception 'لا تُحذف جلسة مسجلة من هذا الحساب. اطلب حذفها ممن يعتمد تقاريرك.' using errcode='42501';
 end if;
 if v_new='[]'::jsonb then return mawatheeq_private.mawatheeq_save_case(p_case); end if;
 p_case:=jsonb_set(p_case,'{procedures}',v_keep);
 if old is null or (p_case-'revision') is distinct from (old-'revision') then c:=mawatheeq_private.mawatheeq_save_case(p_case); else c:=old; end if;
 for x in select value from jsonb_array_elements(v_new) loop v_held:=v_held||jsonb_build_array(mawatheeq_private.hold_sitting(p_actor,c->>'id',x,null)); end loop;
 return c||jsonb_build_object('heldSittings',v_held);
end $$;

-- One row of the office's calendar written as «save_work» writes it, for a sitting confirmed after it was entered.
create or replace function mawatheeq_private.put_work(p_item jsonb,p_writer uuid,p_by uuid) returns void language plpgsql security definer set search_path='' as $$
declare w mawatheeq_private.work_items; v_id uuid:=(p_item->>'id')::uuid; v_done timestamptz;
begin
 perform pg_advisory_xact_lock(hashtext('office-work-'||v_id::text));
 select * into w from mawatheeq_private.work_items where id=v_id for update;
 v_done:=case when p_item->>'status'='done' then coalesce(w.completed_at,clock_timestamp()) end;
 insert into mawatheeq_private.work_items(id,payload,revision,created_by,updated_by,completed_at) values(v_id,p_item,coalesce(w.revision,0)+1,p_writer,p_by,v_done)
  on conflict(id) do update set payload=excluded.payload,revision=excluded.revision,updated_by=p_by,updated_at=clock_timestamp(),completed_at=v_done;
 insert into mawatheeq_private.work_changes(work_id,before_payload,after_payload,revision,actor_id) values(v_id,w.payload,p_item,coalesce(w.revision,0)+1,p_by);
end $$;

-- Confirmed: into the case as it was entered, under the name of whoever entered it, and onto the calendar.
create or replace function mawatheeq_private.write_held(p_id uuid,p_by uuid) returns void language plpgsql security definer set search_path='' as $$
declare h mawatheeq_private.held_sittings; c record; procs jsonb; w jsonb;
begin
 perform pg_advisory_xact_lock(hashtext('mawatheeq-case-writes'));
 select * into h from mawatheeq_private.held_sittings where id=p_id for update;
 if h.id is null or h.state<>'waiting' then raise exception 'هذه الجلسة لا تنتظر الاعتماد.'; end if;
 select x.payload,x.revision,x.archived into c from public.mawatheeq_cases x where x.id=h.case_id;
 if coalesce(c.archived,false) then raise exception 'القضية مؤرشفة. أعدها إلى السجل ثم اعتمد الجلسة.'; end if;
 if h.entry is not null then
  procs:=case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]'::jsonb end;
  if exists(select 1 from jsonb_array_elements(procs) x where x.value->>'id'=h.entry->>'id') then
   select jsonb_agg(case when x.value->>'id'=h.entry->>'id' then h.entry else x.value end order by x.ordinality) into procs from jsonb_array_elements(procs) with ordinality x;
  elsif exists(select 1 from jsonb_array_elements(procs) x where x.value->>'kind'=h.entry->>'kind' and x.value->>'date'=h.entry->>'date') then
   raise exception 'للقضية جلسة مسجلة بتاريخ %. راجعها في القضية، وأعد هذه إلى كاتبها إن كانت مكررة.',to_char((h.entry->>'date')::date,'DD/MM/YYYY');
  else procs:=procs||jsonb_build_array(h.entry); end if;
  perform mawatheeq_private.mawatheeq_save_case(c.payload||jsonb_build_object('procedures',procs,'revision',c.revision));
  -- The day's own row on the calendar is closed with what was decided, as «تسجيل جلسة» does.
  for w in select i.payload from mawatheeq_private.work_items i where i.payload->>'caseId'=h.case_id and i.payload->>'kind'='hearing' and i.payload->>'dueDate'=h.entry->>'date'
    and i.payload->>'status' not in ('done','not_done','cancelled') loop
   perform mawatheeq_private.put_work(w||jsonb_build_object('status','done','completionNote',coalesce(nullif(btrim(h.entry->>'text'),''),'سُجلت الجلسة في القضية')),h.user_id,p_by);
  end loop;
 end if;
 if h.item is not null then perform mawatheeq_private.put_work(h.item,h.user_id,p_by); end if;
 update mawatheeq_private.held_sittings set state='confirmed',settled_by=p_by,settled_at=clock_timestamp(),note=null where id=h.id;
end $$;

-- The sittings waiting for this person, by the same rule as the reports: whoever confirms for their writer, else the
-- nearest one above him, else the office's managers. One named in a report that waits is confirmed with that report.
create or replace function mawatheeq_private.sittings_waiting(actor uuid,p_reviewer boolean) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(mawatheeq_private.held_json(h,actor) order by coalesce(nullif(h.entry->>'followup',''),h.item->>'dueDate',h.entry->>'date'),h.created_at),'[]')
 from mawatheeq_private.held_sittings h
  cross join lateral (select coalesce(mawatheeq_private.report_approver(h.user_id),(select l.id from mawatheeq_private.accounts l where l.id=mawatheeq_private.team_lead(h.user_id) and l.enabled)) lead) x
 where h.state='waiting' and h.user_id<>actor and (x.lead=actor or (x.lead is null and p_reviewer))
  and not exists(select 1 from mawatheeq_private.daily_reports r where r.user_id=h.user_id and r.confirm_state='waiting' and r.report_date::text=h.entry->>'date' and mawatheeq_private.report_names(r.payload,h.case_id)) $$;

do $do$
declare d text; f text; pair text[];
begin
 -- Every save of a case passes the one door above.
 d:=pg_get_functiondef('mawatheeq_private.local_request_impl(text,text,jsonb)'::regprocedure);
 if position('save_case_held' in d)=0 then
  if position($q$when 'save_case' then result:=mawatheeq_private.mawatheeq_save_case(p_data->'case');$q$ in d)=0 then raise exception 'local_request_impl is not as expected'; end if;
  execute replace(d,$q$when 'save_case' then result:=mawatheeq_private.mawatheeq_save_case(p_data->'case');$q$,$q$when 'save_case' then result:=mawatheeq_private.save_case_held(a.id,p_data->'case');$q$);
 end if;
 -- «المهام والجلسات»: a sitting's date new to the calendar waits too; naming who attends a date the case has does not.
 d:=pg_get_functiondef('mawatheeq_private.office_request_impl(text,text,jsonb)'::regprocedure);
 if position('hold_sitting' in d)=0 then
  f:=$q$    insert into mawatheeq_private.work_items(id,payload,revision,created_by,updated_by,completed_at) values(v_id,item,v_next,v_actor,v_actor,v_completed)$q$;
  if (length(d)-length(replace(d,f,'')))/length(f)<>1 then raise exception 'office_request_impl is not as expected'; end if;
  execute replace(d,f,$q$    if item->>'kind'='hearing' and item->>'status' in ('open','in_progress','postponed') and mawatheeq_private.report_approver(v_actor) is not null
     and (w.id is null or w.payload->>'status' in ('done','not_done','cancelled') or (w.payload->>'dueDate',w.payload->>'dueTime',w.payload->>'caseId') is distinct from (item->>'dueDate',item->>'dueTime',item->>'caseId'))
     and not exists(select 1 from public.mawatheeq_cases kase cross join lateral mawatheeq_private.case_entries(kase.payload) entry where kase.id=v_case and entry->>'followup'=v_date) then
     return item||jsonb_build_object('revision',coalesce(w.revision,0),'held',mawatheeq_private.hold_sitting(v_actor,v_case,null,item));
    end if;
$q$||f);
 end if;
 -- The reports page: what waits, confirming and returning, and what of one's own waits or came back.
 d:=pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 if position('sittings_waiting' in d)=0 then
  foreach pair slice 1 in array array[
   [$q$jsonb_build_object('waiting',mawatheeq_private.reports_waiting(actor,reviewer),
$q$,$q$jsonb_build_object('waiting',mawatheeq_private.reports_waiting(actor,reviewer),'sittings',mawatheeq_private.sittings_waiting(actor,reviewer),
$q$],
   [$q$  -- The revision stays, so a copy the writer has open is not refused;$q$,
    $q$  -- The sittings he entered himself that this report names go in first, as he entered them.
  for v_name in select h.id::text from mawatheeq_private.held_sittings h where h.user_id=v_user and h.state='waiting' and h.entry->>'date'=v_date::text and mawatheeq_private.report_names(r.payload,h.case_id) loop
   begin perform mawatheeq_private.write_held(v_name::uuid,actor); exception when others then null; -- still waiting: shown on its own, with the reason when pressed
   end;
  end loop;
  -- The revision stays, so a copy the writer has open is not refused;$q$],
   [$q$ elsif p_action='set_confirmer' then$q$,
    $q$ elsif p_action in ('confirm_sitting','return_sitting','drop_sitting') then
  select h.user_id,h.state into v_user,v_name from mawatheeq_private.held_sittings h where h.id=nullif(p_data->>'id','')::uuid;
  if p_action='drop_sitting' then
   perform mawatheeq_private.require_access(v_user=actor);
   delete from mawatheeq_private.held_sittings where id=(p_data->>'id')::uuid and state<>'confirmed';
   return '{}'::jsonb;
  end if;
  if v_user is null or v_name<>'waiting' then raise exception 'هذه الجلسة لا تنتظر الاعتماد.'; end if;
  perform mawatheeq_private.require_access(v_user<>actor and (reviewer or v_user in (select b.user_id from mawatheeq_private.team_below(actor) b)));
  if p_action='confirm_sitting' then perform mawatheeq_private.write_held((p_data->>'id')::uuid,actor); return '{}'::jsonb; end if;
  v_name:=btrim(coalesce(p_data->>'note',''));
  if length(v_name) not between 1 and 500 then raise exception 'اكتب ما المطلوب تعديله (حتى 500 حرف).'; end if;
  update mawatheeq_private.held_sittings set state='returned',note=v_name,settled_by=actor,settled_at=clock_timestamp() where id=(p_data->>'id')::uuid and state='waiting';
  return '{}'::jsonb;

 elsif p_action='set_confirmer' then$q$],
   [$q$then jsonb_array_length(mawatheeq_private.reports_waiting(actor,reviewer)) else 0 end,$q$,
    $q$then jsonb_array_length(mawatheeq_private.reports_waiting(actor,reviewer)) else 0 end,
   'sittings',case when exists(select 1 from mawatheeq_private.held_sittings h where h.state='waiting') then jsonb_array_length(mawatheeq_private.sittings_waiting(actor,reviewer)) else 0 end,
   'held',(select coalesce(jsonb_agg(mawatheeq_private.held_json(h,actor) order by h.created_at),'[]') from mawatheeq_private.held_sittings h where h.user_id=actor and h.state<>'confirmed'),$q$]
  ] loop
   if (length(d)-length(replace(d,pair[1],'')))/length(pair[1])<>1 then raise exception 'daily_request is not as expected: %',left(pair[1],80); end if;
   d:=replace(d,pair[1],pair[2]);
  end loop;
  execute d;
 end if;
 -- A report's row says which of its cases have such a sitting, and the count of what waits in it includes them.
 d:=pg_get_functiondef('mawatheeq_private.daily_row(mawatheeq_private.daily_reports)'::regprocedure);
 if position('held_sittings' in d)=0 then
  f:=$q$jsonb_build_object('confirm',r.confirm_state,$q$;
  if position(f in d)=0 then raise exception 'daily_row is not as expected'; end if;
  execute replace(d,f,$q$jsonb_build_object('heldCases',(select coalesce(jsonb_agg(h.case_id),'[]') from mawatheeq_private.held_sittings h where h.user_id=r.user_id and h.state='waiting' and h.entry->>'date'=r.report_date::text),'confirm',r.confirm_state,$q$);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.reports_waiting(uuid,boolean)'::regprocedure);
 if position('held_sittings' in d)=0 then
  f:=$q$'hearings',(select count(*) from mawatheeq_private.report_unwritten(r.payload) u where u.part='hearings'),$q$;
  if position(f in d)=0 then raise exception 'reports_waiting is not as expected'; end if;
  execute replace(d,f,$q$'hearings',(select count(*) from mawatheeq_private.report_unwritten(r.payload) u where u.part='hearings')
    +(select count(*) from mawatheeq_private.held_sittings h where h.user_id=r.user_id and h.state='waiting' and h.entry->>'date'=r.report_date::text and mawatheeq_private.report_names(r.payload,h.case_id)
      and not exists(select 1 from mawatheeq_private.report_unwritten(r.payload) u where u.part='hearings' and u.line->>'caseId'=h.case_id)),$q$);
 end if;
end $do$;
revoke all on function mawatheeq_private.sets_sitting(jsonb),mawatheeq_private.sitting_says(jsonb),mawatheeq_private.case_entries(jsonb),mawatheeq_private.report_names(jsonb,text),
 mawatheeq_private.held_json(mawatheeq_private.held_sittings,uuid),mawatheeq_private.hold_sitting(uuid,text,jsonb,jsonb),mawatheeq_private.save_case_held(uuid,jsonb),
 mawatheeq_private.put_work(jsonb,uuid,uuid),mawatheeq_private.write_held(uuid,uuid),mawatheeq_private.sittings_waiting(uuid,boolean) from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
