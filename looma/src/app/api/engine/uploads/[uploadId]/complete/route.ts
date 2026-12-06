import { NextRequest, NextResponse } from "next/server";
import { getEngineBaseUrl } from "@/lib/looma-engine";
import { engineErrorResponse, getPendingEngineUpload, publishCompletedEngineUpload } from "@/lib/looma-engine-upload";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ uploadId: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { uploadId } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uploadId)) {
      return NextResponse.json({ error: "Invalid upload session." }, { status: 400 });
    }
    const context = await getPendingEngineUpload(request.nextUrl.searchParams.get("videoId"));
    if (!context.ok) return context.response;

    const url = getEngineBaseUrl();
    url.pathname = `/videos/uploads/${uploadId}/complete`;
    const upstream = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${context.accessToken}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15 * 60 * 1000),
    });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!upstream.ok) return engineErrorResponse(payload, upstream.status);
    return await publishCompletedEngineUpload(context, payload);
  } catch (error) {
    console.error("LOOMA Engine upload completion failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "The Engine could not complete this upload." }, { status: 503 });
  }
}
