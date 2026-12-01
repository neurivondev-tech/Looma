create index if not exists looma_videos_search_idx
on public.looma_videos
using gin (
  to_tsvector(
    'simple'::regconfig,
    coalesce(value->>'title', '') || ' ' ||
    coalesce(value->>'creator', '') || ' ' ||
    coalesce(value->>'handle', '') || ' ' ||
    coalesce(value->>'category', '') || ' ' ||
    coalesce(value->>'desc', '')
  )
);

create or replace function public.looma_search_videos(
  p_query text,
  p_limit integer default 30,
  p_offset integer default 0
)
returns setof public.looma_videos
language sql
stable
security invoker
set search_path = ''
as $function$
  select v.*
  from public.looma_videos as v
  where
    v.status = 'published'
    and nullif(pg_catalog.btrim(p_query), '') is not null
    and pg_catalog.to_tsvector(
      'simple'::regconfig,
      coalesce(v.value->>'title', '') || ' ' ||
      coalesce(v.value->>'creator', '') || ' ' ||
      coalesce(v.value->>'handle', '') || ' ' ||
      coalesce(v.value->>'category', '') || ' ' ||
      coalesce(v.value->>'desc', '')
    ) @@ pg_catalog.websearch_to_tsquery(
      'simple'::regconfig,
      pg_catalog.left(pg_catalog.btrim(p_query), 200)
    )
  order by
    pg_catalog.ts_rank(
      pg_catalog.to_tsvector(
        'simple'::regconfig,
        coalesce(v.value->>'title', '') || ' ' ||
        coalesce(v.value->>'creator', '') || ' ' ||
        coalesce(v.value->>'handle', '') || ' ' ||
        coalesce(v.value->>'category', '') || ' ' ||
        coalesce(v.value->>'desc', '')
      ),
      pg_catalog.websearch_to_tsquery(
        'simple'::regconfig,
        pg_catalog.left(pg_catalog.btrim(p_query), 200)
      )
    ) desc,
    v.published_at desc nulls last,
    v.created_at desc
  limit greatest(1, least(coalesce(p_limit, 30), 50))
  offset greatest(coalesce(p_offset, 0), 0);
$function$;

grant execute on function public.looma_search_videos(text, integer, integer)
to anon, authenticated;
