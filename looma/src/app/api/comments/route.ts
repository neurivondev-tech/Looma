import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: NextRequest) {
  const videoId = request.nextUrl.searchParams.get("videoId");
  if (!videoId || videoId.length > 512) {
    return NextResponse.json({ error: "A valid video ID is required" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: comments, error: commentsError } = await supabase
    .from("looma_video_comments")
    .select("id,video_id,author_id,body,created_at")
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

  const namesById = new Map((profilesResult.data ?? []).map(profile => [profile.user_id, profile.display_name]));
  const accountComments = (comments ?? []).map(comment => ({
    id: comment.id,
    videoId: comment.video_id,
    author: namesById.get(comment.author_id) ?? "LOOMA Creator",
    text: comment.body,
    likes: 0,
    time: comment.created_at,
  }));
  return NextResponse.json({
    comments: accountComments,
  });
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
    body.text.length > 5000
  ) {
    return NextResponse.json({ error: "Invalid comment" }, { status: 400 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("looma_profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Could not load comment author profile", profileError);
    return NextResponse.json({ error: "Could not load comment author profile" }, { status: 503 });
  }

  const { data, error } = await supabase
    .from("looma_video_comments")
    .insert({
      video_id: body.videoId,
      author_id: user.id,
      body: body.text.trim(),
    })
    .select("id,video_id,author_id,body,created_at")
    .single();
  if (error) {
    console.error("Could not save LOOMA comment", error);
    return NextResponse.json({ error: "Could not save comment" }, { status: 503 });
  }

  return NextResponse.json({
    comment: {
      id: data.id,
      videoId: data.video_id,
      author: profile?.display_name ?? "LOOMA Creator",
      text: data.body,
      likes: 0,
      time: data.created_at,
    },
  }, { status: 201 });
}
