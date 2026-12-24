begin;
-- «تقرير الأسبوع» is worded here, from its own numbers (owner, 24 December 2026): the first one written by the
-- assistant's computer had field names in it and gave one number to another line, and was thrown away four times.
-- Now it is always right, and is there even when that computer is off. Safe to run again.

/** «جلسة واحدة», «جلستان», «3 جلسات», «11 جلسة», «100 جلسة». */
create or replace function mawatheeq_private.counted(p_n integer,p_one text,p_two text,p_few text,p_many text,p_hundred text) returns text language sql immutable set search_path='' as $$
 select case when p_n=1 then p_one when p_n=2 then p_two when p_n%100 between 3 and 10 then p_n||' '||p_few when p_n%100 between 11 and 99 then p_n||' '||p_many else p_n||' '||p_hundred end
$$;

create or replace function mawatheeq_private.night_week_words(f jsonb) returns text language plpgsql immutable set search_path='' as $$
declare s integer:=(f->>'sittings')::integer; r integer:=(f->>'rulings')::integer; none integer:=(f->>'noResult')::integer; off integer:=(f->>'postponed')::integer; won integer:=(f->>'won')::integer; lost integer:=(f->>'lost')::integer;
 added integer:=(f->>'newCases')::integer; did integer:=(f->>'tasksDone')::integer; late integer:=(f->>'tasksLate')::integer; due integer:=(f->>'deadlinesNext')::integer; old integer:=(f->>'untouched')::integer;
 b_s integer:=(f#>>'{before,sittings}')::integer; b_r integer:=(f#>>'{before,rulings}')::integer; t text[]:='{}';
begin
 t:=t||(case when s=0 then 'لا جلسات هذا الأسبوع' else 'جلسات هذا الأسبوع: '||mawatheeq_private.counted(s,'جلسة واحدة','جلستان','جلسات','جلسة','جلسة') end
  ||case when b_s>0 then '، مقابل '||b_s||' في الأسبوع السابق' else '' end||'.'
  ||case when s>0 and none=s then ' ولم تُسجَّل النتيجة بعد.' when none>0 then ' منها '||none||' لم تُسجَّل نتيجتها بعد'||case when off>0 then '، و'||off||' أُجّلت' else '' end||'.' when off>0 then ' منها '||off||' أُجّلت.' else '' end);
 t:=t||(case when r=0 then 'لم يُسجَّل حكم صادر هذا الأسبوع' else 'الأحكام الصادرة: '||mawatheeq_private.counted(r,'حكم واحد','حكمان','أحكام','حكماً','حكم')||case when won+lost>0 then ' ('||concat_ws('، ',case when won>0 then won||' لصالحنا' end,case when lost>0 then lost||' غير صالحنا' end)||')' else '' end end
  ||case when b_r>0 then '، مقابل '||b_r||' في الأسبوع السابق' else '' end||'.');
 if added>0 then t:=t||('أُضيفت '||mawatheeq_private.counted(added,'قضية واحدة','قضيتان','قضايا','قضية','قضية')||' إلى السجل.'); end if;
 if did+late>0 then t:=t||(concat_ws('، ',case when did>0 then 'أُنجزت '||mawatheeq_private.counted(did,'مهمة واحدة','مهمتان','مهام','مهمة','مهمة') else 'لم تُنجز أي مهمة هذا الأسبوع' end,case when late>0 then 'والمتأخر الآن '||mawatheeq_private.counted(late,'مهمة واحدة','مهمتان','مهام','مهمة','مهمة') end)||'.'); end if;
 t:=t||(case when due=0 then 'لا مواعيد طعن في الأسبوع القادم.' else 'مواعيد الطعن في الأسبوع القادم: '||due||'.' end);
 if old>0 then t:=t||('قضايا متداولة لم تُحدَّث منذ ستين يوماً: '||old||'.'); end if;
 return array_to_string(t,E'\n');
end $$;

/** The week ended last Thursday (from eight that evening), once. */
create or replace function mawatheeq_private.night_week_write() returns void language plpgsql security definer set search_path='' as $$
declare v_now timestamp:=now() at time zone 'Asia/Kuwait'; v_to date; f jsonb;
begin
 v_to:=v_now::date-((extract(dow from v_now)::integer+3)%7);
 if v_to=v_now::date and extract(hour from v_now)<20 then v_to:=v_to-7; end if;
 if exists(select 1 from mawatheeq_private.night_notes where kind='week' and ref=v_to::text and body<>'') then return; end if;
 f:=mawatheeq_private.night_week(v_to);
 insert into mawatheeq_private.night_notes(kind,ref,source,body,data) values('week',v_to::text,md5(f::text),mawatheeq_private.night_week_words(f),f)
 on conflict (kind,ref) do update set source=excluded.source,body=excluded.body,data=excluded.data,tries=0,made_at=now();
end $$;
revoke all on function mawatheeq_private.counted(integer,text,text,text,text,text),mawatheeq_private.night_week_words(jsonb),mawatheeq_private.night_week_write() from public,anon,authenticated;

-- The assistant's computer is no longer asked for it, and whoever runs the office finds it written on opening the page.
do $do$
declare d text; a integer; b integer;
begin
 d:=pg_get_functiondef('mawatheeq_private.night_next()'::regprocedure);
 if position('night_week_write' in d)=0 then
  a:=position(' -- 2. The week, from Thursday evening.' in d); b:=position(' -- 3. New letters' in d);
  if a=0 or b<a then raise exception 'night_next is not as expected'; end if;
  execute left(d,a-1)||E' -- 2. The week: worded from its own numbers, not asked for.\n perform mawatheeq_private.night_week_write();\n'||substr(d,b);
 end if;
 d:=pg_get_functiondef('mawatheeq_private.night_request(text,text,jsonb)'::regprocedure);
 if position('night_week_write' in d)=0 then
  if position('if v_manage then select * into w ' in d)=0 then raise exception 'night_request is not as expected'; end if;
  execute replace(d,'if v_manage then select * into w ','if v_manage then perform mawatheeq_private.night_week_write(); select * into w ');
 end if;
end $do$;
update mawatheeq_private.night_jobs set status='failed',done_at=now(),facts=null where kind='week' and status='taken';
commit;
