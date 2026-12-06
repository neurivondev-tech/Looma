import { NextResponse, type NextRequest } from "next/server";
import {
  getEngineBaseUrl,
  getPublishedEngineVideo,
} from "@/lib/looma-engine";


const SEGMENT_PATTERN = /^segment_\d+\.ts$/;
const PLAYLIST_LINE_PATTERN =
  /^segment_\d+\.ts(?:\?token=[A-Za-z0-9._~-]+)?$/;

function privateHeaders(contentType: string): Headers {
  return new Headers({
    "Content-Type": contentType,
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ recordId: string; file: string }> },
) {
  const { recordId, file } = await context.params;

  if (
    file !== "index.m3u8" &&
    !SEGMENT_PATTERN.test(file)
  ) {
    return NextResponse.json(
      { error: "HLS resource not found" },
      { status: 404 },
    );
  }

  const suppliedTokens = request.nextUrl.searchParams.getAll("token");
  const token = suppliedTokens[0];

  if (
    suppliedTokens.length !== 1 ||
    !token ||
    token.length > 4096 ||
    /\s/.test(token)
  ) {
    return NextResponse.json(
      { error: "Playback token required" },
      { status: 401 },
    );
  }

  try {
    const video = await getPublishedEngineVideo(recordId);

    if (!video) {
      return NextResponse.json(
        { error: "Video playback is unavailable" },
        { status: 404 },
      );
    }

    const engineUrl = getEngineBaseUrl();
    const upstreamUrl = new URL(
      `/hls/${video.engineVideoId}/${file}?token=${encodeURIComponent(token)}`,
      engineUrl,
    );

    const upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: { Accept: file === "index.m3u8"
        ? "application/vnd.apple.mpegurl"
        : "video/mp2t" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });

    if (!upstream.ok) {
      const status =
        upstream.status === 401 || upstream.status === 404
          ? upstream.status
          : 502;

      return NextResponse.json(
        { error: "Video playback is unavailable" },
        {
          status,
          headers: {
            "Cache-Control": "private, no-store",
            "Referrer-Policy": "no-referrer",
          },
        },
      );
    }

    if (file === "index.m3u8") {
      const playlist = await upstream.text();

      if (playlist.length > 1_000_000) {
        return NextResponse.json(
          { error: "Invalid HLS playlist" },
          { status: 502 },
        );
      }

      const rewrittenLines = playlist.split(/\r?\n/).map((line) => {
        const trimmed = line.trim();

        if (!trimmed || trimmed.startsWith("#")) {
          return line;
        }

        if (!PLAYLIST_LINE_PATTERN.test(trimmed)) {
          throw new Error("Engine returned an invalid HLS segment path");
        }

        const segment = trimmed.split("?")[0];

        return `/api/engine/hls/${recordId}/${segment}?token=${encodeURIComponent(token)}`;
      });

      return new NextResponse(rewrittenLines.join("\n"), {
        status: 200,
        headers: privateHeaders("application/vnd.apple.mpegurl"),
      });
    }

    if (!upstream.body) {
      return NextResponse.json(
        { error: "Video segment is unavailable" },
        { status: 502 },
      );
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: privateHeaders("video/mp2t"),
    });
  } catch (error) {
    console.error("LOOMA HLS proxy failed", {
      message: error instanceof Error ? error.message : "Unknown error",
    });

    return NextResponse.json(
      { error: "Video playback is temporarily unavailable" },
      { status: 503 },
    );
  }
}
