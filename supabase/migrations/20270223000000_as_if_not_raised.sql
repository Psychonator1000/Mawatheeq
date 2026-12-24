begin;
-- «اعتبار الدعوى كأن لم تكن» ends a claim as a dismissal does: it is no loss for the one it was raised against. The first
-- readings said otherwise in four cases (owner's register, 24 December 2026). Safe to run again.
do $do$
declare d text:=pg_get_functiondef('mawatheeq_private.night_answer(text,jsonb)'::regprocedure);
begin
 if position('كان لم' in d)=0 then
  if position('~ ''رفض|عدم (جواز|قبول)|سقوط|بطلان''' in d)=0 then raise exception 'night_answer is not as expected'; end if;
  execute replace(d,'~ ''رفض|عدم (جواز|قبول)|سقوط|بطلان''','~ ''رفض|عدم (جواز|قبول)|سقوط|بطلان|كان لم (تكن|يكن)''');
 end if;
end $do$;
update mawatheeq_private.night_notes n set body='unclear' from public.mawatheeq_cases c
 where n.kind='check' and c.id=n.ref and mawatheeq_private.normalized(n.data->>'quote') ~ 'كان لم (تكن|يكن)' and mawatheeq_private.normalized(n.data->>'quote') !~ 'الغاء'
  and n.body=case mawatheeq_private.night_side(c.payload->>'role',c.payload->>'type') when 'against' then 'lost' when 'raised' then 'won' end;
commit;
