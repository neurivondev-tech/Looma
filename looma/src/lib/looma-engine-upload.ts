import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const VIDEO_ID_PATTERN =
  /^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function getPendingEngineUpload(videoId: string | null) {
  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Invalid pending video record." },
        { status: 400 },
      ),
    };
  }

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Sign in to upload a video." },
        { status: 401 },
      ),
    };
  }

  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  if (
    sessionError ||
    !session?.access_token ||
    session.user.id !== user.id
  ) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "A valid upload session is required." },
        { status: 401 },
      ),
    };
  }

  const { data: pendingVideo, error: pendingError } = await supabase
    .from("looma_videos")
    .select("id,value,status")
    .eq("id", videoId)
    .eq("uploader_id", user.id)
    .eq("status", "pending")
    .single();

  if (pendingError || !pendingVideo || !isRecord(pendingVideo.value)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Pending video was not found for this account." },
        { status: 404 },
      ),
    };
  }

  const currentValue = pendingVideo.value;

  if (
    typeof currentValue.muxUploadId === "string" ||
    typeof currentValue.engineVideoId === "string" ||
    typeof currentValue.provider === "string"
  ) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "An upload provider has already been assigned." },
        { status: 409 },
      ),
    };
  }

  return {
    ok: true as const,
    user,
    accessToken: session.access_token,
    videoId,
    currentValue,
  };
}

export function engineErrorResponse(
  payload: unknown,
  status: number,
) {
  const message =
    isRecord(payload) && typeof payload.error === "string"
      ? payload.error
      : "The video Engine rejected the request.";

  const safeStatus = [400, 401, 404, 409, 413, 415, 429, 503].includes(status)
    ? status
    : 502;

  return NextResponse.json({ error: message }, { status: safeStatus });
}
