-- لاعِب في الثلاثة — online database setup
-- Paste this whole file into Supabase → SQL Editor → Run. It is safe to run again.

create table if not exists public.players (
  id text primary key check (id ~ '^Q[0-9]+$'),          -- one row per Wikidata player id: no duplicates
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.clubs (
  id text primary key check (id ~ '^Q[0-9]+$'),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.games (
  id text primary key check (char_length(id) between 3 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.searches (
  id text primary key check (char_length(id) between 3 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.edits (
  id text primary key check (char_length(id) between 3 and 80),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Basic data checks: a player record must carry at least one name
alter table public.players drop constraint if exists players_has_name;
alter table public.players add constraint players_has_name
  check (coalesce(data->>'nameAr','') <> '' or coalesce(data->>'nameEn','') <> '');

-- Permissions: everyone can READ (so the game works for viewers),
-- only the signed-in host can WRITE.
do $$
declare t text;
begin
  foreach t in array array['players','clubs','games','searches','edits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "read all" on public.%I', t);
    execute format('drop policy if exists "host insert" on public.%I', t);
    execute format('drop policy if exists "host update" on public.%I', t);
    execute format('drop policy if exists "host delete" on public.%I', t);
    execute format('create policy "read all" on public.%I for select using (true)', t);
    execute format('create policy "host insert" on public.%I for insert to authenticated with check (true)', t);
    execute format('create policy "host update" on public.%I for update to authenticated using (true) with check (true)', t);
    execute format('create policy "host delete" on public.%I for delete to authenticated using (true)', t);
  end loop;
end $$;
