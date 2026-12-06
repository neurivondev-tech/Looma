import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid playback session request" }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "videoId") ||
    typeof body.videoId !== "string" ||
    body.videoId.trim().length === 0 ||
    body.videoId.length > 512
  ) {
    return NextResponse.json({ error: "Invalid playback session request" }, { status: 400 });
  }

  const muxEnvironmentId = process.env.MUX_DATA_ENVIRONMENT_ID?.trim();
  if (!muxEnvironmentId || muxEnvironmentId.length > 128) {
    return NextResponse.json({ error: "Playback sessions are not configured" }, { status: 503 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Playback sessions are not configured" }, { status: 503 });
  }

  const { data: video, error: videoError } = await admin
    .from("looma_videos")
    .select("id,value")
    .eq("id", body.videoId)
    .eq("status", "published")
    .maybeSingle();

  if (videoError) {
    return NextResponse.json({ error: "Could not verify the video" }, { status: 503 });
  }
  if (!video || !isRecord(video.value)) {
    return NextResponse.json({ error: "Published video not found" }, { status: 404 });
  }

  const playbackId = video.value.playbackId;
  if (
    typeof playbackId !== "string" ||
    playbackId.length === 0 ||
    playbackId.trim() !== playbackId ||
    playbackId.length > 512
  ) {
    return NextResponse.json({ error: "Video playback is unavailable" }, { status: 404 });
  }

  const muxAssetId = video.value.muxAssetId;
  if (
    typeof muxAssetId !== "string" ||
    muxAssetId.length === 0 ||
    muxAssetId.trim() !== muxAssetId ||
    muxAssetId.length > 512
  ) {
    return NextResponse.json({ error: "Video playback is unavailable" }, { status: 404 });
  }

  const { data: upload, error: uploadError } = await admin
    .from("looma_mux_uploads")
    .select("playback_id,status")
    .eq("video_id", video.id)
    .eq("mux_asset_id", muxAssetId)
    .maybeSingle();

  if (uploadError) {
    return NextResponse.json({ error: "Could not verify video playback" }, { status: 503 });
  }
  if (
    !upload ||
    upload.playback_id !== playbackId ||
    (upload.status !== "ready" && upload.status !== "recovered")
  ) {
    return NextResponse.json({ error: "Video playback is unavailable" }, { status: 404 });
  }

  const correlationId = randomBytes(32).toString("base64url");
  const correlationIdHash = createHash("sha256").update(correlationId).digest("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const { error: insertError } = await admin
    .from("looma_mux_playback_sessions")
    .insert({
      correlation_id_hash: correlationIdHash,
      user_id: user.id,
      video_id: video.id,
      mux_playback_id: playbackId,
      mux_environment_id: muxEnvironmentId,
      expires_at: expiresAt,
    });

  if (insertError) {
    return NextResponse.json({ error: "Could not create playback session" }, { status: 503 });
  }

  return NextResponse.json(
    { correlationId, expiresAt },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
