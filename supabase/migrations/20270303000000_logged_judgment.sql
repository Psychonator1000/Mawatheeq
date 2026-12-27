-- A judgment that stands in a case's log and was never entered on the case (owner, 27 December 2026: «make sure the app
-- never make the same mistake again»): its appeal time was running and nothing counted it. The case's state now counts
-- it, until the judgment is entered. The page's `loggedJudgment` and `caseState` (lib/domain.ts) say the same, and
-- scripts/verify-case-state.mjs holds the two together.
create or replace function mawatheeq_private.logged_judgment(p jsonb, today date) returns jsonb language plpgsql immutable set search_path to '' as $f$
declare e jsonb; own date; mine text; label text; ty text; day date; at integer; had integer; found_day date; found_type text; found_at integer;
 since text:=to_char(today-150,'YYYY-MM-DD'); degrees constant text[]:=array['حكم أول درجة','حكم استئناف','حكم تمييز'];
begin
 if jsonb_typeof(p->'procedures') is distinct from 'array' then return null; end if;
 for e in select x from jsonb_array_elements(p->'procedures') x where x->>'date'>=since and (x->>'kind' like 'حكم%' or x->>'decision'='صدور الحكم') loop
  if mine is null then
   own:=mawatheeq_private.iso_day(p->>'date'); mine:=case when p->>'type'='حكم ابتدائي' then 'حكم أول درجة' else coalesce(p->>'type','') end;
   had:=coalesce(array_position(degrees,mine),0);
  end if;
  day:=mawatheeq_private.iso_day(e->>'date'); label:=coalesce(e->>'text','');
  continue when day is null or day<today-150 or day>today or day<=own;
  -- Work done on a judgment (its copy, its execution form) is not a judgment.
  continue when regexp_replace(label,E'^[ \n]*(حكم (ابتدائ[يى]|استئناف|تمييز|معارضة|معارضه)[ \n]*:?[ \n]*)?','') ~ '^(تصوير|استلام|سحب|استخراج)';
  ty:=case when label ~ E'^[ \n]*حكم ابتدائ[يى]' then 'حكم أول درجة' when label ~ E'^[ \n]*حكم استئناف' then 'حكم استئناف' when label ~ E'^[ \n]*حكم تمييز' then 'حكم تمييز'
   when label ~ E'^[ \n]*حكم معارض' then 'إشكال' else mine end;
  at:=coalesce(array_position(degrees,ty),0);
  -- One of a lower degree than the case's own judgment is behind it; one within weeks at the same degree is that same judgment.
  continue when own is not null and (at>0 and at<had or ty=mine and day-own<=45);
  if found_day is null or day>found_day or day=found_day and at>found_at then found_day:=day; found_type:=ty; found_at:=at; end if;
 end loop;
 return case when found_day is not null then jsonb_build_object('date',to_char(found_day,'YYYY-MM-DD'),'type',found_type) end;
end $f$;
revoke all on function mawatheeq_private.logged_judgment(jsonb,date) from public,anon,authenticated;

create or replace function mawatheeq_private.case_state(p jsonb, r jsonb, today date) returns jsonb language plpgsql immutable set search_path to '' as $function$
declare
 t text:=coalesce(p->>'type',''); days integer; outcome text; appeal text; criminal boolean; d date:=mawatheeq_private.iso_day(p->>'date');
 has_date boolean:=coalesce(p->>'date','')<>''; due date; exec_due date; remaining integer; elapsed integer; exec_remaining integer;
 eligible boolean; expired boolean; awaiting boolean; status text; alert text;
 rec text:=coalesce(p->>'appealRecorded',''); note text:=coalesce(p->>'executionNote',''); conf text:=coalesce(p->>'appealConfirmation','');
 o text:=coalesce(p->>'outcome',''); logged jsonb:=mawatheeq_private.logged_judgment(p,today);
 moved boolean:=coalesce(jsonb_typeof(p->'stages')='array' and jsonb_array_length(p->'stages')>0,false);
 -- What was marked before a newer judgment (appealed, finished) was said of the older one.
 stale boolean:=logged is not null and d is not null; higher boolean;
