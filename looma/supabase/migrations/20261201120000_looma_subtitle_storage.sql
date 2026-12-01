-- Private storage for creator-uploaded subtitle files.
-- Only trusted server-side code uses the service role to access this bucket.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'looma-subtitles',
  'looma-subtitles',
  false,
  1048576,
  null
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
