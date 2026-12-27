begin;
-- Approving a case's data no longer asks for the source and its reference (owner, 27 December 2026: «remove these», on
-- «مصدر التحقق» and «مرجع المصدر الذي تمت مراجعته»). One that is still sent must be a proper one, as before.
do $do$
declare d text:=pg_get_functiondef((select oid from pg_proc where proname='office_request_impl' and pronamespace='mawatheeq_private'::regnamespace));
 old text:=$q$if coalesce(p_data->>'sourceType','') not in ('court_record','paper_original','client_original') or length(btrim(coalesce(p_data->>'sourceReference',''))) not between 1 and 2000 then raise exception 'حدد المصدر الذي راجعته ومرجعه. إرفاق PDF اختياري.'; end if;$q$;
 new text:=$q$if btrim(coalesce(p_data->>'sourceReference',''))<>'' and (coalesce(p_data->>'sourceType','') not in ('court_record','paper_original','client_original') or length(p_data->>'sourceReference')>2000) then raise exception 'المصدر المذكور غير صالح.'; end if;$q$;
begin
 if position(new in d)>0 then return; end if;
 if (length(d)-length(replace(d,old,'')))/length(old)<>1 then raise exception 'office_request_impl is not as expected'; end if;
 execute replace(d,old,new);
end $do$;
commit;
