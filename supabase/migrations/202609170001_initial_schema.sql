-- Later Letter: private, durable scheduling and delivery foundation.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create type public.letter_visibility as enum ('private', 'public');
create type public.letter_status as enum ('pending_verification', 'scheduled', 'processing', 'delivered', 'failed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  recipient_email extensions.citext not null,
  subject text check (char_length(subject) <= 160),
  body text not null check (char_length(body) between 1 and 50000),
  visibility public.letter_visibility not null default 'private' check (visibility = 'private'),
  timezone text not null check (char_length(timezone) between 1 and 100),
  deliver_at timestamptz not null,
  status public.letter_status not null default 'pending_verification',
  email_verified_at timestamptz,
  processing_started_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivered_consistency check (status <> 'delivered' or delivered_at is not null),
  constraint cancelled_consistency check (status <> 'cancelled' or cancelled_at is not null)
);

create index letters_owner_idx on public.letters(user_id, created_at desc) where user_id is not null;
create index letters_due_idx on public.letters(deliver_at, next_attempt_at)
  where status = 'scheduled' and email_verified_at is not null and delivered_at is null;
create table public.letter_verifications (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index letter_verifications_letter_idx on public.letter_verifications(letter_id);

create table public.delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  success boolean not null default false,
  provider_message_id text,
  error text,
  unique(letter_id, attempt_number)
);
create index delivery_attempts_letter_idx on public.delivery_attempts(letter_id, attempt_number desc);

create table public.letter_audit_log (
  id bigint generated always as identity primary key,
  letter_id uuid not null references public.letters(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) <= 80),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index letter_audit_letter_idx on public.letter_audit_log(letter_id, created_at desc);
create index letter_audit_actor_idx on public.letter_audit_log(actor_user_id) where actor_user_id is not null;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters(id) on delete cascade,
  reporter_user_id uuid references auth.users(id) on delete set null,
  reason text not null check (reason in ('personal_information','harassment','spam','other')),
  details text check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open','reviewed','dismissed','actioned')),
  created_at timestamptz not null default now()
);
create index reports_letter_idx on public.reports(letter_id, created_at desc);
create index reports_reporter_idx on public.reports(reporter_user_id) where reporter_user_id is not null;

create table public.rate_limits (
  key_hash text primary key,
  window_started_at timestamptz not null default now(),
  hits integer not null default 1
);

create table public.cron_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  claimed_count integer not null default 0,
  delivered_count integer not null default 0,
  failed_count integer not null default 0,
  error text
);
create index cron_runs_started_idx on public.cron_runs(started_at desc);

create table public.heartbeat_state (
  id boolean primary key default true check (id),
  last_seen_at timestamptz not null default now(),
  beat_count bigint not null default 0
);
insert into public.heartbeat_state(id) values (true);

create table public.dev_email_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  recipient extensions.citext not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger letters_updated_at before update on public.letters for each row execute function public.set_updated_at();

create or replace function public.create_profile_for_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles(id) values (new.id) on conflict do nothing; return new; end $$;
create trigger auth_user_profile after insert on auth.users for each row execute function public.create_profile_for_user();

alter table public.profiles enable row level security;
alter table public.letters enable row level security;
alter table public.letter_verifications enable row level security;
alter table public.delivery_attempts enable row level security;
alter table public.letter_audit_log enable row level security;
alter table public.reports enable row level security;
alter table public.rate_limits enable row level security;
alter table public.cron_runs enable row level security;
alter table public.heartbeat_state enable row level security;
alter table public.dev_email_events enable row level security;

create policy "profiles_read_own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "letters_read_own" on public.letters for select to authenticated using ((select auth.uid()) = user_id);
create policy "attempts_read_for_owned_letters" on public.delivery_attempts for select to authenticated using (
  exists(select 1 from public.letters l where l.id = letter_id and l.user_id = (select auth.uid()))
);
create policy "audit_read_for_owned_letters" on public.letter_audit_log for select to authenticated using (
  exists(select 1 from public.letters l where l.id = letter_id and l.user_id = (select auth.uid()))
);

revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.letters, public.delivery_attempts, public.letter_audit_log to authenticated;
grant usage on schema public to service_role;
revoke all on all tables in schema public from service_role;
grant select, insert, delete on public.letters to service_role;
grant insert on public.letter_verifications to service_role;
grant insert on public.letter_audit_log to service_role;
grant insert on public.reports to service_role;
grant select, insert, update on public.cron_runs to service_role;
grant select, update on public.heartbeat_state to service_role;
grant select, insert on public.dev_email_events to service_role;
grant usage, select on sequence public.letter_audit_log_id_seq to service_role;

