alter table public.looma_video_comments
  add column if not exists parent_comment_id uuid
  references public.looma_video_comments(id)
  on delete cascade;

create index if not exists looma_video_comments_parent_created_idx
  on public.looma_video_comments (parent_comment_id, created_at asc)
  where parent_comment_id is not null;
