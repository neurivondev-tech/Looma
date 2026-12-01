create table if not exists public.looma_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  type text not null check (
    type in ('new_follower', 'new_comment', 'comment_reply', 'new_video')
  ),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 500),
  href text not null default '/',
  event_key text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists looma_notifications_user_created_idx
  on public.looma_notifications (user_id, created_at desc);

create index if not exists looma_notifications_unread_idx
  on public.looma_notifications (user_id, created_at desc)
  where is_read = false;

create unique index if not exists looma_notifications_user_event_idx
  on public.looma_notifications (user_id, event_key)
  where event_key is not null;

alter table public.looma_notifications enable row level security;

revoke all on table public.looma_notifications from public, anon, authenticated;
grant select, update on table public.looma_notifications to authenticated;
grant all on table public.looma_notifications to service_role;

drop policy if exists looma_notifications_read_own
  on public.looma_notifications;

create policy looma_notifications_read_own
  on public.looma_notifications
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists looma_notifications_update_own
  on public.looma_notifications;

create policy looma_notifications_update_own
  on public.looma_notifications
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
