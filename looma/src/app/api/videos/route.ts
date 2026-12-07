import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type VideoValue = {
  id: string;
  title: string;
  creator: string;
  handle: string;
  category: string;
  views: number;
  likes: number;
  duration: string;
  gradient: string;
  desc: string;
  mine: boolean;
  playbackId: string | null;
  muxAssetId: string | null;
  provider?: "mux" | "looma-engine" | null;
  engineVideoId?: string | null;
  thumbnailUrl: string | null;
  thumbnailTime: number;
};

const MAX_THUMBNAIL_LENGTH = 700_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

function isNonBlankString(value: unknown, maxLength: number): value is string {
  return isNonEmptyString(value, maxLength) && value.trim().length > 0;
}

function parseVideo(value: unknown): Omit<VideoValue, "id" | "views" | "likes" | "mine" | "playbackId" | "muxAssetId"> | null {
  if (
    !isRecord(value) ||
    !isNonBlankString(value.title, 120) ||
    typeof value.creator !== "string" ||
    value.creator.length > 256 ||
    typeof value.handle !== "string" ||
    value.handle.length > 80 ||
    !isNonBlankString(value.category, 120) ||
    typeof value.duration !== "string" ||
    value.duration.length > 32 ||
    !isNonEmptyString(value.gradient, 500) ||
    typeof value.desc !== "string" ||
    value.desc.length > 5000 ||
    !(value.thumbnailUrl === null || (
      typeof value.thumbnailUrl === "string" &&
      value.thumbnailUrl.length <= MAX_THUMBNAIL_LENGTH &&
      /^data:image\/(?:jpeg|png|webp);base64,/.test(value.thumbnailUrl)
    )) ||
    typeof value.thumbnailTime !== "number" ||
    !Number.isFinite(value.thumbnailTime) ||
    value.thumbnailTime < 0 ||
    value.thumbnailTime > 3600
  ) {
    return null;
  }

  return {
    title: value.title.trim(),
    creator: value.creator,
    handle: value.handle,
    category: value.category,
    duration: value.duration,
    gradient: value.gradient,
    desc: value.desc,
    thumbnailUrl: value.thumbnailUrl,
    thumbnailTime: value.thumbnailTime,
  };
}

function mapRow(row: {
  id: string;
  value: VideoValue;
  view_count: number;
  created_at: string;
  published_at: string | null;
  status: "pending" | "published" | "failed";
  uploader_id: string | null;
}, userId: string | null) {
  return {
    ...row.value,
    creatorId: row.uploader_id,
    views: row.view_count,
    id: row.value.id || row.id,
    recordId: row.id,
    createdAt: row.created_at,
    publishedAt: row.published_at,
    status: row.status,
    provider: row.value.provider === "mux" || row.value.provider === "looma-engine"
      ? row.value.provider
      : null,
    engineVideoId: typeof row.value.engineVideoId === "string"
      ? row.value.engineVideoId
      : null,
    mine: Boolean(userId && row.uploader_id === userId),
  };
}

async function getAuthenticatedUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, user: null };
  return { supabase, user };
}

