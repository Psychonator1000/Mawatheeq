begin;
-- Fee contracts and their numbers (owner, 19 December 2026: «is this connected to accounting» … «yes link them, accounting
-- is the source»; «if a number is taken by case, then that's it. next number shows up»; «don't make two cases take the same
-- number»; one accounting contract per case; «that doesn't mean that you take away the ability to type it here»).
--  * A fee contract in accounting (side «income») covers one case at most, and a case has one such contract.
--  * Every contract number is used once, across the cases' own «عقد الأتعاب» and accounting; a blank one takes the next
--    free number (the highest whole number in use, plus one).
--  * Accounting's contract fills its case's card (number, start date, amount), and the case's own save keeps those while it
--    is linked; with no contract in accounting the card is typed in the case as before.

/** The next free contract number: the highest whole number used by a case or a fee contract, plus one (one when none). */
create or replace function mawatheeq_private.next_contract_number(p_contract uuid default null) returns text
language sql stable security definer set search_path = '' as $$
 select (coalesce(max(n),0)+1)::text from (
  select btrim(payload->>'contractNumber')::numeric n from public.mawatheeq_cases
   where btrim(coalesce(payload->>'contractNumber','')) ~ '^[0-9]{1,15}$' and (p_contract is null or coalesce(payload->>'contractId','')<>p_contract::text)
  union all
  select btrim(number)::numeric from mawatheeq_private.fin_contracts where side='income' and btrim(number) ~ '^[0-9]{1,15}$' and (p_contract is null or id<>p_contract)) x;
$$;

/** Refuses a contract number another case or fee contract already has (its own cases and contract aside). */
create or replace function mawatheeq_private.check_contract_number(p_number text, p_cases text[], p_contract uuid default null) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_case text;
begin
 if btrim(coalesce(p_number,''))='' then return; end if;
 select coalesce(nullif(payload->>'code',''),nullif(payload->>'autoNumber',''),id) into v_case from public.mawatheeq_cases
  where btrim(coalesce(payload->>'contractNumber',''))=btrim(p_number) and not (id=any(coalesce(p_cases,'{}')))
   and (p_contract is null or coalesce(payload->>'contractId','')<>p_contract::text) limit 1;
 if v_case is not null then
  raise exception 'رقم العقد % مستخدم في القضية %. الرقم التالي المتاح: %.', btrim(p_number), v_case, mawatheeq_private.next_contract_number(p_contract); end if;
 if exists(select 1 from mawatheeq_private.fin_contracts where side='income' and btrim(number)=btrim(p_number) and (p_contract is null or id<>p_contract)) then
  raise exception 'رقم العقد % مستخدم في عقد آخر في المحاسبة. الرقم التالي المتاح: %.', btrim(p_number), mawatheeq_private.next_contract_number(p_contract); end if;
end $$;

/** A case's card from its fee contract in accounting (not a cancelled one); cleared when that contract no longer covers it. */
create or replace function mawatheeq_private.sync_case_contract(p_case text) returns void
language plpgsql security definer set search_path = '' as $$
declare k mawatheeq_private.fin_contracts%rowtype; p jsonb; np jsonb;
begin
 if coalesce(p_case,'')='' then return; end if;
 select payload into p from public.mawatheeq_cases where id=p_case for update;
 if p is null then return; end if;
 select * into k from mawatheeq_private.fin_contracts where side='income' and status<>'cancelled' and p_case=any(case_ids)
  order by start_date desc, created_at desc limit 1;
 if k.id is not null then
  np:=p||jsonb_build_object('contractNumber',k.number,'contractDate',to_char(k.start_date,'YYYY-MM-DD'),
   'contractFee',case when k.amount>0 then rtrim(rtrim(k.amount::text,'0'),'.') else '' end,'contractSource','accounting','contractId',k.id::text);
 elsif p->>'contractSource'='accounting' then
  np:=p-'contractSource'-'contractId'-'contractNumber'-'contractDate'-'contractFee';
 else return;
 end if;
 if np is distinct from p then update public.mawatheeq_cases set payload=np,revision=revision+1,updated_at=now() where id=p_case; end if;
end $$;

/** Before a fee contract is kept: one case, a free number (the next one when blank), and no second contract for its case. */
create or replace function mawatheeq_private.fin_contract_rules() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_other text;
begin
 if new.side<>'income' then return new; end if;
 if cardinality(new.case_ids)>1 then raise exception 'اربط عقد الأتعاب بقضية واحدة؛ لكل قضية عقدها ورقمها.'; end if;
 if btrim(new.number)='' then new.number:=mawatheeq_private.next_contract_number(new.id); end if;
 perform mawatheeq_private.check_contract_number(new.number, new.case_ids, new.id);
 if cardinality(new.case_ids)=1 and new.status<>'cancelled' then
  select number into v_other from mawatheeq_private.fin_contracts where side='income' and status<>'cancelled' and id<>new.id and new.case_ids[1]=any(case_ids) limit 1;
  if found then raise exception 'لهذه القضية عقد أتعاب في المحاسبة (رقم %). عدّله، أو ألغِه قبل عقد جديد.', coalesce(nullif(v_other,''),'بلا رقم'); end if;
 end if;
 return new;
end $$;

/** After a fee contract is kept or removed: the cards of the cases it covered and covers. */
create or replace function mawatheeq_private.fin_contract_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
 for v in select distinct unnest(coalesce(case when tg_op<>'INSERT' then old.case_ids end,'{}')||coalesce(case when tg_op<>'DELETE' then new.case_ids end,'{}')) loop
  perform mawatheeq_private.sync_case_contract(v);
 end loop;
 return null;
end $$;

drop trigger if exists fin_contract_rules on mawatheeq_private.fin_contracts;
create trigger fin_contract_rules before insert or update on mawatheeq_private.fin_contracts for each row execute function mawatheeq_private.fin_contract_rules();
drop trigger if exists fin_contract_sync on mawatheeq_private.fin_contracts;
create trigger fin_contract_sync after insert or update or delete on mawatheeq_private.fin_contracts for each row execute function mawatheeq_private.fin_contract_sync();

-- The case's own save: while accounting holds its contract, the card keeps accounting's values; otherwise a number typed
-- must be free, and a contract typed without one takes the next.
do $$
declare d text := pg_get_functiondef('mawatheeq_private.mawatheeq_save_case(jsonb)'::regprocedure);
 a1 text := $q$declare old jsonb;$q$;
 b1 text := $q$declare old jsonb; v_num text;$q$;
 a2 text := $q$ select payload into old from public.mawatheeq_cases where id=p_case->>'id';
$q$;
 b2 text := $q$ select payload into old from public.mawatheeq_cases where id=p_case->>'id';
 -- Fee contract numbers (owner, 19 December 2026): accounting's contract is kept as it is; a typed number is free.
 if old->>'contractSource'='accounting' then
  p_case:=p_case||jsonb_build_object('contractNumber',old->'contractNumber','contractDate',old->'contractDate','contractFee',old->'contractFee','contractSource',old->'contractSource','contractId',old->'contractId');
 else
  p_case:=p_case-'contractSource'-'contractId';
  v_num:=btrim(coalesce(p_case->>'contractNumber',''));
  if v_num='' and (coalesce(p_case->>'contractDate','')<>'' or btrim(coalesce(p_case->>'contractFee',''))<>'') then
   v_num:=mawatheeq_private.next_contract_number(); p_case:=p_case||jsonb_build_object('contractNumber',v_num);
  end if;
  if v_num<>'' and v_num is distinct from btrim(coalesce(old->>'contractNumber','')) then
   perform mawatheeq_private.check_contract_number(v_num, array[p_case->>'id'], null);
  end if;
 end if;
$q$;
begin
 if position('Fee contract numbers' in d)>0 then return; end if;
 if position(a1 in d)=0 or position(a2 in d)=0 then raise exception 'mawatheeq_save_case is not as expected'; end if;
 execute replace(replace(d,a1,b1),a2,b2);
end $$;

/** For the case card and the accounting form: the next free contract number. */
create or replace function mawatheeq_private.contract_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
 actor:=mawatheeq_private.authorize(p_token);
 perform mawatheeq_private.require_access(coalesce(mawatheeq_private.access_for(actor)->>'accountKind','')<>'client');
 if p_action='next' then return jsonb_build_object('next',mawatheeq_private.next_contract_number()); end if;
 raise exception 'العملية المطلوبة غير متاحة.';
end $$;
create or replace function public.mawatheeq_contract_request(p_token text, p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  return mawatheeq_private.contract_request(p_token, p_action, p_data);
exception when serialization_failure or deadlock_detected then
  raise exception '%', sqlerrm using errcode = 'PT409';
end $$;
revoke all on function mawatheeq_private.next_contract_number(uuid), mawatheeq_private.check_contract_number(text,text[],uuid), mawatheeq_private.sync_case_contract(text),
 mawatheeq_private.fin_contract_rules(), mawatheeq_private.fin_contract_sync(), mawatheeq_private.contract_request(text,text,jsonb), public.mawatheeq_contract_request(text,text,jsonb) from public;
grant execute on function mawatheeq_private.next_contract_number(uuid), mawatheeq_private.check_contract_number(text,text[],uuid), mawatheeq_private.sync_case_contract(text),
 mawatheeq_private.contract_request(text,text,jsonb), public.mawatheeq_contract_request(text,text,jsonb) to anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
