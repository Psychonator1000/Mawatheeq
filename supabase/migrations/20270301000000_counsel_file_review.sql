-- «مراجعة واعتماد» (the office, 27 December 2026): the advisor marks, in one click on a case, that he worked on the file and
-- went over it. Kept with the case's other reviews under a scope of its own, «file»; it approves neither the judgment's data
-- nor the announcement, which stay the office admins'. Only an account of the kind «مستشار» may press it, in its own name;
-- taking it back adds a line rather than removing one. The mark holds until someone else changes the case.
alter table mawatheeq_private.case_reviews drop constraint if exists case_reviews_scope_check;
alter table mawatheeq_private.case_reviews add constraint case_reviews_scope_check check (scope in ('judgment','announcement','file'));

create or replace function mawatheeq_private.office_review_json_impl(r mawatheeq_private.case_reviews)
 returns jsonb
 language sql
 stable
 set search_path to ''
as $function$
 select jsonb_build_object('id',r.id,'caseId',r.case_id,'scope',r.scope,'decision',r.decision,
   'caseRevision',r.case_revision,'evidence',r.evidence,'details',r.details,
   'reviewer',a.username,'createdAt',r.created_at,
   'current',case when r.scope='file' then r.decision='verified' and not exists (
     select 1 from mawatheeq_private.case_changes h
     where h.case_id=r.case_id and h.revision>r.case_revision and h.actor_id is distinct from r.reviewer_id)
    else r.decision='verified' and c.revision=r.case_revision and not exists (
     select 1 from jsonb_array_elements(r.evidence) e
     left join mawatheeq_private.case_evidence l on l.id=(e->>'id')::uuid
     left join public.mawatheeq_documents d on d.id=l.document_id
     where l.id is null or not l.active or l.revision<>(e->>'linkRevision')::integer
       or d.id is null or d.revision<>(e->>'documentRevision')::integer or d.file_key is null
   ) end)
 from public.mawatheeq_cases c join mawatheeq_private.accounts a on a.id=r.reviewer_id where c.id=r.case_id;
$function$;

create or replace function mawatheeq_private.counsel_file_review(p_actor uuid, p_token text, p_data jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare a jsonb:=mawatheeq_private.access_for(p_actor); c public.mawatheeq_cases%rowtype; last mawatheeq_private.case_reviews%rowtype;
 r mawatheeq_private.case_reviews%rowtype; v_on boolean; v_by text;
begin
 perform mawatheeq_private.require_access(mawatheeq_private.has_section(p_actor,'verification') and mawatheeq_private.can_case(p_actor,p_data->>'caseId') and (a->>'canEdit')::boolean);
 if a->>'accountKind' is distinct from 'counsel' then raise exception 'مراجعة الملف واعتماده لحساب المستشار.' using errcode='42501'; end if;
 if jsonb_typeof(p_data->'on') is distinct from 'boolean' then raise exception 'الطلب غير صالح.'; end if;
 v_on:=(p_data->>'on')::boolean;
 select * into c from public.mawatheeq_cases where id=p_data->>'caseId' for update;
 if c.id is null then raise exception 'احفظ القضية أولاً.'; end if;
 select * into last from mawatheeq_private.case_reviews where case_id=c.id and scope='file' order by id desc limit 1;
 if v_on then
  -- He approves the case as he sees it: one saved by someone else meanwhile is opened again first.
  if c.revision is distinct from (p_data->>'caseRevision')::integer then raise exception 'تغيّرت القضية أثناء فتحها. أغلقها وافتحها ثم راجعها.' using errcode='40001'; end if;
  if last.id is not null and last.decision='verified' and last.reviewer_id=p_actor and last.case_revision=c.revision then return mawatheeq_private.office_review_json(last); end if;
 elsif last.id is null or last.decision<>'verified' or last.reviewer_id<>p_actor then raise exception 'لا توجد مراجعة باسمك لإلغائها.';
 end if;
 -- Pressed by an admin who switched into the account: said beside the mark.
 select u.username into v_by from mawatheeq_private.sessions s join mawatheeq_private.accounts u on u.id=s.impersonated_by
  where s.token_hash=extensions.digest(p_token,'sha256');
 insert into mawatheeq_private.case_reviews(case_id,scope,decision,case_revision,evidence,details,reviewer_id)
  values(c.id,'file',case when v_on then 'verified' else 'needs_review' end,c.revision,'[]',jsonb_strip_nulls(jsonb_build_object('notes','','switchedBy',v_by)),p_actor) returning * into r;
 insert into public.mawatheeq_audit(actor,record_id,action) values(p_actor,c.id,'review_file:'||r.decision);
 return mawatheeq_private.office_review_json(r);
end $function$;
revoke all on function mawatheeq_private.counsel_file_review(uuid,text,jsonb) from public,anon,authenticated;

do $do$
declare d text:=pg_get_functiondef((select oid from pg_proc where proname='office_request_core' and pronamespace='mawatheeq_private'::regnamespace));
 old text:=$q$ when 'work_page' then$q$;
 new text:=$q$ when 'review_file' then
  return mawatheeq_private.counsel_file_review(actor,p_token,p_data);
$q$;
begin
 if position('counsel_file_review' in d)>0 then return; end if;
 if (length(d)-length(replace(d,old,'')))/length(old)<>1 then raise exception 'office_request_core is not as expected'; end if;
 execute replace(d,old,new||old);
end $do$;
