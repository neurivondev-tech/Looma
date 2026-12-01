-- Permanent record of every Mux upload attempt.
-- A video record can be repaired without losing its upload history.

create table if not exists public.looma_mux_uploads (
  id uuid primary key default gen_random_uuid(),
  video_id text references public.looma_videos(id) on delete set null,
  uploader_id uuid references auth.users(id) on delete set null,
  mux_upload_id text unique,
  mux_asset_id text unique,
  playback_id text,
  status text not null default 'created'
    check (status in (
      'created',
      'uploading',
      'processing',
      'ready',
      'errored',
      'recovered'
    )),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_event_at timestamptz
);

create index if not exists looma_mux_uploads_video_idx
  on public.looma_mux_uploads(video_id);

create index if not exists looma_mux_uploads_owner_created_idx
  on public.looma_mux_uploads(uploader_id, created_at desc);

create index if not exists looma_mux_uploads_status_idx
  on public.looma_mux_uploads(status);

-- Store event IDs so duplicate webhook deliveries cannot be processed twice.
create table if not exists public.looma_mux_webhook_events (
  event_id text primary key,
  event_type text not null,
  mux_object_id text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text
);

create index if not exists looma_mux_webhook_events_received_idx
  on public.looma_mux_webhook_events(received_at desc);

-- These tables are accessed by trusted server-side code only.
alter table public.looma_mux_uploads enable row level security;
alter table public.looma_mux_webhook_events enable row level security;

revoke all on public.looma_mux_uploads from anon, authenticated;
revoke all on public.looma_mux_webhook_events from anon, authenticated;

grant all on public.looma_mux_uploads to service_role;
grant all on public.looma_mux_webhook_events to service_role;
