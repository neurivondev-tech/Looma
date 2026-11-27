
create table if not exists public.looma_legacy_state_archive (
  legacy_id text primary key,
  value jsonb not null,
  created_at timestamptz not null,
  archived_at timestamptz not null default now()
);

create table if not exists public.looma_legacy_profile_archive (
  legacy_id text primary key,
  value jsonb not null,
  created_at timestamptz not null,
  archived_at timestamptz not null default now()
);

alter table public.looma_legacy_state_archive enable row level security;
alter table public.looma_legacy_profile_archive enable row level security;

revoke all on table public.looma_legacy_state_archive
  from public, anon, authenticated, service_role;
revoke all on table public.looma_legacy_profile_archive
  from public, anon, authenticated, service_role;

do $$
begin
  if to_regclass('public.looma_state') is not null then
    execute $copy$
      insert into public.looma_legacy_state_archive (legacy_id, value, created_at)
      select id, value, created_at from public.looma_state
      on conflict (legacy_id) do nothing
    $copy$;
    execute 'revoke all on table public.looma_state from public, anon, authenticated';
    execute 'drop policy if exists "Public Looma state read" on public.looma_state';
    execute 'drop policy if exists "Public Looma state insert" on public.looma_state';
    execute 'drop policy if exists "Public Looma state update" on public.looma_state';
  end if;

  if to_regclass('public.looma_profile') is not null then
    execute $copy$
      insert into public.looma_legacy_profile_archive (legacy_id, value, created_at)
      select id, value, created_at from public.looma_profile
      on conflict (legacy_id) do nothing
    $copy$;
    execute 'revoke all on table public.looma_profile from public, anon, authenticated';
    execute 'drop policy if exists "Public Looma profile read" on public.looma_profile';
    execute 'drop policy if exists "Public Looma profile insert" on public.looma_profile';
    execute 'drop policy if exists "Public Looma profile update" on public.looma_profile';
  end if;

  if to_regclass('public.looma_comments') is not null then
    execute 'revoke insert, update, delete on table public.looma_comments from public, anon, authenticated';
    execute 'drop policy if exists "Public Looma comments insert" on public.looma_comments';
  end if;
end
$$;

create table if not exists public.looma_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (length(username) between 1 and 80),
  display_name text not null check (length(display_name) between 1 and 120),
  bio text not null default '' check (length(bio) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.looma_user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  dark_mode boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.looma_video_likes (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists public.looma_saved_videos (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists public.looma_creator_follows (
  user_id uuid not null references auth.users (id) on delete cascade,
  creator_user_id uuid not null references public.looma_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, creator_user_id),
  check (user_id <> creator_user_id)
);

create table if not exists public.looma_playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.looma_playlist_videos (
  user_id uuid not null references auth.users (id) on delete cascade,
  playlist_id uuid not null,
  video_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, playlist_id, video_id),
  foreign key (playlist_id, user_id)
    references public.looma_playlists (id, user_id) on delete cascade
);

create table if not exists public.looma_video_comments (
  id uuid primary key default gen_random_uuid(),
  video_id text not null,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

create table if not exists public.looma_watch_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null,
  last_watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index if not exists looma_creator_follows_creator_idx
  on public.looma_creator_follows (creator_user_id, created_at desc);

create index if not exists looma_video_likes_video_idx
  on public.looma_video_likes (video_id);

create index if not exists looma_saved_videos_video_idx
  on public.looma_saved_videos (video_id);

create index if not exists looma_playlist_videos_playlist_idx
  on public.looma_playlist_videos (user_id, playlist_id);

create index if not exists looma_video_comments_video_created_idx
  on public.looma_video_comments (video_id, created_at desc);

create index if not exists looma_watch_history_user_recent_idx
  on public.looma_watch_history (user_id, last_watched_at desc);

alter table public.looma_profiles enable row level security;
alter table public.looma_user_preferences enable row level security;
alter table public.looma_video_likes enable row level security;
alter table public.looma_saved_videos enable row level security;
alter table public.looma_creator_follows enable row level security;
alter table public.looma_playlists enable row level security;
alter table public.looma_playlist_videos enable row level security;
alter table public.looma_video_comments enable row level security;
alter table public.looma_watch_history enable row level security;

revoke all on table public.looma_profiles from public, anon, authenticated;
revoke all on table public.looma_user_preferences from public, anon, authenticated;
revoke all on table public.looma_video_likes from public, anon, authenticated;
revoke all on table public.looma_saved_videos from public, anon, authenticated;
revoke all on table public.looma_creator_follows from public, anon, authenticated;
revoke all on table public.looma_playlists from public, anon, authenticated;
revoke all on table public.looma_playlist_videos from public, anon, authenticated;
revoke all on table public.looma_video_comments from public, anon, authenticated;
revoke all on table public.looma_watch_history from public, anon, authenticated;

-- Privileged writes for authenticated server-side API routes.
-- Never expose the service-role key in browser code.
grant select, insert, update, delete on table
  public.looma_profiles,
  public.looma_user_preferences,
  public.looma_video_likes,
  public.looma_saved_videos,
  public.looma_creator_follows,
  public.looma_playlists,
  public.looma_playlist_videos,
  public.looma_video_comments,
  public.looma_watch_history
to service_role;

grant select on table public.looma_profiles to anon, authenticated;
grant insert, update on table public.looma_profiles to authenticated;

grant select, insert, update, delete on table public.looma_user_preferences to authenticated;
grant select, insert, delete on table public.looma_video_likes to authenticated;
grant select, insert, delete on table public.looma_saved_videos to authenticated;
grant select, insert, delete on table public.looma_creator_follows to authenticated;
grant select, insert, update, delete on table public.looma_playlists to authenticated;
grant select, insert, update, delete on table public.looma_playlist_videos to authenticated;

grant select on table public.looma_video_comments to anon, authenticated;
grant insert on table public.looma_video_comments to authenticated;

grant select, insert, update, delete on table public.looma_watch_history to authenticated;
grant delete on table public.looma_video_events to authenticated;

create policy looma_profiles_public_read
  on public.looma_profiles for select to anon, authenticated using (true);

create policy looma_profiles_insert_own
  on public.looma_profiles for insert to authenticated
  with check (auth.uid() = user_id);

create policy looma_profiles_update_own
  on public.looma_profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_user_preferences_own
  on public.looma_user_preferences for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_video_likes_own
  on public.looma_video_likes for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_saved_videos_own
  on public.looma_saved_videos for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_creator_follows_own
  on public.looma_creator_follows for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_playlists_own
  on public.looma_playlists for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_playlist_videos_own
  on public.looma_playlist_videos for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_video_comments_public_read
  on public.looma_video_comments for select to anon, authenticated
  using (true);

create policy looma_video_comments_insert_own
  on public.looma_video_comments for insert to authenticated
  with check (auth.uid() = author_id);

create policy looma_watch_history_own
  on public.looma_watch_history for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy looma_video_events_delete_own
  on public.looma_video_events for delete to authenticated
  using (auth.uid() = user_id);
