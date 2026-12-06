import { NextResponse, type NextRequest } from "next/server";
import {
  createEnginePlaybackAssertion,
  getEngineBaseUrl,
  getPublishedEngineVideo,
} from "@/lib/looma-engine";


const UUID_PATTERN =
  /^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ videoId: string }> },
) {
  const { videoId } = await context.params;

  if (!UUID_PATTERN.test(videoId)) {
    return NextResponse.json(
      { error: "Video not found" },
      { status: 404 },
    );
  }

  try {
    const video = await getPublishedEngineVideo(videoId);

    if (!video) {
      return NextResponse.json(
        { error: "Video playback is unavailable" },
        { status: 404 },
      );
    }

    const assertion = await createEnginePlaybackAssertion(video);
    const engineUrl = getEngineBaseUrl();

    const response = await fetch(
      new URL(`/internal/playback/${video.engineVideoId}`, engineUrl),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${assertion}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!response.ok) {
      if (response.status === 404) {
        return NextResponse.json(
          { error: "Video playback is unavailable" },
          { status: 404 },
        );
      }

      console.error("LOOMA engine playback authorization failed", {
        status: response.status,
      });

      return NextResponse.json(
        { error: "Video playback is temporarily unavailable" },
        { status: 503 },
      );
    }

    const payload: unknown = await response.json();

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("playlist" in payload) ||
      typeof payload.playlist !== "string" ||
      !("expiresInSeconds" in payload) ||
      payload.expiresInSeconds !== 300
    ) {
      console.error("LOOMA engine returned an invalid playback response");

      return NextResponse.json(
        { error: "Invalid playback response" },
        { status: 502 },
      );
    }

    const expectedPlaylist =
      `/hls/${video.engineVideoId}/index.m3u8?token=`;

    if (!payload.playlist.startsWith(expectedPlaylist)) {
      return NextResponse.json(
        { error: "Invalid playback response" },
        { status: 502 },
      );
    }

    const token = payload.playlist.slice(expectedPlaylist.length);

    if (!token || token.length > 4096 || token.includes("/")) {
      return NextResponse.json(
        { error: "Invalid playback response" },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        playlist:
          `/api/engine/hls/${video.recordId}/index.m3u8?token=${encodeURIComponent(token)}`,
        expiresInSeconds: payload.expiresInSeconds,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch (error) {
    console.error("LOOMA engine playback request failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });

    return NextResponse.json(
      { error: "Video playback is temporarily unavailable" },
      { status: 503 },
    );
  }
}
