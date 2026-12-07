-- Restrict public comment visibility to published videos.

drop policy if exists looma_video_comments_public_read
  on public.looma_video_comments;

create policy looma_video_comments_public_read
  on public.looma_video_comments
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.looma_videos as video
      where video.id = looma_video_comments.video_id
        and video.status = 'published'
    )
  );