create or replace function public.consume_rate_limit(p_key_hash text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then return false; end if;
  insert into public.rate_limits(key_hash, window_started_at, hits)
  values(p_key_hash, now(), 1)
  on conflict(key_hash) do update set
    hits = case when public.rate_limits.window_started_at < now() - make_interval(secs => p_window_seconds) then 1 else public.rate_limits.hits + 1 end,
    window_started_at = case when public.rate_limits.window_started_at < now() - make_interval(secs => p_window_seconds) then now() else public.rate_limits.window_started_at end
  returning hits into current_hits;
  return current_hits <= p_limit;
end $$;

create or replace function public.verify_letter_token(p_token_hash text)
returns table(result text, deliver_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v record; v_letter public.letters%rowtype;
begin
  select lv.id,lv.letter_id,lv.token_hash,lv.expires_at,lv.used_at,lv.created_at into v from public.letter_verifications lv where lv.token_hash = p_token_hash for update;
  if not found then return query select 'invalid'::text, null::timestamptz; return; end if;
  select * into v_letter from public.letters l where l.id = v.letter_id for update;
  if v.used_at is not null then
    return query select (case when v_letter.email_verified_at is not null then 'already_verified' else 'invalid' end)::text, v_letter.deliver_at; return;
  end if;
  if v.expires_at < now() then return query select 'expired'::text, v_letter.deliver_at; return; end if;
  update public.letter_verifications set used_at = now() where id = v.id;
  update public.letters set status = 'scheduled', email_verified_at = coalesce(email_verified_at, now()),
    user_id = case when auth.uid() is not null and lower(coalesce(auth.jwt() ->> 'email','')) = lower(recipient_email::text) then auth.uid() else user_id end
    where id = v.letter_id;
  insert into public.letter_audit_log(letter_id, actor_user_id, action) values(v.letter_id, auth.uid(), 'verified');
  return query select 'verified'::text, v_letter.deliver_at;
end $$;

create or replace function public.claim_verified_letters()
returns integer language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'email','') = '' then return 0; end if;
  update public.letters set user_id = auth.uid()
    where user_id is null and email_verified_at is not null and lower(recipient_email::text) = lower(auth.jwt() ->> 'email');
  get diagnostics changed = row_count;
  return changed;
end $$;

create or replace function public.claim_due_letters(p_limit integer default 25)
returns setof public.letters language plpgsql security definer set search_path = '' as $$
begin
  update public.letters set status = 'scheduled', processing_started_at = null, next_attempt_at = now()
    where status = 'processing' and processing_started_at < now() - interval '20 minutes' and delivered_at is null;
  return query
    with due as (
      select id from public.letters
      where status = 'scheduled' and email_verified_at is not null and deliver_at <= now() and delivered_at is null
        and (next_attempt_at is null or next_attempt_at <= now())
      order by deliver_at asc limit greatest(1, least(p_limit, 100)) for update skip locked
    )
    update public.letters l set status = 'processing', processing_started_at = now(), last_error = null
    from due where l.id = due.id returning l.*;
end $$;

create or replace function public.complete_letter_delivery(p_letter_id uuid, p_provider_message_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  select attempt_count + 1 into n from public.letters where id = p_letter_id and status = 'processing' for update;
  if not found then return false; end if;
  insert into public.delivery_attempts(letter_id,attempt_number,finished_at,success,provider_message_id) values(p_letter_id,n,now(),true,p_provider_message_id);
  update public.letters set status='delivered',delivered_at=now(),provider_message_id=p_provider_message_id,attempt_count=n,next_attempt_at=null,processing_started_at=null where id=p_letter_id;
  insert into public.letter_audit_log(letter_id,action,metadata) values(p_letter_id,'delivered',jsonb_build_object('attempt',n));
  return true;
end $$;

create or replace function public.fail_letter_delivery(p_letter_id uuid, p_error text)
returns text language plpgsql security definer set search_path = '' as $$
declare n integer; next_time timestamptz; new_status public.letter_status;
begin
  select attempt_count + 1 into n from public.letters where id = p_letter_id and status = 'processing' for update;
  if not found then return 'ignored'; end if;
  if n >= 6 then new_status='failed'; next_time=null;
  else new_status='scheduled'; next_time=now() + case n when 1 then interval '5 minutes' when 2 then interval '30 minutes' when 3 then interval '2 hours' when 4 then interval '12 hours' else interval '24 hours' end;
  end if;
  insert into public.delivery_attempts(letter_id,attempt_number,finished_at,success,error) values(p_letter_id,n,now(),false,left(p_error,1000));
  update public.letters set status=new_status,attempt_count=n,next_attempt_at=next_time,processing_started_at=null,last_error=left(p_error,1000) where id=p_letter_id;
  insert into public.letter_audit_log(letter_id,action,metadata) values(p_letter_id,'delivery_failed',jsonb_build_object('attempt',n,'will_retry',new_status='scheduled'));
  return new_status::text;
end $$;

create or replace function public.manage_owned_letter(
  p_letter_id uuid,
  p_user_id uuid,
  p_action text,
  p_deliver_at timestamptz default null,
  p_visibility public.letter_visibility default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_letter public.letters%rowtype; v_metadata jsonb := '{}'::jsonb;
begin
  select * into v_letter from public.letters
    where id = p_letter_id and user_id = p_user_id for update;
  if not found then return false; end if;

  if p_action = 'cancel' then
    if v_letter.status not in ('pending_verification','scheduled','failed') then return false; end if;
    update public.letters set status='cancelled',cancelled_at=now(),next_attempt_at=null,processing_started_at=null
      where id=p_letter_id;
  elsif p_action = 'reschedule' then
    if v_letter.status not in ('pending_verification','scheduled','failed') or p_deliver_at is null or p_deliver_at <= now() then return false; end if;
    update public.letters set
      deliver_at=p_deliver_at,
      status=case when email_verified_at is null then 'pending_verification'::public.letter_status else 'scheduled'::public.letter_status end,
      attempt_count=0,next_attempt_at=null,processing_started_at=null,last_error=null
      where id=p_letter_id;
    v_metadata := jsonb_build_object('previous_deliver_at',v_letter.deliver_at,'new_deliver_at',p_deliver_at);
  else
    return false;
  end if;

  insert into public.letter_audit_log(letter_id,actor_user_id,action,metadata)
    values(p_letter_id,p_user_id,p_action,v_metadata);
  return true;
end $$;

create or replace function public.prepare_recipient_change(
  p_letter_id uuid,
  p_user_id uuid,
  p_recipient_email extensions.citext,
  p_token_hash text,
  p_expires_at timestamptz
)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_letter public.letters%rowtype;
begin
  if char_length(p_token_hash) <> 64 or p_expires_at <= now() then return null; end if;
  select * into v_letter from public.letters
    where id=p_letter_id and user_id=p_user_id
      and status in ('pending_verification','scheduled','failed')
    for update;
  if not found then return null; end if;

  update public.letter_verifications set used_at=now()
    where letter_id=p_letter_id and used_at is null;
  update public.letters set
    recipient_email=p_recipient_email,
    status='pending_verification',email_verified_at=null,
    attempt_count=0,next_attempt_at=null,processing_started_at=null,last_error=null
    where id=p_letter_id;
  insert into public.letter_verifications(letter_id,token_hash,expires_at)
    values(p_letter_id,p_token_hash,p_expires_at);
  insert into public.letter_audit_log(letter_id,actor_user_id,action,metadata)
    values(p_letter_id,p_user_id,'recipient',jsonb_build_object('recipient_changed',true));
  return v_letter.deliver_at;
end $$;

create or replace function public.get_public_letters(p_limit integer default 50, p_offset integer default 0)
returns table(id uuid, subject text, body text, created_at timestamptz, delivered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id,l.subject,l.body,l.created_at,l.delivered_at from public.letters l
  where l.visibility='public' and l.status='delivered' and l.delivered_at is not null and l.deliver_at <= now()
  order by l.delivered_at desc limit least(greatest(p_limit,1),100) offset greatest(p_offset,0)
$$;

create or replace function public.is_public_letter(p_letter_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.letters l where l.id=p_letter_id and l.visibility='public' and l.status='delivered' and l.deliver_at<=now())
$$;

create or replace function public.supabase_heartbeat()
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare beat_at timestamptz := clock_timestamp();
begin update public.heartbeat_state set last_seen_at=beat_at,beat_count=beat_count+1 where id=true; return beat_at; end $$;

revoke all on function public.consume_rate_limit(text,integer,integer) from public, anon, authenticated;
revoke all on function public.verify_letter_token(text) from public, anon, authenticated;
revoke all on function public.claim_verified_letters() from public, anon, authenticated;
revoke all on function public.claim_due_letters(integer) from public, anon, authenticated;
revoke all on function public.complete_letter_delivery(uuid,text) from public, anon, authenticated;
revoke all on function public.fail_letter_delivery(uuid,text) from public, anon, authenticated;
revoke all on function public.manage_owned_letter(uuid,uuid,text,timestamptz,public.letter_visibility) from public, anon, authenticated;
revoke all on function public.prepare_recipient_change(uuid,uuid,extensions.citext,text,timestamptz) from public, anon, authenticated;
revoke all on function public.get_public_letters(integer,integer) from public, anon, authenticated;
revoke all on function public.is_public_letter(uuid) from public, anon, authenticated;
revoke all on function public.supabase_heartbeat() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.create_profile_for_user() from public, anon, authenticated;
grant execute on function public.claim_verified_letters() to authenticated;
grant execute on function public.consume_rate_limit(text,integer,integer) to service_role;
grant execute on function public.verify_letter_token(text) to service_role;
grant execute on function public.claim_due_letters(integer) to service_role;
grant execute on function public.complete_letter_delivery(uuid,text) to service_role;
grant execute on function public.fail_letter_delivery(uuid,text) to service_role;
grant execute on function public.manage_owned_letter(uuid,uuid,text,timestamptz,public.letter_visibility) to service_role;
grant execute on function public.prepare_recipient_change(uuid,uuid,extensions.citext,text,timestamptz) to service_role;
grant execute on function public.supabase_heartbeat() to service_role;

comment on function public.supabase_heartbeat is 'Touched daily by an external Vercel Cron so an otherwise idle Supabase project remains active.';