begin
 if t='حكم ابتدائي' then t:='حكم أول درجة'; end if;
 if logged is not null then t:=logged->>'type'; d:=(logged->>'date')::date; has_date:=true; end if;
 days:=case t when 'حكم أول درجة' then (r->>'first')::integer when 'حكم استئناف' then (r->>'appeal')::integer when 'حكم تمييز' then 0
  when 'إشكال' then (r->>'objection')::integer end;
 higher:=t in ('حكم استئناف','حكم تمييز');
 outcome:=case when o like 'غير صالح%' then 'غير صالحنا' when o like 'لصالحنا%' then 'لصالحنا' else 'غير محدد' end;
 -- «تم الاستئناف» and the old records' notes speak of the first judgment: they say nothing of a higher court's own.
 appeal:=case when stale then 'غير مؤكد' when conf<>'' then conf
  when rec like 'تم%' and not (higher and rec ~ 'است(ئن|نئ|ين|ن)اف') or (not moved and not higher and (position('تم الاستئناف' in coalesce(p->>'legacyNotes',''))>0 or position('يوجد استئناف' in coalesce(p->>'executionLegacy',''))>0)) then 'تم'
  when rec='لا يوجد' then 'لا يوجد' else 'غير مؤكد' end;
 criminal:=mawatheeq_private.norm_ar(p->>'role') in ('متهم','متهمه','جاني','جانيه') and outcome='غير صالحنا';
 due:=case when has_date and coalesce(days,0)<>0 and d is not null then d+days end;
 exec_due:=case when has_date and d is not null then d+(r->>'execution')::integer end;
 remaining:=due-today; elapsed:=today-d; exec_remaining:=exec_due-today;
 eligible:=not criminal and outcome='لصالحنا' and appeal='لا يوجد';
 expired:=case when due is not null then today>due when days=0 and exec_due is not null then today>exec_due else false end;
 awaiting:=not has_date and moved;
 status:=case
  when criminal then 'جنح'
  when awaiting then 'متداول'
  when not stale and (note='غير متداول' or rec='منتهي') then 'منتهي'
  when appeal='تم' then 'متداول'
  when outcome='لصالحنا' and note in ('تم عمل اجراءات التنفيذ','تم فتح ملف التنفيذ') then 'تنفيذ قائم'
  when logged is not null or not has_date or days is null or outcome='غير محدد' then 'بيانات ناقصة'
  when expired and appeal='لا يوجد' then case when outcome='لصالحنا' then 'جاهز للتنفيذ' when p->>'noActionConfirmation'='نعم' then 'منتهي'
   when p->>'noActionConfirmation'='لا' then 'متداول' else 'بانتظار تأكيد الإجراءات' end
  when appeal='غير مؤكد' then 'بانتظار تأكيد الطعن'
  else 'متداول' end;
 alert:=case when status='منتهي' then 'ملف منتهي' when appeal='تم' or awaiting then 'تم اتخاذ الإجراء' when days=0 then 'نهائي'
  when remaining is null then 'بيانات ناقصة' when remaining<0 then 'انتهت المهلة' when remaining<=(r->>'warning')::integer then 'خلال خمسة أيام'
  else 'ضمن المهلة' end;
 return jsonb_build_object('outcome',outcome,'appeal',appeal,'criminal',criminal,'due',coalesce(to_char(due,'YYYY-MM-DD'),''),'days',days,
  'remaining',remaining,'elapsed',elapsed,'executionDue',coalesce(to_char(exec_due,'YYYY-MM-DD'),''),'executionRemaining',exec_remaining,
  'eligible',eligible,'status',status,'alert',alert,'awaiting',awaiting,'logged',coalesce(logged->>'date',''));
end $function$;

-- The cases list keeps each case's state for the day: every state is worked out again.
update mawatheeq_private.case_list l set state=mawatheeq_private.case_state(c.payload,l.state_rules,l.state_day) from public.mawatheeq_cases c where c.id=l.id;
