begin;
-- «المساعد» (owner, 23 December 2026: an article's number asked for, answered with eight laws' articles recited in full):
-- when the texts or the list are already in front of the reader, the question is handed over with how short to be, beside
-- it; and an answer in English does not begin by saying that it is in English. Safe to run again.
do $$
declare def text; old text; new text;
begin
 select pg_get_functiondef(p.oid) into def from pg_proc p where p.pronamespace='mawatheeq_private'::regnamespace and p.proname='assistant_station';
 old:=$o$Names stay as they are.' else '' end,$o$;
 new:=$n$Names stay as they are. Do not mention this note.' else '' end
   ||case when r.context->>'brief'='yes' then case when r.context->>'lang'='en' then E'\nThe reader already sees the texts and lists. Answer in three short sentences at most, and do not copy or recite them.' else E'\n\nمهم: النصوص والقوائم معروضة أمام السائل. أجب في ثلاث جمل قصيرة على الأكثر، ولا تنسخها ولا تسردها.' end else '' end,$n$;
 if position(new in def)=0 then
  if position(old in def)=0 then raise exception 'assistant_station: the note is not as expected'; end if; execute replace(def,old,new); end if;
end $$;
commit;
