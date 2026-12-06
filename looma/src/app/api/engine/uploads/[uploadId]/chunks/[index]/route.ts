import { NextRequest, NextResponse } from "next/server";
import { getEngineBaseUrl } from "@/lib/looma-engine";
import { engineErrorResponse, getPendingEngineUpload } from "@/lib/looma-engine-upload";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ uploadId: string; index: string }> };

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { uploadId, index } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(uploadId) || !/^(0|[1-9]\d*)$/.test(index)) {
      return NextResponse.json({ error: "Invalid upload chunk address." }, { status: 400 });
    }
    const context = await getPendingEngineUpload(request.nextUrl.searchParams.get("videoId"));
    if (!context.ok) return context.response;
    if (!request.body) return NextResponse.json({ error: "The upload chunk is empty." }, { status: 400 });

    const lengthHeader = request.headers.get("content-length");
    if (lengthHeader !== null) {
      const length = Number(lengthHeader);
      if (!Number.isSafeInteger(length) || length < 1 || length > 8 * 1024 * 1024) {
        return NextResponse.json({ error: "Upload chunk exceeds the 8 MiB chunk limit." }, { status: 413 });
      }
    }
    const url = getEngineBaseUrl();
    url.pathname = `/videos/uploads/${uploadId}/chunks/${index}`;
    const upstream = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${context.accessToken}`,
        "Content-Type": "application/octet-stream",
        ...(lengthHeader ? { "Content-Length": lengthHeader } : {}),
      },
      body: request.body,
      // @ts-expect-error Node fetch requires duplex for streamed request bodies.
      duplex: "half",
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(120_000),
    });
    if (upstream.status === 204) return new NextResponse(null, { status: 204 });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!upstream.ok) return engineErrorResponse(payload, upstream.status);
    return NextResponse.json({ uploaded: true });
  } catch (error) {
    console.error("LOOMA Engine chunk transfer failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Could not transfer the upload chunk." }, { status: 503 });
  }
}
