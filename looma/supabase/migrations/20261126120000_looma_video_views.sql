alter table public.looma_videos
  add column if not exists view_count bigint not null default 0;

update public.looma_videos
set view_count = greatest(0, floor((value ->> 'views')::numeric)::bigint)
where view_count = 0
  and jsonb_typeof(value -> 'views') = 'number';

create table if not exists public.looma_video_view_dedup (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id text not null references public.looma_videos (id) on delete cascade,
  view_date date not null,
  primary key (user_id, video_id, view_date)
);

alter table public.looma_video_view_dedup enable row level security;
revoke all on table public.looma_video_view_dedup from public, anon, authenticated, service_role;

create or replace function public.record_looma_video_view(
  p_video_id text,
  p_user_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_view_count bigint;
  inserted_rows integer;
begin
  select video.view_count
  into current_view_count
  from public.looma_videos as video
  where video.id = p_video_id
    and video.status = 'published'
  for update;

  if not found then
    return null;
  end if;

  insert into public.looma_video_view_dedup (user_id, video_id, view_date)
  values (p_user_id, p_video_id, (pg_catalog.now() at time zone 'UTC')::date)
  on conflict do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 1 then
    update public.looma_videos
    set view_count = view_count + 1,
        value = pg_catalog.jsonb_set(value, '{views}', pg_catalog.to_jsonb(view_count + 1), true)
    where id = p_video_id
      and status = 'published'
    returning view_count into current_view_count;
  end if;

  return current_view_count;
end;
$$;

revoke all on function public.record_looma_video_view(text, uuid) from public, anon, authenticated;
grant execute on function public.record_looma_video_view(text, uuid) to service_role;
