-- BusinessFinder: accounts and daily allowance.
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- ── Profiles ────────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text,
  -- IANA timezone (e.g. "Asia/Karachi"). The daily allowance resets at midnight here.
  -- Set once, at sign-up or on the first search, so it can't be changed to get extra resets.
  timezone   text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users read their own profile" on public.profiles;
create policy "Users read their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "Users update their own profile" on public.profiles;
create policy "Users update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Users may change their name, never their timezone.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- ── Daily usage ─────────────────────────────────────────────────────────────
create table if not exists public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day     date not null,               -- the calendar day in the user's timezone
  results integer not null default 0 check (results >= 0),
  primary key (user_id, day)
);

alter table public.daily_usage enable row level security;

drop policy if exists "Users read their own usage" on public.daily_usage;
create policy "Users read their own usage" on public.daily_usage
  for select to authenticated using ((select auth.uid()) = user_id);

-- Only the server (service role) writes usage.
revoke insert, update, delete on public.daily_usage from anon, authenticated;

-- ── New user → profile ──────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text := new.raw_user_meta_data ->> 'timezone';
begin
  insert into public.profiles (id, full_name, timezone)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), ''),
    case when exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz end
  )
  on conflict (id) do nothing;
  return new;
exception when others then
  -- Never block a sign-up over the profile row; reserve_results() creates it later if missing.
  raise warning 'handle_new_user: % (%)', sqlerrm, sqlstate;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Allowance functions (server only) ───────────────────────────────────────
-- Takes up to p_requested results from today's allowance and returns what was granted.
-- p_requested = 0 just reads today's usage. Today = the current date in the user's timezone.
create or replace function public.reserve_results(p_user uuid, p_requested integer, p_daily_limit integer, p_timezone text)
returns table (granted integer, used integer, usage_day date, timezone text, resets_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz    text;
  v_day   date;
  v_used  integer;
  v_grant integer;
begin
  -- Fill in the timezone once (Google sign-ups don't send one), never overwrite it.
  insert into public.profiles (id, timezone)
  values (p_user, case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then p_timezone end)
  on conflict (id) do update
    set timezone = coalesce(public.profiles.timezone, excluded.timezone);

  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = p_user;
  v_day := (now() at time zone v_tz)::date;

  insert into public.daily_usage (user_id, day) values (p_user, v_day) on conflict do nothing;
  select d.results into v_used from public.daily_usage d where d.user_id = p_user and d.day = v_day for update;

  v_grant := greatest(0, least(greatest(p_requested, 0), p_daily_limit - v_used));
  if v_grant > 0 then
    update public.daily_usage d set results = d.results + v_grant where d.user_id = p_user and d.day = v_day;
  end if;

  return query select v_grant, v_used + v_grant, v_day, v_tz, ((v_day + 1)::timestamp at time zone v_tz);
end;
$$;

-- Gives back results that were reserved but not delivered (search stopped or found fewer).
create or replace function public.refund_results(p_user uuid, p_day date, p_count integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.daily_usage d
     set results = greatest(0, d.results - greatest(p_count, 0))
   where d.user_id = p_user and d.day = p_day;
$$;

-- Visitors can call RPCs with the public key, so lock these to the server's service role.
revoke all on function public.reserve_results(uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.refund_results(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.reserve_results(uuid, integer, integer, text) to service_role;
grant execute on function public.refund_results(uuid, date, integer) to service_role;

-- ── Profile pictures ────────────────────────────────────────────────────────
-- Public bucket: anyone can view a picture by its URL; each user can only write inside their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Avatars: users read their own folder" on storage.objects;
create policy "Avatars: users read their own folder" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Avatars: users upload to their own folder" on storage.objects;
create policy "Avatars: users upload to their own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Avatars: users update their own files" on storage.objects;
create policy "Avatars: users update their own files" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Avatars: users delete their own files" on storage.objects;
create policy "Avatars: users delete their own files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
