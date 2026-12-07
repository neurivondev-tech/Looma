import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEngineBaseUrl } from "@/lib/looma-engine";


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MULTIPART_OVERHEAD_BYTES = 5 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(
    total % 60
  ).toString().padStart(2, "0")}`;
}

export async function POST(request: NextRequest) {
  try {
    const videoId = request.nextUrl.searchParams.get("videoId");

    if (
      !videoId ||
      !/^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        videoId,
      )
    ) {
      return NextResponse.json(
        { error: "Invalid pending video record." },
        { status: 400 },
      );
    }

    const contentType = request.headers.get("content-type");
    if (!contentType?.toLowerCase().startsWith("multipart/form-data;")) {
      return NextResponse.json(
        { error: "A multipart video upload is required." },
        { status: 415 },
      );
    }

    const configuredLimit = Number(
      process.env.LOOMA_ENGINE_MAX_UPLOAD_BYTES ??
        DEFAULT_MAX_UPLOAD_BYTES,
    );

    if (
      !Number.isSafeInteger(configuredLimit) ||
      configuredLimit < 1 ||
      configuredLimit > 1024 * 1024 * 1024
    ) {
      return NextResponse.json(
        { error: "Invalid Engine upload limit configuration." },
        { status: 500 },
      );
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength !== null) {
      const length = Number(contentLength);
      if (
        !Number.isSafeInteger(length) ||
        length < 1 ||
        length > configuredLimit + MULTIPART_OVERHEAD_BYTES
      ) {
        return NextResponse.json(
          { error: "The video exceeds the configured upload limit." },
          { status: 413 },
        );
      }
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sign in to upload a video." },
        { status: 401 },
      );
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
      return NextResponse.json(
        { error: "A valid upload session is required." },
        { status: 401 },
      );
    }

    const { data: pendingVideo, error: pendingError } = await supabase
      .from("looma_videos")
      .select("id,value,status")
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .eq("status", "pending")
      .single();

    if (pendingError || !pendingVideo || !isRecord(pendingVideo.value)) {
      return NextResponse.json(
        { error: "Pending video was not found for this account." },
        { status: 404 },
      );
    }

    const currentValue = pendingVideo.value;

    if (
      typeof currentValue.muxUploadId === "string" ||
      typeof currentValue.engineVideoId === "string" ||
      typeof currentValue.provider === "string"
    ) {
      return NextResponse.json(
        { error: "An upload provider has already been assigned." },
        { status: 409 },
      );
    }

    if (!request.body) {
      return NextResponse.json(
        { error: "The upload body is empty." },
        { status: 400 },
      );
    }

    const engineUrl = getEngineBaseUrl();
    engineUrl.pathname = "/videos/upload";

    const upstream = await fetch(engineUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": contentType,
      },
      body: request.body,
      duplex: "half",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15 * 60 * 1000),
    } as RequestInit & { duplex: "half" });

    const payload: unknown = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      const upstreamError =
        isRecord(payload) && typeof payload.error === "string"
          ? payload.error
          : "The video Engine rejected the upload.";

      const status = [400, 401, 413, 415, 429, 503].includes(
        upstream.status,
      )
        ? upstream.status
        : 502;

      return NextResponse.json({ error: upstreamError }, { status });
    }

    if (
      !isRecord(payload) ||
      !isRecord(payload.video) ||
      typeof payload.video.id !== "string" ||
      !UUID_PATTERN.test(payload.video.id) ||
      payload.video.ownerId !== user.id ||
      payload.video.status !== "processed" ||
      typeof payload.video.duration !== "number" ||
      !Number.isFinite(payload.video.duration)
    ) {
      console.error("Engine returned an invalid upload result", {
        recordId: videoId,
      });

      return NextResponse.json(
        { error: "The Engine returned an invalid processing result." },
        { status: 502 },
      );
    }

    const engineVideo = payload.video;
const engineDuration = payload.video.duration as number;
    const publishedAt = new Date().toISOString();

    const nextValue = {
      ...currentValue,
      provider: "looma-engine",
      engineVideoId: engineVideo.id,
      engineDurationSeconds: engineDuration,
      engineSizeBytes:
        typeof engineVideo.sizeBytes === "number"
          ? engineVideo.sizeBytes
          : null,
      duration: formatDuration(engineDuration),
      playbackId: null,
      muxAssetId: null,
    };

    const admin = createAdminClient();

    const { data: savedVideo, error: saveError } = await admin
      .from("looma_videos")
      .update({
        status: "published",
        published_at: publishedAt,
        value: nextValue,
      })
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (saveError || !savedVideo) {
      console.error("Engine upload succeeded but LOOMA publication failed", {
        recordId: videoId,
        engineVideoId: engineVideo.id,
        saveError,
      });

      return NextResponse.json(
        {
          error:
            "The video was processed, but LOOMA could not finish saving its record. Please contact the project administrator before retrying.",
        },
        { status: 503 },
      );
    }

    return NextResponse.json({
      status: "published",
      videoId,
      engineVideoId: engineVideo.id,
      provider: "looma-engine",
      publishedAt,
    });
  } catch (error) {
    console.error(
      "LOOMA Engine upload bridge failed:",
      error instanceof Error ? error.message : "Unknown error",
    );

    return NextResponse.json(
      { error: "The Engine upload could not be completed." },
      { status: 503 },
    );
  }
}
