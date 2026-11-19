begin;
-- No retry loops, again (owner, 19 November 2026: the database at 98% of its processor for hours, 3,670 errors an hour
-- reading «تغيّر التقرير من نافذة أخرى»). «Changed elsewhere, reload first» is raised as a serialization failure (40001),
-- which the API layer retries at once and without end; the entry points made after 5 November 2026 (the day's report,
-- requests, files, the look, the office computer's link) passed it through, so one stale save of a day's report kept the
-- database busy. As in 20261105000000_no_retry_loops, each now returns it once as a plain conflict (HTTP 409, PT409) with
-- the same message. Nothing else changes. Safe to run again.

create or replace function public.mawatheeq_daily_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.daily_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;

create or replace function public.mawatheeq_ticket_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.ticket_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;

create or replace function public.mawatheeq_files_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.files_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;

create or replace function public.mawatheeq_appearance_request(p_token text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.appearance_request(p_token,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;

create or replace function public.mawatheeq_files_bridge(p_key text,p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language plpgsql set search_path='' as $$
begin
 return mawatheeq_private.files_bridge(p_key,p_action,p_data);
exception when serialization_failure or deadlock_detected then
 raise exception '%', sqlerrm using errcode='PT409';
end $$;

notify pgrst,'reload schema';
commit;
