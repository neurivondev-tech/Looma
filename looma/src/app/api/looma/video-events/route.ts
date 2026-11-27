import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const EVENT_TYPES = ["impression", "play", "progress", "pause", "complete", "skip"] as const;
type PlaybackEventType = (typeof EVENT_TYPES)[number];

function isEventType(value: unknown): value is PlaybackEventType {
  return typeof value === "string" && EVENT_TYPES.includes(value as PlaybackEventType);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDurationSeconds(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parts = value.split(":").map(Number);
  if (!parts.length || parts.some(part => !Number.isFinite(part) || part < 0)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return seconds > 0 ? seconds : null;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid playback event" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid playback event" }, { status: 400 });
  }

  const eventType = body.eventType;
  const videoId = body.videoId;
  const playbackPositionSeconds = body.playbackPositionSeconds;
  const watchedSeconds = body.watchedSeconds;
  const durationSeconds = body.durationSeconds;
  const completionRatio = body.completionRatio;
  const catalogueRecordId = body.catalogueRecordId;
  const recommendationSourceShelf = body.recommendationSourceShelf ?? null;

  if (
    !isEventType(eventType) ||
    typeof videoId !== "string" ||
    videoId.length === 0 ||
    videoId.length > 512 ||
    !isFiniteNumber(playbackPositionSeconds) ||
    playbackPositionSeconds < 0 ||
    !isFiniteNumber(watchedSeconds) ||
    watchedSeconds < 0 ||
    !(durationSeconds === null || (isFiniteNumber(durationSeconds) && durationSeconds > 0)) ||
    !isFiniteNumber(completionRatio) ||
    completionRatio < 0 ||
    completionRatio > 1 ||
    (catalogueRecordId !== undefined &&
      (typeof catalogueRecordId !== "string" || catalogueRecordId.length === 0 || catalogueRecordId.length > 512)) ||
    !(recommendationSourceShelf === null ||
      (typeof recommendationSourceShelf === "string" && recommendationSourceShelf.length <= 120))
  ) {
    return NextResponse.json({ error: "Invalid playback event fields" }, { status: 400 });
  }

  const finalCompletionRatio = eventType === "complete" ? 1 : completionRatio;
  const finalPositionSeconds = eventType === "complete" && durationSeconds !== null
    ? durationSeconds
    : playbackPositionSeconds;

  const { error: eventError } = await supabase.from("looma_video_events").insert({
    user_id: user.id,
    video_id: videoId,
    event_type: eventType,
    playback_position_seconds: finalPositionSeconds,
    watched_seconds: watchedSeconds,
    video_duration_seconds: durationSeconds,
    completion_ratio: finalCompletionRatio,
    recommendation_source_shelf: recommendationSourceShelf,
  });
  if (eventError) {
    console.error("Could not insert LOOMA video event", eventError);
    return NextResponse.json({ error: "Could not save playback activity" }, { status: 500 });
  }

  if (eventType !== "impression") {
    const progress = {
      user_id: user.id,
      video_id: videoId,
      playback_position_seconds: finalPositionSeconds,
      duration_seconds: durationSeconds,
      completion_ratio: finalCompletionRatio,
      last_watched_at: new Date().toISOString(),
      ...(eventType === "complete" ? { is_completed: true } : {}),
    };
    const { error: progressError } = await supabase.from("looma_watch_progress").upsert(
      progress,
      { onConflict: "user_id,video_id" },
    );
    if (progressError) {
      console.error("Could not update LOOMA watch progress", progressError);
      return NextResponse.json({ error: "Could not save watch progress" }, { status: 500 });
    }
  }

  if (["progress", "pause", "complete"].includes(eventType) && watchedSeconds > 0) {
    const { error: historyError } = await supabase.from("looma_watch_history").upsert(
      {
        user_id: user.id,
        video_id: videoId,
        last_watched_at: new Date().toISOString(),
      },
      { onConflict: "user_id,video_id" },
    );
    if (historyError) {
      console.error("Could not update LOOMA watch history", historyError);
      return NextResponse.json({ error: "Could not save watch history" }, { status: 500 });
    }
  }

  if (["progress", "pause", "complete"].includes(eventType)) {
    const candidateRecordId = typeof catalogueRecordId === "string" ? catalogueRecordId : videoId;
    const { data: catalogueVideo, error: catalogueVideoError } = await supabase
      .from("looma_videos")
      .select("id,value")
      .eq("id", candidateRecordId)
      .eq("status", "published")
      .maybeSingle();
    if (catalogueVideoError) {
      console.error("Could not verify the LOOMA video for view counting", catalogueVideoError);
      return NextResponse.json({ error: "Could not verify the video" }, { status: 503 });
    }

    const videoValue: unknown = catalogueVideo?.value;
    if (
      !catalogueVideo ||
      !isRecord(videoValue) ||
      (catalogueVideo.id !== videoId && videoValue.id !== videoId) ||
      typeof videoValue.playbackId !== "string" ||
      videoValue.playbackId.length === 0
    ) {
      return new NextResponse(null, { status: 204 });
    }

    const videoDuration = parseDurationSeconds(videoValue.duration);
    const requiredWatchSeconds = videoDuration === null
      ? 30
      : Math.min(30, videoDuration * 0.5);
    const now = new Date();
    const utcDayStart = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    )).toISOString();
    const { data: watchEvents, error: watchEventsError } = await supabase
      .from("looma_video_events")
      .select("event_type,watched_seconds,created_at")
      .eq("user_id", user.id)
      .eq("video_id", videoId)
      .gte("created_at", utcDayStart)
      .in("event_type", ["play", "progress", "pause", "complete"])
      .order("created_at", { ascending: true })
      .limit(1000);
    if (watchEventsError) {
      console.error("Could not verify LOOMA watch time", watchEventsError);
      return NextResponse.json({ error: "Could not verify playback time" }, { status: 503 });
    }

    const firstPlayAt = (watchEvents ?? []).find(event => event.event_type === "play")?.created_at;
    const secondsSincePlay = firstPlayAt ? (now.getTime() - Date.parse(firstPlayAt)) / 1000 : 0;
    const accumulatedWatchSeconds = (watchEvents ?? []).reduce(
      (total, event) => total + (isFiniteNumber(event.watched_seconds) ? event.watched_seconds : 0),
      0,
    );
    const hasMeaningfulWatch =
      accumulatedWatchSeconds >= requiredWatchSeconds &&
      secondsSincePlay >= requiredWatchSeconds;

    if (!hasMeaningfulWatch) {
      return new NextResponse(null, { status: 204 });
    }

    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch (error) {
      console.error("Server-side view counting is not configured", error);
      return NextResponse.json({ error: "View counting is not configured" }, { status: 503 });
    }

    const { data: viewCount, error: viewError } = await admin.rpc("record_looma_video_view", {
      p_video_id: catalogueVideo.id,
      p_user_id: user.id,
    });
    if (viewError) {
      console.error("Could not count LOOMA video view", viewError);
      return NextResponse.json({ error: "Could not update the video view count" }, { status: 503 });
    }
    if (typeof viewCount === "number" && Number.isSafeInteger(viewCount) && viewCount >= 0) {
      return NextResponse.json({ viewCount });
    }
  }

  return new NextResponse(null, { status: 204 });
}
