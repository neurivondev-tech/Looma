import { NextRequest, NextResponse } from "next/server";
import { getEngineBaseUrl } from "@/lib/looma-engine";
import { engineErrorResponse, getPendingEngineUpload } from "@/lib/looma-engine-upload";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const context = await getPendingEngineUpload(request.nextUrl.searchParams.get("videoId"));
    if (!context.ok) return context.response;

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid upload description is required." }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    if (
      typeof input.fileSizeBytes !== "number" || !Number.isSafeInteger(input.fileSizeBytes) || input.fileSizeBytes < 1 ||
      typeof input.contentType !== "string" ||
      !["video/mp4", "video/webm", "video/quicktime"].includes(input.contentType)
    ) {
      return NextResponse.json({ error: "Choose a valid MP4, WebM, or MOV video." }, { status: 400 });
    }

    const url = getEngineBaseUrl();
    url.pathname = "/videos/uploads/init";
    const upstream = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${context.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fileSizeBytes: input.fileSizeBytes, contentType: input.contentType }),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!upstream.ok) return engineErrorResponse(payload, upstream.status);

    if (
      !payload || typeof payload !== "object" || Array.isArray(payload) ||
      typeof (payload as Record<string, unknown>).uploadId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test((payload as Record<string, unknown>).uploadId as string) ||
      (payload as Record<string, unknown>).chunkSizeBytes !== 8 * 1024 * 1024 ||
      typeof (payload as Record<string, unknown>).totalChunks !== "number" ||
      !Number.isSafeInteger((payload as Record<string, unknown>).totalChunks) ||
      (payload as Record<string, unknown>).totalChunks !== Math.ceil(input.fileSizeBytes / (8 * 1024 * 1024))
    ) {
      return NextResponse.json({ error: "The Engine returned invalid upload session details." }, { status: 502 });
    }
    return NextResponse.json(payload, { status: 201 });
  } catch (error) {
    console.error("LOOMA Engine upload initialization failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not initialize the video upload." }, { status: 503 });
  }
}
