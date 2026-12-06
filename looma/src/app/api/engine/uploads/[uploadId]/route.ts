import { NextRequest, NextResponse } from "next/server";
import { getEngineBaseUrl } from "@/lib/looma-engine";
import { engineErrorResponse, getPendingEngineUpload } from "@/lib/looma-engine-upload";

export const runtime = "nodejs";
type RouteContext = { params: Promise<{ uploadId: string }> };

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { uploadId } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uploadId)) {
      return NextResponse.json({ error: "Invalid upload session." }, { status: 400 });
    }
    const context = await getPendingEngineUpload(request.nextUrl.searchParams.get("videoId"));
    if (!context.ok) return context.response;
    const url = getEngineBaseUrl();
    url.pathname = `/videos/uploads/${uploadId}`;
    const upstream = await fetch(url, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${context.accessToken}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    if (upstream.status === 204) return new NextResponse(null, { status: 204 });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!upstream.ok) return engineErrorResponse(payload, upstream.status);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("LOOMA Engine upload cancellation failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not cancel the Engine upload." }, { status: 503 });
  }
}
