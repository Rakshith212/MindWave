-- Run once in Supabase Dashboard → SQL Editor. Safe to run again.
-- Adds a table for study sessions. It does not change mindwave_user_data.
create table if not exists public.mindwave_study_sessions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  mode text not null,
  planned_seconds integer not null check (planned_seconds > 0),
  status text not null check (status in ('running', 'paused', 'completed', 'stopped')),
  segments jsonb not null default '[]'::jsonb check (jsonb_typeof(segments) = 'array'),
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.mindwave_study_sessions enable row level security;

drop policy if exists "Read own sessions" on public.mindwave_study_sessions;
create policy "Read own sessions" on public.mindwave_study_sessions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Insert own sessions" on public.mindwave_study_sessions;
create policy "Insert own sessions" on public.mindwave_study_sessions
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "Update own sessions" on public.mindwave_study_sessions;
create policy "Update own sessions" on public.mindwave_study_sessions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- There is deliberately no delete policy: the app never removes study history.
grant select, insert, update on public.mindwave_study_sessions to authenticated;

-- A late or repeated upload must not replace a newer copy.
create or replace function public.mindwave_keep_newest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.client_updated_at < old.client_updated_at then
    return null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists mindwave_study_sessions_keep_newest on public.mindwave_study_sessions;
create trigger mindwave_study_sessions_keep_newest
  before update on public.mindwave_study_sessions
  for each row execute function public.mindwave_keep_newest();

-- Live updates for other signed-in devices.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mindwave_study_sessions'
  ) then
    alter publication supabase_realtime add table public.mindwave_study_sessions;
  end if;
end $$;
