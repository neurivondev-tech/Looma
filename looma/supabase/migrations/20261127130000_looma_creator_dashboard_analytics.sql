create index if not exists looma_video_view_dedup_creator_day_idx
  on public.looma_video_view_dedup (video_id, view_date);

create or replace function public.looma_creator_dashboard_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  creator_id uuid := auth.uid();
begin
  if creator_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_days not in (7, 30, 90) then
    raise exception 'Unsupported analytics range' using errcode = '22023';
  end if;

  return (
    with owned_videos as (
      select video.id, video.view_count, video.value ->> 'title' as title
      from public.looma_videos as video
      where video.uploader_id = creator_id
        and video.status = 'published'
    ),
    date_range as (
      select
        ((pg_catalog.now() at time zone 'UTC')::date - (p_days - 1)) as start_day,
        (pg_catalog.now() at time zone 'UTC')::date as end_day
    ),
    dates as (
      select generated.day::date as day
      from date_range
      cross join lateral pg_catalog.generate_series(
        date_range.start_day::timestamp,
        date_range.end_day::timestamp,
        interval '1 day'
      ) as generated(day)
    ),
    daily_views as (
      select views.view_date as day, pg_catalog.count(*)::bigint as value
      from public.looma_video_view_dedup as views
      join owned_videos on owned_videos.id = views.video_id
      cross join date_range
      where views.view_date between date_range.start_day and date_range.end_day
      group by views.view_date
    ),
    daily_watch as (
      select
        (events.created_at at time zone 'UTC')::date as day,
        pg_catalog.sum(events.watched_seconds) as value
      from public.looma_video_events as events
      join owned_videos on owned_videos.id = events.video_id
      cross join date_range
      where events.created_at >= (date_range.start_day::timestamp at time zone 'UTC')
        and events.created_at < ((date_range.end_day + 1)::timestamp at time zone 'UTC')
      group by (events.created_at at time zone 'UTC')::date
    ),
    daily_subscribers as (
      select
        (follows.created_at at time zone 'UTC')::date as day,
        pg_catalog.count(*)::bigint as value
      from public.looma_creator_follows as follows
      cross join date_range
      where follows.creator_user_id = creator_id
        and follows.created_at >= (date_range.start_day::timestamp at time zone 'UTC')
        and follows.created_at < ((date_range.end_day + 1)::timestamp at time zone 'UTC')
      group by (follows.created_at at time zone 'UTC')::date
    ),
    traffic_sources as (
      select
        coalesce(
          nullif(events.recommendation_source_shelf, ''),
          'Unattributed'
        ) as source,
        pg_catalog.count(*)::bigint as impressions
      from public.looma_video_events as events
      join owned_videos on owned_videos.id = events.video_id
      cross join date_range
      where events.event_type = 'impression'
        and events.created_at >= (date_range.start_day::timestamp at time zone 'UTC')
        and events.created_at < ((date_range.end_day + 1)::timestamp at time zone 'UTC')
      group by 1
    ),
    recent_comments as (
      select
        comments.id,
        comments.video_id,
        owned_videos.title,
        coalesce(profile.display_name, 'LOOMA Creator') as author,
        comments.body,
        comments.created_at
      from public.looma_video_comments as comments
      join owned_videos on owned_videos.id = comments.video_id
      left join public.looma_profiles as profile on profile.user_id = comments.author_id
      order by comments.created_at desc
      limit 8
    ),
    totals as (
      select
        (select coalesce(pg_catalog.sum(view_count), 0)::bigint from owned_videos) as views,
        (select coalesce(pg_catalog.sum(events.watched_seconds), 0)
         from public.looma_video_events as events
         join owned_videos on owned_videos.id = events.video_id
         cross join date_range
         where events.created_at >= (date_range.start_day::timestamp at time zone 'UTC')
           and events.created_at < ((date_range.end_day + 1)::timestamp at time zone 'UTC')) as watch_seconds,
        (select pg_catalog.count(*)::bigint
         from public.looma_creator_follows as follows
         where follows.creator_user_id = creator_id) as subscribers,
        (select pg_catalog.count(*)::bigint
         from public.looma_video_likes as likes
         join owned_videos on owned_videos.id = likes.video_id) +
        (select pg_catalog.count(*)::bigint
         from public.looma_video_comments as comments
         join owned_videos on owned_videos.id = comments.video_id) as interactions
    )
    select pg_catalog.jsonb_build_object(
      'metrics', pg_catalog.jsonb_build_object(
        'totalViews', totals.views,
        'totalWatchSeconds', totals.watch_seconds,
        'subscribers', totals.subscribers,
        'engagementRate', case
          when totals.views = 0 then 0
          else pg_catalog.round(totals.interactions::numeric * 100 / totals.views, 2)
        end
      ),
      'series', (
        select coalesce(
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'date', dates.day,
              'views', coalesce(daily_views.value, 0),
              'watchSeconds', coalesce(daily_watch.value, 0),
              'subscriberFollows', coalesce(daily_subscribers.value, 0)
            ) order by dates.day
          ),
          '[]'::jsonb
        )
        from dates
        left join daily_views on daily_views.day = dates.day
        left join daily_watch on daily_watch.day = dates.day
        left join daily_subscribers on daily_subscribers.day = dates.day
      ),
      'trafficSources', (
        select coalesce(
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'source', traffic_sources.source,
              'impressions', traffic_sources.impressions
            ) order by traffic_sources.impressions desc, traffic_sources.source
          ),
          '[]'::jsonb
        )
        from traffic_sources
      ),
      'recentComments', (
        select coalesce(
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', recent_comments.id,
              'videoId', recent_comments.video_id,
              'videoTitle', coalesce(recent_comments.title, 'Untitled video'),
              'author', recent_comments.author,
              'text', recent_comments.body,
              'createdAt', recent_comments.created_at
            ) order by recent_comments.created_at desc
          ),
          '[]'::jsonb
        )
        from recent_comments
      )
    )
    from totals
  );
end;
$$;

revoke all on function public.looma_creator_dashboard_analytics(integer)
  from public, anon, service_role;
grant execute on function public.looma_creator_dashboard_analytics(integer)
  to authenticated;
