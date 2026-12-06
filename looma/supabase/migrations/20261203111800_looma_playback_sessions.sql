create table if not exists public.looma_mux_playback_sessions (
  id uuid primary key default gen_random_uuid(),
  correlation_id_hash text not null unique
    check (correlation_id_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null references public.looma_videos (id) on delete cascade,
  mux_playback_id text not null check (length(mux_playback_id) between 1 and 512),
  mux_environment_id text not null check (length(mux_environment_id) between 1 and 128),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at)
);

create index if not exists looma_mux_playback_sessions_user_created_idx
  on public.looma_mux_playback_sessions (user_id, created_at desc);

create index if not exists looma_mux_playback_sessions_video_created_idx
  on public.looma_mux_playback_sessions (video_id, created_at desc);

create index if not exists looma_mux_playback_sessions_playback_created_idx
  on public.looma_mux_playback_sessions (mux_playback_id, created_at desc);

create index if not exists looma_mux_playback_sessions_expires_at_idx
  on public.looma_mux_playback_sessions (expires_at);

alter table public.looma_mux_playback_sessions enable row level security;

revoke all on table public.looma_mux_playback_sessions
  from public, anon, authenticated;

grant all on table public.looma_mux_playback_sessions to service_role;
