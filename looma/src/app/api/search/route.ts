import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type SearchRow = {
  id: string;
  value: Record<string, unknown> & { id?: string };
  view_count: number;
  created_at: string;
  published_at: string | null;
  status: "pending" | "published" | "failed";
  uploader_id: string | null;
};

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim();

  if (!query) {
    return NextResponse.json({ videos: [] });
  }

  if (query.length > 200) {
    return NextResponse.json(
      { error: "Search query is too long." },
      { status: 400 }
    );
  }

  const requestedLimit = Number(request.nextUrl.searchParams.get("limit") ?? 30);
  const limit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(Math.floor(requestedLimit), 50))
    : 30;

  const requestedOffset = Number(request.nextUrl.searchParams.get("offset") ?? 0);
  const offset = Number.isFinite(requestedOffset)
    ? Math.max(0, Math.min(Math.floor(requestedOffset), 10000))
    : 0;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase.rpc("looma_search_videos", {
    p_query: query,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    console.error("LOOMA search error:", error.message);
    return NextResponse.json(
      { error: "Search is temporarily unavailable." },
      { status: 500 }
    );
  }

  const rows = (data ?? []) as SearchRow[];

  const videos = rows.map((row) => ({
    ...row.value,
    creatorId: row.uploader_id,
    views: row.view_count,
    id: row.value.id || row.id,
    recordId: row.id,
    createdAt: row.created_at,
    publishedAt: row.published_at,
    status: row.status,
    mine: Boolean(user && row.uploader_id === user.id),
  }));

  return NextResponse.json({ videos });
}
