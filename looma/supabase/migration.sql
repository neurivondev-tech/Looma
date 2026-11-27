create table if not exists public.looma_videos (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.looma_comments (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.looma_state (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.looma_profile (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.looma_videos enable row level security;
alter table public.looma_comments enable row level security;
alter table public.looma_state enable row level security;
alter table public.looma_profile enable row level security;

create policy "Public Looma read" on public.looma_videos for select using (true);
create policy "Public Looma insert" on public.looma_videos for insert with check (true);
create policy "Public Looma update" on public.looma_videos for update using (true) with check (true);
create policy "Public Looma delete" on public.looma_videos for delete using (true);

create policy "Public Looma comments read" on public.looma_comments for select using (true);
create policy "Public Looma comments insert" on public.looma_comments for insert with check (true);

create policy "Public Looma state read" on public.looma_state for select using (true);
create policy "Public Looma state insert" on public.looma_state for insert with check (true);
create policy "Public Looma state update" on public.looma_state for update using (true) with check (true);

create policy "Public Looma profile read" on public.looma_profile for select using (true);
create policy "Public Looma profile insert" on public.looma_profile for insert with check (true);
create policy "Public Looma profile update" on public.looma_profile for update using (true) with check (true);
