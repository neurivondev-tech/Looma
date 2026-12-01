import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createLoomaNotification } from "@/lib/notifications";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  const videoId = request.nextUrl.searchParams.get("videoId");
  if (!videoId || videoId.length > 512) {
    return NextResponse.json({ error: "A valid video ID is required" }, { status: 400 });
  }

  const supabase = await createClient();

  const { data: video, error: videoError } = await supabase
    .from("looma_videos")
    .select("id")
    .eq("id", videoId)
    .eq("status", "published")
    .maybeSingle();

  if (videoError) {
    console.error("Could not verify comment video", videoError);
    return NextResponse.json({ error: "Could not load comments" }, { status: 503 });
  }

  if (!video) {
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  }

  const { data: comments, error: commentsError } = await supabase
    .from("looma_video_comments")
    .select("id,video_id,author_id,body,created_at,parent_comment_id")
    .eq("video_id", videoId)
    .order("created_at", { ascending: false })
    .limit(1000);

  if (commentsError) {
    console.error("Could not load LOOMA comments", commentsError);
    return NextResponse.json({ error: "Could not load comments" }, { status: 503 });
  }

  const authors = [...new Set((comments ?? []).map(row => row.author_id))];
  const profilesResult = authors.length
    ? await supabase.from("looma_profiles").select("user_id,display_name").in("user_id", authors)
    : { data: [], error: null };

  if (profilesResult.error) {
    console.error("Could not load LOOMA comment authors", profilesResult.error);
    return NextResponse.json({ error: "Could not load comment authors" }, { status: 503 });
  }

  const namesById = new Map(
    (profilesResult.data ?? []).map(profile => [profile.user_id, profile.display_name]),
  );

  const accountComments = (comments ?? []).map(comment => ({
    id: comment.id,
    videoId: comment.video_id,
    parentCommentId: comment.parent_comment_id,
    author: namesById.get(comment.author_id) ?? "LOOMA Creator",
    text: comment.body,
    likes: 0,
    time: comment.created_at,
  }));

  return NextResponse.json({ comments: accountComments });
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Sign in to comment" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.videoId !== "string" ||
    body.videoId.length === 0 ||
    body.videoId.length > 512 ||
    typeof body.text !== "string" ||
    body.text.trim().length === 0 ||
    body.text.length > 5000 ||
    (body.parentCommentId !== undefined &&
      body.parentCommentId !== null &&
      (typeof body.parentCommentId !== "string" || body.parentCommentId.length > 64))
  ) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  const parentCommentId =
    typeof body.parentCommentId === "string" ? body.parentCommentId : null;

  const { data: video, error: videoError } = await supabase
    .from("looma_videos")
    .select("id,uploader_id,value")
    .eq("id", body.videoId)
    .eq("status", "published")
    .maybeSingle();

  if (videoError) {
    console.error("Could not verify comment video", videoError);
    return NextResponse.json({ error: "Could not verify video" }, { status: 503 });
  }

  if (!video) {
    return NextResponse.json(
      { error: "Comments are only available on published videos" },
      { status: 404 },
    );
  }

  let replyRecipientId: string | null = null;

  if (parentCommentId) {
    const { data: parent, error: parentError } = await supabase
      .from("looma_video_comments")
      .select("id,parent_comment_id,author_id")
      .eq("id", parentCommentId)
      .eq("video_id", body.videoId)
      .maybeSingle();

    if (parentError) {
      console.error("Could not verify parent comment", parentError);
      return NextResponse.json({ error: "Could not verify parent comment" }, { status: 503 });
    }

    if (!parent) {
      return NextResponse.json({ error: "Parent comment not found for this video" }, { status: 404 });
    }

    if (parent.parent_comment_id) {
      return NextResponse.json({ error: "Replies can only be attached to top-level comments" }, { status: 400 });
    }

    replyRecipientId = parent.author_id;
  }

  const { data: profile, error: profileError } = await supabase
    .from("looma_profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Could not load LOOMA comment author profile", profileError);
    return NextResponse.json({ error: "Could not load comment author profile" }, { status: 503 });
  }

  const { data, error } = await supabase
    .from("looma_video_comments")
    .insert({
      video_id: body.videoId,
      author_id: user.id,
      body: body.text.trim(),
      parent_comment_id: parentCommentId,
    })
    .select("id,video_id,author_id,body,created_at,parent_comment_id")
    .single();

  if (error) {
    console.error("Could not save LOOMA comment", error);
    return NextResponse.json({ error: "Could not save comment" }, { status: 503 });
  }

  const videoValue = isRecord(video.value) ? video.value : {};
  const videoTitle = typeof videoValue.title === "string"
    ? videoValue.title.slice(0, 160)
    : "your video";

  await createLoomaNotification({
    userId: replyRecipientId ?? video.uploader_id,
    actorId: user.id,
    type: parentCommentId ? "comment_reply" : "new_comment",
    title: parentCommentId ? "New reply to your comment" : "New comment on your video",
    body: parentCommentId
      ? `${profile?.display_name ?? "A LOOMA creator"} replied to your comment on “${videoTitle}”.`
      : `${profile?.display_name ?? "A LOOMA creator"} commented on “${videoTitle}”.`,
    href: `/?v=${encodeURIComponent(body.videoId)}`,
    eventKey: `comment:${data.id}`,
  });

  return NextResponse.json({
    comment: {
      id: data.id,
      videoId: data.video_id,
      parentCommentId: data.parent_comment_id,
      author: profile?.display_name ?? "LOOMA Creator",
      text: data.body,
      likes: 0,
      time: data.created_at,
    },
  }, { status: 201 });
}
