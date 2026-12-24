-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.

create table if not exists public.weight_logs (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         uuid not null,
  day        date not null,          -- date and time as read on the phone
  at         time not null,
  lb         numeric(5,1) not null check (lb between 50 and 1000),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists weight_logs_day on public.weight_logs (user_id, day, at);

create table if not exists public.weight_plan (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  goal_lb     numeric(5,1) check (goal_lb between 50 and 1000),
  weekly_lb   numeric(4,2) not null default 1 check (weekly_lb between 0.25 and 2),
  start_day   date,                                                        -- where the pace line begins
  fast_short  smallint not null default 14 check (fast_short between 8 and 24),  -- hours, when above pace
  fast_long   smallint not null default 16 check (fast_long between 8 and 24),   -- hours, when well above
  over_lb     numeric(3,1) not null default 2 check (over_lb between 0.5 and 10),  -- what counts as well above
  updated_at  timestamptz not null default now()
);

create table if not exists public.weight_fasts (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day        date not null,
  start_at   timestamptz,
  end_at     timestamptz,
  skipped    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  check (skipped or (start_at is not null and end_at >= start_at))
);

-- Added later, so an existing database gets them too.
alter table public.weight_plan add column if not exists snacks jsonb;  -- light bites, a list of words
alter table public.weight_fasts add column if not exists log jsonb;    -- what happened during the fast

-- The app's key is public, so these rules are what keep the data private:
-- a signed-in user can only touch their own rows, and nobody else can touch any.
alter table public.weight_logs enable row level security;
alter table public.weight_plan enable row level security;
alter table public.weight_fasts enable row level security;

revoke all on public.weight_logs, public.weight_plan, public.weight_fasts from anon;
grant select, insert, update, delete on public.weight_logs, public.weight_plan, public.weight_fasts to authenticated;

drop policy if exists "own logs" on public.weight_logs;
create policy "own logs" on public.weight_logs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own plan" on public.weight_plan;
create policy "own plan" on public.weight_plan for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own fasts" on public.weight_fasts;
create policy "own fasts" on public.weight_fasts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
