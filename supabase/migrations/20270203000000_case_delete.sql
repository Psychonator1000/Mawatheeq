begin;
-- Deleting a case for good (owner's boss, 20 December 2026: «add a delete option for a case to permanently delete it but add a
-- reason behind deleting it and when»; the owner chose: owners only, a whole copy kept 30 days so a mistake can be undone,
-- and no deleting while money is recorded against the case).
--  * Only the office's owners; the reason is required, and the case's code is typed to confirm.
--  * Refused while the case has accounting (a fee contract, entries, schedules, outside money) or collection files.
--  * The case goes with what belongs to it alone: its tasks and hearings (with their history, files and comments), its papers,
--    shared files, reviews, evidence, comments and history. Its paper file stays in the archive (other court levels may share
--    it), no longer linked, and is linked again on a restore.
--  * The log keeps, for good, the case's code, client and opponent, the reason, who and when. The whole copy stays 30 days for
--    «استعادة», then only the log line is kept.
create table if not exists mawatheeq_private.deleted_cases (
 id uuid primary key default gen_random_uuid(),
 case_id text not null,
 code text not null default '', client text not null default '', opponent text not null default '',
 reason text not null check (length(btrim(reason)) between 3 and 500),
 deleted_by uuid references mawatheeq_private.accounts(id) on delete set null,
 deleted_at timestamptz not null default clock_timestamp(),
 snapshot jsonb,
 restored_at timestamptz, restored_by uuid references mawatheeq_private.accounts(id) on delete set null
);
create index if not exists deleted_cases_at on mawatheeq_private.deleted_cases(deleted_at desc);
alter table mawatheeq_private.deleted_cases enable row level security;
revoke all on mawatheeq_private.deleted_cases from public, anon, authenticated;

/** What still ties a case to money, in words; empty when it may be deleted. */
create or replace function mawatheeq_private.case_money_links(p_id text) returns text[]
language sql stable security definer set search_path = '' as $$
 select array_remove(array[
  case when exists(select 1 from mawatheeq_private.fin_contracts where p_id=any(case_ids)) then 'عقد أتعاب في المحاسبة' end,
  case when exists(select 1 from mawatheeq_private.acc_moves where case_id=p_id) or exists(select 1 from mawatheeq_private.acc_move_lines where case_id=p_id) then 'قيود أو فواتير في الدفاتر' end,
  case when exists(select 1 from mawatheeq_private.acc_schedules where case_id=p_id) then 'جدول دفعات في الدفاتر' end,
  case when exists(select 1 from mawatheeq_private.acc_outside where case_id=p_id) then 'مبالغ خارج المكتب' end,
  case when exists(select 1 from mawatheeq_private.department_records where case_id=p_id and workspace='accounting') then 'حركات في المحاسبة' end,
  case when exists(select 1 from mawatheeq_private.department_records where case_id=p_id and workspace='collections') then 'ملفات تحصيل' end],null);
$$;

/** Thirty days on, a deleted case's copy is let go; its log line stays. */
create or replace function mawatheeq_private.case_delete_tidy() returns void
language sql security definer set search_path = '' as $$
 update mawatheeq_private.deleted_cases set snapshot=null where snapshot is not null and deleted_at<now()-interval '30 days';
$$;

