begin;
-- The statement of claim no longer carries the subscription line nor the statement's date (owner, 17 November 2026:
-- the boss asked to remove «الخاص بخط الاشتراك رقم (…)» and its date), so a claim is no longer held back for want of the
-- subscription number (20261214000000 had made it required). The number is still read and kept on the file.
-- Safe to run again.
do $$ declare d text;
 with_phone text:=$q$array['company','defendant','nationality','address','amount','amountWords','account','phone','orderNumber','demandDate']$q$;
 without text:=$q$array['company','defendant','nationality','address','amount','amountWords','account','orderNumber','demandDate']$q$;
begin
 d:=pg_get_functiondef('mawatheeq_private.department_request_base(text,text,jsonb)'::regprocedure);
 if position(with_phone in d)>0 then execute replace(d,with_phone,without);
 elsif position(without in d)=0 then raise exception 'department_request_base is not the expected version';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