export async function GET() {
  const { supabase, user } = await getAuthenticatedUser();
  const { data: publishedRows, error: publishedError } = await supabase
    .from("looma_videos")
    .select("id,value,view_count,created_at,published_at,status,uploader_id")
    .eq("status", "published")
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1000);

  if (publishedError) {
    console.error("Could not load LOOMA video catalogue", publishedError);
    return NextResponse.json({ error: "Could not load the video catalogue" }, { status: 503 });
  }

  let ownedUploads: ReturnType<typeof mapRow>[] = [];
  if (user) {
    const { data, error } = await supabase
      .from("looma_videos")
      .select("id,value,view_count,created_at,published_at,status,uploader_id")
      .eq("uploader_id", user.id)
      .in("status", ["pending", "failed"])
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Could not load the user's pending LOOMA uploads", error);
      return NextResponse.json({ error: "Could not load your pending uploads" }, { status: 503 });
    }
    ownedUploads = (data ?? []).map((row) => mapRow(row, user.id));
  }

  return NextResponse.json({
    videos: (publishedRows ?? []).map((row) => mapRow(row, user?.id ?? null)),
    uploads: ownedUploads,
  });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to publish a video" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid video metadata" }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid video metadata" }, { status: 400 });
  }

  const parsedVideo = parseVideo(body.video);
  if (!parsedVideo || body.status !== "pending") {
    return NextResponse.json({ error: "New videos must be created as pending" }, { status: 400 });
  }

  const { data: existingCreatorProfile, error: creatorProfileError } = await supabase
    .from("looma_profiles")
    .select("username,display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (creatorProfileError) {
    console.error("Could not load the authenticated creator profile", creatorProfileError);
    return NextResponse.json({ error: "Could not load your creator profile" }, { status: 503 });
  }
  let creatorProfile = existingCreatorProfile;
  if (!creatorProfile) {
    const metadataName = user.user_metadata?.display_name;
    const displayName = typeof metadataName === "string" && metadataName.trim()
      ? metadataName.trim().slice(0, 120)
      : "LOOMA Creator";
    const { data, error } = await supabase
      .from("looma_profiles")
      .insert({
        user_id: user.id,
        username: `creator_${user.id.slice(0, 8)}`,
        display_name: displayName,
        bio: "",
      })
      .select("username,display_name")
      .single();
    if (error) {
      console.error("Could not create the authenticated creator profile", error);
      return NextResponse.json({ error: "Could not create your creator profile" }, { status: 503 });
    }
    creatorProfile = data;
  }

  parsedVideo.creator = creatorProfile.display_name;
  parsedVideo.handle = `@${creatorProfile.username}`;

  const id = `u_${crypto.randomUUID()}`;
  const video: VideoValue = {
    ...parsedVideo,
    id,
    views: 0,
    likes: 0,
    mine: true,
    playbackId: null,
    muxAssetId: null,
  };
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Server-side video persistence is not configured", error);
    return NextResponse.json({ error: "Server-side video persistence is not configured" }, { status: 503 });
  }
  const { data, error } = await admin
    .from("looma_videos")
    .insert({
      id,
      value: video,
      uploader_id: user.id,
      status: "pending",
      published_at: null,
    })
    .select("id,value,view_count,created_at,published_at,status,uploader_id")
    .single();

  if (error) {
    console.error("Could not create LOOMA video metadata", error);
    return NextResponse.json({ error: "Could not save video metadata to LOOMA" }, { status: 503 });
  }

  return NextResponse.json({ video: mapRow(data, user.id) }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to update this video" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid video update" }, { status: 400 });
  }
  if (
    !isRecord(body) ||
    !isNonEmptyString(body.recordId, 512) ||
    !(
      (body.status === undefined || body.status === "failed") &&
      (body.title === undefined || isNonBlankString(body.title, 120)) &&
      (body.desc === undefined || (typeof body.desc === "string" && body.desc.length <= 5000)) &&
      (body.category === undefined || isNonBlankString(body.category, 120)) &&
      (body.failureReason === undefined || (typeof body.failureReason === "string" && body.failureReason.length <= 500))
    ) ||
    (body.title === undefined && body.desc === undefined && body.category === undefined && body.status === undefined)
  ) {
    return NextResponse.json({ error: "Invalid video update" }, { status: 400 });
  }

  const { data: current, error: readError } = await supabase
    .from("looma_videos")
    .select("value,status")
    .eq("id", body.recordId)
    .eq("uploader_id", user.id)
    .single();
  if (readError || !current) {
    return NextResponse.json({ error: "Video not found or not owned by this account" }, { status: 404 });
  }
  if (body.status === "failed" && current.status !== "pending") {
    return NextResponse.json({ error: "Only pending uploads can be marked failed" }, { status: 409 });
  }

  const nextValue = {
    ...(current.value as Record<string, unknown>),
    ...(typeof body.title === "string" ? { title: body.title.trim() } : {}),
    ...(typeof body.desc === "string" ? { desc: body.desc } : {}),
    ...(typeof body.category === "string" ? { category: body.category.trim() } : {}),
    ...(typeof body.failureReason === "string" ? { failureReason: body.failureReason } : {}),
  };
  const update: Record<string, unknown> = { value: nextValue };
  if (body.status === "failed") update.status = "failed";

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Server-side video persistence is not configured", error);
    return NextResponse.json({ error: "Server-side video persistence is not configured" }, { status: 503 });
  }
  let updateQuery = admin
    .from("looma_videos")
    .update(update)
    .eq("id", body.recordId)
    .eq("uploader_id", user.id);
  if (body.status === "failed") updateQuery = updateQuery.eq("status", "pending");
  const { data: updated, error } = await updateQuery.select("id").maybeSingle();
  if (error) {
    console.error("Could not update LOOMA video metadata", error);
    return NextResponse.json({ error: "Could not save video changes" }, { status: 503 });
  }
  if (!updated) {
    return NextResponse.json({ error: "Video is no longer pending or is not owned by this account" }, { status: 409 });
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to delete this video" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid video deletion request" }, { status: 400 });
  }
  if (!isRecord(body) || !isNonEmptyString(body.recordId, 512)) {
    return NextResponse.json({ error: "Invalid video deletion request" }, { status: 400 });
  }

  const { data: ownedVideo, error: ownerError } = await supabase
    .from("looma_videos")
    .select("id")
    .eq("id", body.recordId)
    .eq("uploader_id", user.id)
    .maybeSingle();
  if (ownerError || !ownedVideo) {
    return NextResponse.json({ error: "Video not found or not owned by this account" }, { status: 404 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Server-side video persistence is not configured", error);
    return NextResponse.json({ error: "Server-side video persistence is not configured" }, { status: 503 });
  }
  const { data, error } = await admin
    .from("looma_videos")
    .delete()
    .eq("id", body.recordId)
    .eq("uploader_id", user.id)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("Could not delete LOOMA video", error);
    return NextResponse.json({ error: "Could not delete this video" }, { status: 503 });
  }
  if (!data) {
    return NextResponse.json({ error: "Video not found or not owned by this account" }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