create or replace function mawatheeq_private.case_delete_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid; c public.mawatheeq_cases%rowtype; v_works uuid[]; v_papers uuid[]; v_archive uuid[]; snap jsonb; v_links text[]; d mawatheeq_private.deleted_cases%rowtype;
 v_code text; v_reason text; t text;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>4000 then raise exception 'الطلب غير صالح.'; end if;
 perform mawatheeq_private.require_access(exists(select 1 from public.mawatheeq_members where user_id=actor and role='owner'));
 perform mawatheeq_private.case_delete_tidy();
 case p_action
 -- Before deleting: what ties it to money, and what goes with it.
 when 'check' then
  select * into c from public.mawatheeq_cases where id=p_data->>'id';
  if c.id is null then raise exception 'القضية غير موجودة.'; end if;
  return jsonb_build_object('blocked',to_jsonb(mawatheeq_private.case_money_links(c.id)),
   'work',(select count(*) from mawatheeq_private.work_items where payload->>'caseId'=c.id),
   'papers',(select count(*) from mawatheeq_private.case_papers where case_id=c.id),
   'files',(select count(*) from mawatheeq_private.case_files where case_id=c.id),
   'comments',(select count(*) from mawatheeq_private.comments where target_type='case' and target_id=c.id));
 when 'delete' then
  select * into c from public.mawatheeq_cases where id=p_data->>'id' for update;
  if c.id is null then raise exception 'القضية غير موجودة.'; end if;
  v_reason:=btrim(regexp_replace(coalesce(p_data->>'reason',''),'\s+',' ','g'));
  if length(v_reason) not between 3 and 500 then raise exception 'اكتب سبب الحذف.'; end if;
  v_code:=coalesce(nullif(btrim(c.payload->>'code'),''),nullif(btrim(c.payload->>'autoNumber'),''),c.id);
  if btrim(coalesce(p_data->>'confirm',''))<>v_code then raise exception 'اكتب كود القضية «%» للتأكيد.', v_code; end if;
  v_links:=mawatheeq_private.case_money_links(c.id);
  if cardinality(v_links)>0 then raise exception 'لا تُحذف القضية وعليها: %. احذفها أو انقلها أولاً.', array_to_string(v_links,'، '); end if;
  select coalesce(array_agg(id),'{}') into v_works from mawatheeq_private.work_items where payload->>'caseId'=c.id;
  select coalesce(array_agg(id),'{}') into v_papers from mawatheeq_private.case_papers where case_id=c.id;
  select coalesce(array_agg(id),'{}') into v_archive from mawatheeq_private.department_records where case_id=c.id and workspace='archive';
  -- The whole copy, table by table, to put back on a restore.
  snap:=jsonb_build_object('case',to_jsonb(c),'archive',to_jsonb(v_archive),
   'case_files',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_files x where case_id=c.id),
   'case_papers',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_papers x where case_id=c.id),
   'case_paper_log',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_paper_log x where paper_id=any(v_papers)),
   'case_reviews',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_reviews x where case_id=c.id),
   'case_evidence',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_evidence x where case_id=c.id),
   'case_changes',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.case_changes x where case_id=c.id),
   'client_case_history',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.client_case_history x where case_id=c.id),
   'work_items',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.work_items x where id=any(v_works)),
   'work_changes',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.work_changes x where work_id=any(v_works)),
   'work_files',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.work_files x where work_id=any(v_works)),
   'comments',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from mawatheeq_private.comments x where (target_type='case' and target_id=c.id) or (target_type='work' and target_id=any(v_works::text[]))));
  insert into mawatheeq_private.deleted_cases(case_id,code,client,opponent,reason,deleted_by,snapshot)
   values(c.id,v_code,coalesce(c.payload->>'client',''),coalesce(c.payload->>'opponent',''),v_reason,actor,snap) returning * into d;
  delete from mawatheeq_private.comments where (target_type='case' and target_id=c.id) or (target_type='work' and target_id=any(v_works::text[]));
  delete from mawatheeq_private.work_changes where work_id=any(v_works);
  delete from mawatheeq_private.work_items where id=any(v_works);
  delete from mawatheeq_private.case_reviews where case_id=c.id;
  delete from mawatheeq_private.case_evidence where case_id=c.id;
  delete from mawatheeq_private.case_changes where case_id=c.id;
  delete from mawatheeq_private.client_case_history where case_id=c.id;
  update mawatheeq_private.department_records set case_id=null where id=any(v_archive);
  delete from public.mawatheeq_cases where id=c.id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,c.id,'case_deleted');
  return jsonb_build_object('id',d.id,'code',v_code);
 -- The log: newest first, with whether a copy is still there to restore.
 when 'list' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'caseId',x.case_id,'code',x.code,'client',x.client,'opponent',x.opponent,'reason',x.reason,
    'by',coalesce(nullif(a.display_name,''),a.username,''),'at',x.deleted_at,'canRestore',x.snapshot is not null and x.restored_at is null,
    'until',case when x.snapshot is not null and x.restored_at is null then x.deleted_at+interval '30 days' end,
    'restoredAt',x.restored_at,'restoredBy',coalesce(nullif(b.display_name,''),b.username)) order by x.deleted_at desc)
   from (select * from mawatheeq_private.deleted_cases order by deleted_at desc limit 300) x
   left join mawatheeq_private.accounts a on a.id=x.deleted_by left join mawatheeq_private.accounts b on b.id=x.restored_by),'[]'::jsonb);
 -- Within 30 days: the case and everything that went with it, as they were.
 when 'restore' then
  select * into d from mawatheeq_private.deleted_cases where id=nullif(p_data->>'id','')::uuid for update;
  if d.id is null then raise exception 'السجل غير موجود.'; end if;
  if d.restored_at is not null then raise exception 'استُعيدت هذه القضية من قبل.'; end if;
  if d.snapshot is null then raise exception 'مضت 30 يوماً على الحذف؛ لم تعد النسخة محفوظة.'; end if;
  if exists(select 1 from public.mawatheeq_cases where id=d.case_id) then raise exception 'توجد قضية بهذا المعرّف الآن.'; end if;
  snap:=d.snapshot;
  insert into public.mawatheeq_cases select * from jsonb_populate_record(null::public.mawatheeq_cases, snap->'case');
  foreach t in array array['case_files','case_papers','case_paper_log','case_reviews','case_evidence','case_changes','client_case_history','work_items','work_changes','work_files','comments'] loop
   execute format('insert into mawatheeq_private.%I overriding system value select * from jsonb_populate_recordset(null::mawatheeq_private.%I, $1) on conflict do nothing', t, t) using coalesce(snap->t,'[]'::jsonb);
  end loop;
  update mawatheeq_private.department_records set case_id=d.case_id
   where id in (select (x#>>'{}')::uuid from jsonb_array_elements(coalesce(snap->'archive','[]'::jsonb)) x) and case_id is null;
  update mawatheeq_private.deleted_cases set restored_at=clock_timestamp(),restored_by=actor,snapshot=null where id=d.id;
  insert into public.mawatheeq_audit(actor,record_id,action) values(actor,d.case_id,'case_restored');
  return jsonb_build_object('caseId',d.case_id,'code',d.code);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

create or replace function public.mawatheeq_case_delete_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.case_delete_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
revoke all on function mawatheeq_private.case_money_links(text), mawatheeq_private.case_delete_tidy(), mawatheeq_private.case_delete_request(text,text,jsonb), public.mawatheeq_case_delete_request(text,text,jsonb) from public;
grant execute on function mawatheeq_private.case_delete_request(text,text,jsonb), public.mawatheeq_case_delete_request(text,text,jsonb) to anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
