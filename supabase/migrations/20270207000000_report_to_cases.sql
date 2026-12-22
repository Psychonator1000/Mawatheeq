begin;
-- Report lines reach their case (owner, 22 December 2026: «when someone puts a mission or a sitting, does it auto roll in
-- the sitting rolls or admin rolls?» — «Link report to rolls»): when a daily report is sent, or saved again after it was
-- sent, each hearing line and each court-work line that names a case is written into that case's log, by its own
-- save (revision, audit, history), so it shows in the case and in «رول الجلسات» / «رول الأعمال الإدارية». A sitting
-- already in the case on that day, a work already written with the same words that day, a line that came from a posted
-- sitting, and a line already written are left alone; the line is marked («logged») so it is never written twice. A case
-- busy with another save at that moment is tried again at the next save; the report itself is never held up by it.
create or replace function mawatheeq_private.report_to_cases(p_actor uuid, p_date date, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text; part text; i integer; l jsonb; lines jsonb; c record; procs jsonb; entry jsonb; v_last jsonb; v_next text; v_time text; v_court text; v_expert boolean; v_text text; v_out jsonb:=p_payload;
begin
 select coalesce(nullif(display_name,''),username) into v_name from mawatheeq_private.accounts where id=p_actor;
 foreach part in array array['hearings','admin'] loop
  lines:=case when jsonb_typeof(p_payload->part)='array' then p_payload->part else '[]'::jsonb end;
  for i in 0..jsonb_array_length(lines)-1 loop
   l:=lines->i;
   continue when jsonb_typeof(l) is distinct from 'object' or coalesce(l->>'caseId','')='' or coalesce(l->>'logged','')<>'';
   continue when part='hearings' and coalesce(l->>'key','')<>'';
   begin
    select x.id,x.payload,x.revision,x.archived into c from public.mawatheeq_cases x where x.id=l->>'caseId';
    continue when c.id is null or coalesce(c.archived,false);
    procs:=case when jsonb_typeof(c.payload->'procedures')='array' then c.payload->'procedures' else '[]'::jsonb end;
    if part='hearings' then
     if exists(select 1 from jsonb_array_elements(procs) x where x->>'kind' in ('جلسة','جلسة خبراء') and x->>'date'=p_date::text) then
      lines:=jsonb_set(lines,array[i::text,'logged'],'"exists"'); continue;
     end if;
     -- The entry that set the case's next sitting, as the app reads it (lib/case-desk.ts lastSitting).
     select t.x into v_last from jsonb_array_elements(procs) with ordinality t(x,n) where t.x->>'kind' in ('جلسة','جلسة خبراء','قيد الدعوى') order by coalesce(t.x->>'date','') collate "C" desc,t.n desc limit 1;
     v_next:=coalesce(l->>'nextDate',''); v_time:='';
     if v_next !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' or v_next<=p_date::text then v_next:=''; end if;
     -- No next sitting given: one the case already has after this day stays, never lost from the roll.
     if v_next='' and coalesce(v_last->>'followup','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and v_last->>'followup'>p_date::text then
      v_next:=v_last->>'followup'; v_time:=coalesce(v_last->>'nextTime','');
     end if;
     -- At the experts when the line's place says so, or when that is where the case was due.
     v_court:=coalesce(nullif(btrim(l->>'court'),''),nullif(btrim(v_last->>'court'),''),c.payload->>'court','');
     v_expert:=v_court like '%خبراء%' or (v_last->>'followup'=p_date::text and coalesce(v_last->>'venue','') in ('إدارة الخبراء','الخبراء'));
     entry:=jsonb_build_object('id',gen_random_uuid()::text,'date',p_date::text,'kind',case when v_expert then 'جلسة خبراء' else 'جلسة' end,
      'venue',case when v_expert then 'إدارة الخبراء' else 'المحكمة' end,'court',v_court,'decision','',
      'text',concat_ws(' — ',nullif(btrim(l->>'result'),''),nullif(btrim(l->>'next'),'')),
      'followup',v_next,'nextTime',v_time,'recordedBy',coalesce(v_name,''),'source','التقرير اليومي');
    else
     v_text:=concat_ws(' — ',nullif(btrim(l->>'text'),''),nullif(btrim(l->>'result'),''));
     continue when v_text='';
     if exists(select 1 from jsonb_array_elements(procs) x where x->>'date'=p_date::text and btrim(coalesce(x->>'text',''))=v_text) then
      lines:=jsonb_set(lines,array[i::text,'logged'],'"exists"'); continue;
     end if;
     entry:=jsonb_build_object('id',gen_random_uuid()::text,'date',p_date::text,'text',v_text,'lawyer',coalesce(v_name,''),'status','منجز','followup','','source','التقرير اليومي');
    end if;
    perform mawatheeq_private.mawatheeq_save_case(c.payload||jsonb_build_object('procedures',procs||jsonb_build_array(entry),'revision',c.revision));
    lines:=jsonb_set(lines,array[i::text,'logged'],to_jsonb(entry->>'id'));
   exception when others then
    null; -- left unmarked: said on the line, and written at the next save
   end;
  end loop;
  if jsonb_typeof(p_payload->part)='array' then v_out:=jsonb_set(v_out,array[part],lines); end if;
 end loop;
 return v_out;
end $$;
revoke all on function mawatheeq_private.report_to_cases(uuid,date,jsonb) from public, anon, authenticated;

do $$
declare d text := pg_get_functiondef('mawatheeq_private.daily_request(text,text,jsonb)'::regprocedure);
 a1 text := $q$  if jsonb_typeof(p_data->'payload') is distinct from 'object' then raise exception 'محتوى التقرير غير صالح.'; end if;$q$;
 b1 text := $q$  if jsonb_typeof(p_data->'payload') is distinct from 'object' then raise exception 'محتوى التقرير غير صالح.'; end if;
  -- Report lines reach their case: on sending, and on each save after it was sent.
  if coalesce((p_data->>'submit')::boolean,false) or exists(select 1 from mawatheeq_private.daily_reports x where x.user_id=actor and x.report_date=v_date and x.submitted_at is not null) then
   p_data:=jsonb_set(p_data,'{payload}',mawatheeq_private.report_to_cases(actor,v_date,p_data->'payload'));
  end if;$q$;
begin
 if position('Report lines reach their case' in d)>0 then return; end if;
 if position(a1 in d)=0 then raise exception 'daily_request is not as expected'; end if;
 execute replace(d,a1,b1);
end $$;
commit;
