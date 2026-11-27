create table public.looma_video_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null,
  event_type text not null
    check (event_type in ('impression', 'play', 'progress', 'pause', 'complete', 'skip')),
  playback_position_seconds numeric(12, 3) not null default 0
    check (playback_position_seconds >= 0),
  watched_seconds numeric(12, 3) not null default 0
    check (watched_seconds >= 0),
  video_duration_seconds numeric(12, 3)
    check (video_duration_seconds is null or video_duration_seconds > 0),
  completion_ratio numeric(5, 4) not null default 0
    check (completion_ratio between 0 and 1),
  recommendation_source_shelf text,
  created_at timestamptz not null default now()
);

create table public.looma_watch_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null,
  playback_position_seconds numeric(12, 3) not null default 0
    check (playback_position_seconds >= 0),
  duration_seconds numeric(12, 3)
    check (duration_seconds is null or duration_seconds > 0),
  completion_ratio numeric(5, 4) not null default 0
    check (completion_ratio between 0 and 1),
  is_completed boolean not null default false,
  last_watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index looma_video_events_user_created_at_idx
  on public.looma_video_events (user_id, created_at desc);
create index looma_video_events_video_created_at_idx
  on public.looma_video_events (video_id, created_at desc);
create index looma_video_events_created_at_idx
  on public.looma_video_events (created_at desc);

create index looma_watch_progress_video_id_idx
  on public.looma_watch_progress (video_id);
create index looma_watch_progress_user_last_watched_idx
  on public.looma_watch_progress (user_id, last_watched_at desc);
create index looma_watch_progress_last_watched_idx
  on public.looma_watch_progress (last_watched_at desc);

alter table public.looma_video_events enable row level security;
alter table public.looma_watch_progress enable row level security;

revoke all on table public.looma_video_events from public, anon, authenticated;
revoke all on table public.looma_watch_progress from public, anon, authenticated;

grant select, insert on table public.looma_video_events to authenticated;
grant select, insert, update, delete on table public.looma_watch_progress to authenticated;

create policy looma_video_events_select_own
  on public.looma_video_events
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy looma_video_events_insert_own
  on public.looma_video_events
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy looma_watch_progress_select_own
  on public.looma_watch_progress
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy looma_watch_progress_insert_own
  on public.looma_watch_progress
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy looma_watch_progress_update_own
  on public.looma_watch_progress
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_watch_progress_delete_own
  on public.looma_watch_progress
  for delete
  to authenticated
  using (auth.uid() = user_id);
