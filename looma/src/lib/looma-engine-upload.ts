import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const VIDEO_ID_PATTERN =
  /^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENGINE_VIDEO_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

export async function getPendingEngineUpload(videoId: string | null) {
  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) {
    return { ok: false as const, response: NextResponse.json({ error: "Invalid pending video record." }, { status: 400 }) };
  }
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false as const, response: NextResponse.json({ error: "Sign in to upload a video." }, { status: 401 }) };
  }
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token || session.user.id !== user.id) {
    return { ok: false as const, response: NextResponse.json({ error: "A valid upload session is required." }, { status: 401 }) };
  }
  const { data: pendingVideo, error: pendingError } = await supabase
    .from("looma_videos").select("id,value,status")
    .eq("id", videoId).eq("uploader_id", user.id).eq("status", "pending").single();
  if (pendingError || !pendingVideo || !isRecord(pendingVideo.value)) {
    return { ok: false as const, response: NextResponse.json({ error: "Pending video was not found for this account." }, { status: 404 }) };
  }
  const currentValue = pendingVideo.value;
  if (typeof currentValue.muxUploadId === "string" || typeof currentValue.engineVideoId === "string" || typeof currentValue.provider === "string") {
    return { ok: false as const, response: NextResponse.json({ error: "An upload provider has already been assigned." }, { status: 409 }) };
  }
  return { ok: true as const, user, accessToken: session.access_token, videoId, currentValue };
}

export function engineErrorResponse(payload: unknown, status: number) {
  const message = isRecord(payload) && typeof payload.error === "string" ? payload.error : "The video Engine rejected the request.";
  const safeStatus = [400, 401, 404, 409, 413, 415, 429, 503].includes(status) ? status : 502;
  return NextResponse.json({ error: message }, { status: safeStatus });
}

export async function publishCompletedEngineUpload(
  context: { user: { id: string }; videoId: string; currentValue: Record<string, unknown> },
  payload: unknown,
) {
  if (!isRecord(payload) || !isRecord(payload.video)) {
    return NextResponse.json({ error: "The Engine returned an invalid processing result." }, { status: 502 });
  }
  const video = payload.video;
  if (
    typeof video.id !== "string" || !ENGINE_VIDEO_ID_PATTERN.test(video.id) ||
    video.ownerId !== context.user.id || video.status !== "processed" ||
    typeof video.duration !== "number" || !Number.isFinite(video.duration) ||
    (video.sizeBytes !== undefined && (typeof video.sizeBytes !== "number" || !Number.isSafeInteger(video.sizeBytes) || video.sizeBytes < 0))
  ) {
    console.error("Engine returned an invalid chunked upload result", { recordId: context.videoId });
    return NextResponse.json({ error: "The Engine returned an invalid processing result." }, { status: 502 });
  }
  const publishedAt = new Date().toISOString();
  const nextValue = {
    ...context.currentValue,
    provider: "looma-engine",
    engineVideoId: video.id,
    engineDurationSeconds: video.duration,
    engineSizeBytes: typeof video.sizeBytes === "number" ? video.sizeBytes : null,
    duration: formatDuration(video.duration),
    playbackId: null,
    muxAssetId: null,
  };
  const admin = createAdminClient();
  const { data: savedVideo, error: saveError } = await admin
    .from("looma_videos")
    .update({ status: "published", published_at: publishedAt, value: nextValue })
    .eq("id", context.videoId).eq("uploader_id", context.user.id).eq("status", "pending")
    .select("id").maybeSingle();
  if (saveError || !savedVideo) {
    console.error("Engine upload succeeded but LOOMA publication failed", { recordId: context.videoId, engineVideoId: video.id, saveError });
    return NextResponse.json({ error: "The video was processed, but LOOMA could not finish saving its record. Please contact the project administrator before retrying." }, { status: 503 });
  }
  return NextResponse.json({ status: "published", videoId: context.videoId, engineVideoId: video.id, provider: "looma-engine", publishedAt });
}
