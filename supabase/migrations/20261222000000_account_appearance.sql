begin;
-- Each person's look of the app (theme, background, motion, text size…) kept with their account, so it follows them to
-- any computer or address (owner, 17 November 2026: the move to the new address left everyone with the defaults).
-- Purely cosmetic: it never touches records or permissions. The performance setting stays with each computer.
-- Safe to run again.
create table if not exists mawatheeq_private.account_appearance (
  user_id uuid primary key references mawatheeq_private.accounts(id) on delete cascade,
  appearance jsonb not null default '{}' check (jsonb_typeof(appearance)='object' and length(appearance::text)<=4000),
  updated_at timestamptz not null default now()
);
alter table mawatheeq_private.account_appearance enable row level security;
revoke all on mawatheeq_private.account_appearance from public,anon,authenticated;

create or replace function mawatheeq_private.appearance_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid; r mawatheeq_private.account_appearance%rowtype;
begin
 actor:=mawatheeq_private.authorize(p_token);
 if p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>5000 then raise exception 'الطلب غير صالح أو كبير جداً.'; end if;
 case p_action
 when 'get' then
  select * into r from mawatheeq_private.account_appearance where user_id=actor;
  return jsonb_build_object('appearance',coalesce(r.appearance,'{}'::jsonb),'at',r.updated_at);
 when 'save' then
  if jsonb_typeof(p_data->'appearance')<>'object' then raise exception 'الطلب غير صالح.'; end if;
  insert into mawatheeq_private.account_appearance(user_id,appearance,updated_at) values(actor,p_data->'appearance',now())
   on conflict (user_id) do update set appearance=excluded.appearance,updated_at=now() returning * into r;
  return jsonb_build_object('at',r.updated_at);
 else raise exception 'العملية المطلوبة غير متاحة.';
 end case;
end $$;

create or replace function public.mawatheeq_appearance_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$ select mawatheeq_private.appearance_request(p_token,p_action,p_data); $$;
revoke all on function mawatheeq_private.appearance_request(text,text,jsonb),public.mawatheeq_appearance_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.appearance_request(text,text,jsonb),public.mawatheeq_appearance_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
