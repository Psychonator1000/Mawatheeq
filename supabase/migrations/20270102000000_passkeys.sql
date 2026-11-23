begin;
-- Passkeys (owner, 23 November 2026: «can we add passkey feature in the app? so that we don't have to enter password
-- each time … can't they do it through their phones as well?»): a person adds a passkey of this PC (Windows Hello) or of
-- their phone (Face ID, fingerprint; from a PC by its QR code), then signs in with it instead of the password, which
-- still works. The signature is checked by the «passkey» edge function; this database keeps the public keys and the
-- one-time challenges, and starts the session exactly as the password does. Only that function (service role) reaches
-- the service; each person lists and removes their own passkeys, and those with the staff power anyone's.

create table if not exists mawatheeq_private.passkeys (
  id text primary key check (id ~ '^[A-Za-z0-9_-]+$' and length(id) between 16 and 1400),
  user_id uuid not null references mawatheeq_private.accounts(id) on delete cascade,
  public_key jsonb not null,
  alg integer not null check (alg in (-7,-257)),
  counter bigint not null default 0,
  transports text[] not null default '{}',
  name text not null default '' check (length(name)<=80),
  created_at timestamptz not null default now(),
  last_used timestamptz
);
create index if not exists passkeys_user on mawatheeq_private.passkeys(user_id);
create table if not exists mawatheeq_private.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null check (challenge ~ '^[A-Za-z0-9_-]{43}$'),
  kind text not null check (kind in ('register','login')),
  user_id uuid references mawatheeq_private.accounts(id) on delete cascade,
  expires_at timestamptz not null default clock_timestamp()+interval '5 minutes'
);
alter table mawatheeq_private.passkeys enable row level security;
alter table mawatheeq_private.passkey_challenges enable row level security;
revoke all on mawatheeq_private.passkeys,mawatheeq_private.passkey_challenges from public,anon,authenticated;

/** The account of a live session of its own (not one the owner is looking through), or nothing. */
create or replace function mawatheeq_private.passkey_account(p_token text) returns mawatheeq_private.accounts
language plpgsql stable security definer set search_path='' as $$
declare a mawatheeq_private.accounts%rowtype;
begin
  if coalesce(p_token,'') !~ '^[a-f0-9]{64}$' then raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
  select u.* into a from mawatheeq_private.sessions s join mawatheeq_private.accounts u on u.id=s.user_id
   where s.token_hash=extensions.digest(p_token,'sha256') and s.expires_at>clock_timestamp() and u.enabled and s.impersonated_by is null;
  if a.id is null or not exists(select 1 from public.mawatheeq_members where user_id=a.id) then
    raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
  return a;
end $$;

