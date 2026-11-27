create table if not exists public.looma_videos (
  id text primary key,
  value jsonb not null,
  created_at timestamptz not null default now(),
  uploader_id uuid references auth.users (id) on delete set null,
  status text not null default 'pending',
  published_at timestamptz
);

alter table public.looma_videos
  add column if not exists uploader_id uuid references auth.users (id) on delete set null;

alter table public.looma_videos
  add column if not exists status text not null default 'published';

alter table public.looma_videos
  alter column status set default 'pending';

alter table public.looma_videos
  add column if not exists published_at timestamptz;

update public.looma_videos
set published_at = created_at
where status = 'published'
  and published_at is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'looma_videos_status_check'
      and conrelid = 'public.looma_videos'::regclass
  ) then
    alter table public.looma_videos
      add constraint looma_videos_status_check
      check (status in ('pending', 'published', 'failed'));
  end if;
end;
$$;

create index if not exists looma_videos_published_at_idx
  on public.looma_videos (published_at desc)
  where status = 'published';

create index if not exists looma_videos_uploader_status_idx
  on public.looma_videos (uploader_id, status, created_at desc);

alter table public.looma_videos enable row level security;

drop policy if exists "Public Looma read" on public.looma_videos;
drop policy if exists "Public Looma insert" on public.looma_videos;
drop policy if exists "Public Looma update" on public.looma_videos;
drop policy if exists "Public Looma delete" on public.looma_videos;
drop policy if exists looma_videos_read_published_or_owned on public.looma_videos;
drop policy if exists looma_videos_insert_own on public.looma_videos;
drop policy if exists looma_videos_update_own on public.looma_videos;
drop policy if exists looma_videos_delete_own on public.looma_videos;

revoke all on table public.looma_videos from public, anon, authenticated;
grant select on table public.looma_videos to anon, authenticated;
grant all on table public.looma_videos to service_role;

create policy looma_videos_read_published_or_owned
  on public.looma_videos
  for select
  to anon, authenticated
  using (
    status = 'published'
    or (auth.uid() is not null and uploader_id = auth.uid())
  );

