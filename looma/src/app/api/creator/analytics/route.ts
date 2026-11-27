import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

type VideoValue = {
  title?: unknown;
  category?: unknown;
  thumbnailUrl?: unknown;
  playbackId?: unknown;
  gradient?: unknown;
};

type AnalyticsMetrics = {
  totalViews: number;
  totalWatchSeconds: number;
  subscribers: number;
  engagementRate: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAnalyticsMetrics(value: unknown): value is AnalyticsMetrics {
  return isRecord(value) &&
    typeof value.totalViews === "number" && Number.isFinite(value.totalViews) &&
    typeof value.totalWatchSeconds === "number" && Number.isFinite(value.totalWatchSeconds) &&
    typeof value.subscribers === "number" && Number.isFinite(value.subscribers) &&
    typeof value.engagementRate === "number" && Number.isFinite(value.engagementRate);
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

export async function GET(request: NextRequest) {
  const requestedDays = request.nextUrl.searchParams.get("days") ?? "30";
  if (!["7", "30", "90"].includes(requestedDays)) {
    return NextResponse.json({ error: "Choose a 7, 30, or 90 day range" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Sign in to view your creator dashboard" }, { status: 401 });
  }

  const [analyticsResult, videosResult, profileResult] = await Promise.all([
    supabase.rpc("looma_creator_dashboard_analytics", { p_days: Number(requestedDays) }),
    supabase
      .from("looma_videos")
      .select("id,value,view_count,created_at,published_at,status")
      .eq("uploader_id", user.id)
      .order("view_count", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("looma_profiles")
      .select("display_name,username")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const queryError = analyticsResult.error ?? videosResult.error ?? profileResult.error;
  if (queryError) {
    console.error("Could not load LOOMA creator dashboard data", queryError);
    return NextResponse.json({ error: "Could not load creator analytics" }, { status: 503 });
  }

  if (
    !isRecord(analyticsResult.data) ||
    !isAnalyticsMetrics(analyticsResult.data.metrics) ||
    !Array.isArray(analyticsResult.data.series) ||
    !Array.isArray(analyticsResult.data.trafficSources) ||
    !Array.isArray(analyticsResult.data.recentComments)
  ) {
    console.error("LOOMA creator analytics returned an invalid response");
    return NextResponse.json({ error: "Creator analytics are temporarily unavailable" }, { status: 503 });
  }

  const videos = (videosResult.data ?? []).map((row) => {
    const value: VideoValue = isRecord(row.value) ? row.value : {};
    return {
      id: row.id,
      title: text(value.title, "Untitled video"),
      category: text(value.category, "Uncategorised"),
      thumbnailUrl: text(value.thumbnailUrl, ""),
      playbackId: text(value.playbackId, ""),
      gradient: text(value.gradient, "linear-gradient(135deg,#3b2a68,#17131f)"),
      views: Number(row.view_count) || 0,
      status: row.status,
      createdAt: row.created_at,
      publishedAt: row.published_at,
    };
  });

  const metadataName = user.user_metadata?.display_name;
  return NextResponse.json({
    profile: {
      displayName: profileResult.data?.display_name ??
        (typeof metadataName === "string" && metadataName.trim() ? metadataName.trim() : "Creator"),
      username: profileResult.data?.username ?? "",
    },
    metrics: analyticsResult.data.metrics,
    series: analyticsResult.data.series,
    trafficSources: analyticsResult.data.trafficSources,
    videos,
    recentComments: analyticsResult.data.recentComments,
  });
}
