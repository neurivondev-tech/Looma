drop policy if exists looma_video_comments_insert_own
  on public.looma_video_comments;

create policy looma_video_comments_insert_own
  on public.looma_video_comments
  for insert
  to authenticated
  with check (
    auth.uid() = author_id
    and exists (
      select 1
      from public.looma_videos as video
      where video.id = looma_video_comments.video_id
        and video.status = 'published'
    )
  );