/** For the «passkey» edge function only. */
create or replace function mawatheeq_private.passkey_service(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a mawatheeq_private.accounts%rowtype; k mawatheeq_private.passkeys%rowtype; c mawatheeq_private.passkey_challenges%rowtype;
  v_role text; v_token text; v_id uuid;
begin
  if p_action='account' then
    a:=mawatheeq_private.passkey_account(p_data->>'token');
    return jsonb_build_object('id',a.id,'username',a.username,'displayName',coalesce(nullif(a.display_name,''),a.username),
      'credentials',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'transports',to_jsonb(x.transports))) from mawatheeq_private.passkeys x where x.user_id=a.id),'[]'));
  elsif p_action='challenge_save' then
    delete from mawatheeq_private.passkey_challenges where expires_at<clock_timestamp();
    if (select count(*) from mawatheeq_private.passkey_challenges)>=2000 then raise exception 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.'; end if;
    insert into mawatheeq_private.passkey_challenges(challenge,kind,user_id)
      values(p_data->>'challenge',p_data->>'kind',nullif(p_data->>'userId','')::uuid) returning id into v_id;
    return jsonb_build_object('id',v_id);
  elsif p_action='challenge_take' then
    if coalesce(p_data->>'id','') !~ '^[0-9a-f-]{36}$' then return '{}'::jsonb; end if;
    delete from mawatheeq_private.passkey_challenges where id=(p_data->>'id')::uuid and kind=p_data->>'kind' returning * into c;
    if c.id is null or c.expires_at<clock_timestamp() then return '{}'::jsonb; end if;
    return jsonb_build_object('challenge',c.challenge,'userId',c.user_id);
  elsif p_action='add' then
    a:=mawatheeq_private.passkey_account(p_data->>'token');
    if a.id is distinct from nullif(p_data->>'userId','')::uuid then raise exception 'انتهت الجلسة. سجل الدخول مجدداً.' using errcode='28000'; end if;
    if (select count(*) from mawatheeq_private.passkeys where user_id=a.id)>=20 then raise exception 'الحد الأقصى 20 مفتاح مرور لكل حساب. احذف مفتاحاً قديماً أولاً.'; end if;
    if exists(select 1 from mawatheeq_private.passkeys where id=p_data->>'id') then raise exception 'مفتاح المرور هذا مضاف بالفعل.'; end if;
    insert into mawatheeq_private.passkeys(id,user_id,public_key,alg,counter,transports,name)
      values(p_data->>'id',a.id,p_data->'publicKey',(p_data->>'alg')::integer,greatest(0,coalesce((p_data->>'counter')::bigint,0)),
        coalesce((select array_agg(left(t,20)) from jsonb_array_elements_text(coalesce(p_data->'transports','[]')) t limit 8),'{}'),left(btrim(coalesce(p_data->>'name','')),80));
    return jsonb_build_object('id',p_data->>'id');
  elsif p_action='get' then
    select x.* into k from mawatheeq_private.passkeys x join mawatheeq_private.accounts u on u.id=x.user_id where x.id=p_data->>'id' and u.enabled;
    if k.id is null then return '{}'::jsonb; end if;
    return jsonb_build_object('id',k.id,'userId',k.user_id,'publicKey',k.public_key,'alg',k.alg,'counter',k.counter);
  elsif p_action='login' then
    select x.* into k from mawatheeq_private.passkeys x where x.id=p_data->>'id' for update;
    select * into a from mawatheeq_private.accounts where id=k.user_id;
    if k.id is null or a.id is null or not a.enabled then return jsonb_build_object('error','مفتاح المرور غير معروف. سجل الدخول بكلمة المرور.'); end if;
    -- A counter that does not move forward is a copied key: refused (both zero is a passkey that does not count).
    if (p_data->>'counter')::bigint<=k.counter and k.counter>0 then return jsonb_build_object('error','تعذر التحقق من مفتاح المرور. سجل الدخول بكلمة المرور.'); end if;
    select role into v_role from public.mawatheeq_members where user_id=a.id;
    if v_role is null then return jsonb_build_object('error','هذا الحساب غير مفعّل في مساحة المكتب.'); end if;
    update mawatheeq_private.passkeys set counter=greatest(counter,(p_data->>'counter')::bigint),last_used=clock_timestamp() where id=k.id;
    update mawatheeq_private.accounts set failures=0,locked_until=null where id=a.id;
    -- The session, as the password starts it (mawatheeq_private.local_login).
    delete from mawatheeq_private.sessions where expires_at<clock_timestamp();
    delete from mawatheeq_private.sessions where token_hash in
      (select token_hash from mawatheeq_private.sessions where user_id=a.id order by created_at desc offset 19);
    v_token:=encode(extensions.gen_random_bytes(32),'hex');
    insert into mawatheeq_private.sessions(token_hash,user_id,expires_at) values(extensions.digest(v_token,'sha256'),a.id,clock_timestamp()+interval '24 hours');
    return jsonb_build_object('token',v_token,'user',jsonb_build_object('id',a.id,'username',a.username,'role',v_role,'mustChangePassword',a.must_change_password));
  end if;
  raise exception 'إجراء غير معروف.';
end $$;

/** Each person's own passkeys, and anyone's for those with the staff power (to remove a lost phone's). */
create or replace function mawatheeq_private.passkey_request(p_token text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a mawatheeq_private.accounts%rowtype; v_user uuid; v_admin boolean; n integer;
begin
  a:=mawatheeq_private.passkey_account(p_token);
  v_admin:=exists(select 1 from public.mawatheeq_members where user_id=a.id and role='owner') or (mawatheeq_private.admin_powers(a.id) ? 'staff');
  v_user:=coalesce(nullif(p_data->>'userId','')::uuid,a.id);
  if v_user<>a.id and not v_admin then raise exception 'لا تملك صلاحية إدارة حسابات الموظفين.'; end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'createdAt',x.created_at,'lastUsed',x.last_used) order by x.created_at desc)
      from mawatheeq_private.passkeys x where x.user_id=v_user),'[]');
  elsif p_action='remove' then
    delete from mawatheeq_private.passkeys where id=p_data->>'id' and user_id=v_user;
    get diagnostics n=row_count;
    if n=0 then raise exception 'مفتاح المرور غير موجود.'; end if;
    return jsonb_build_object('removed',n);
  elsif p_action='remove_all' then
    delete from mawatheeq_private.passkeys where user_id=v_user;
    get diagnostics n=row_count;
    return jsonb_build_object('removed',n);
  end if;
  raise exception 'إجراء غير معروف.';
end $$;

create or replace function public.mawatheeq_passkey_service(p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.passkey_service(p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
create or replace function public.mawatheeq_passkey_request(p_token text,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 return mawatheeq_private.passkey_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;
revoke all on function mawatheeq_private.passkey_account(text),mawatheeq_private.passkey_service(text,jsonb),mawatheeq_private.passkey_request(text,text,jsonb),
 public.mawatheeq_passkey_service(text,jsonb),public.mawatheeq_passkey_request(text,text,jsonb) from public,anon,authenticated;
grant execute on function mawatheeq_private.passkey_service(text,jsonb),public.mawatheeq_passkey_service(text,jsonb) to service_role;
grant execute on function mawatheeq_private.passkey_request(text,text,jsonb),public.mawatheeq_passkey_request(text,text,jsonb) to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
