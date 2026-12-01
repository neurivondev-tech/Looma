import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

type CandidateVideo = {
  id: string;
  category: string;
  creator: string;
  creatorId: string | null;
  views: number;
  likes: number;
  publishedAt: string | null;
};

type ActivityEvent = {
  video_id: string;
  event_type: string;
  watched_seconds: number;
  completion_ratio: number;
  recommendation_source_shelf: string | null;
  created_at: string;
};

type WatchProgress = {
  video_id: string;
  completion_ratio: number;
  is_completed: boolean;
  last_watched_at: string;
};

type RecommendationInput = {
  videos: CandidateVideo[];
  likedVideoIds: Set<string>;
  savedVideoIds: Set<string>;
  followedCreatorIds: Set<string>;
};

type ActivityProfile = {
  events: ActivityEvent[];
  progress: WatchProgress[];
  historicalVideos: Map<string, Pick<CandidateVideo, "category" | "creator">>;
};

const MAX_CANDIDATES = 500;
const MAX_ACTIVITY_ROWS = 1000;
const RECENT_WATCH_DAYS = 14;
const RECENT_COMPLETION_DAYS = 30;
const RECENT_IMPRESSION_DAYS = 7;
const FRESHNESS_HALF_LIFE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseInput(value: unknown): RecommendationInput | null {
  if (!isRecord(value) || !Array.isArray(value.videos) || value.videos.length > MAX_CANDIDATES) {
    return null;
  }

  const videos: CandidateVideo[] = [];
  for (const candidate of value.videos) {
    if (
      !isRecord(candidate) ||
      typeof candidate.id !== "string" ||
      candidate.id.length === 0 ||
      candidate.id.length > 512 ||
      typeof candidate.category !== "string" ||
      candidate.category.length > 120 ||
      typeof candidate.creator !== "string" ||
      candidate.creator.length > 256 ||
      !isFiniteNonNegative(candidate.views) ||
      !isFiniteNonNegative(candidate.likes)
    ) {
      return null;
    }

    videos.push({
      id: candidate.id,
      category: candidate.category,
      creator: candidate.creator,
      creatorId: null,
      views: candidate.views,
      likes: candidate.likes,
      publishedAt: null,
    });
  }

  return {
    videos,
    likedVideoIds: new Set<string>(),
    savedVideoIds: new Set<string>(),
    followedCreatorIds: new Set<string>(),
  };
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function addAffinity(scores: Map<string, number>, key: string, value: number) {
  scores.set(key, (scores.get(key) ?? 0) + value);
}

function normalizedAffinity(scores: Map<string, number>, key: string, maxScore: number): number {
  if (maxScore <= 0) return 0;
  return clamp(Math.max(0, scores.get(key) ?? 0) / maxScore);
}

function creatorIdentity(video: CandidateVideo): string {
  const creatorId = video.creatorId?.trim();
  if (creatorId) return `id:${creatorId}`;

  const creatorName = video.creator.trim().toLowerCase();
  return creatorName ? `name:${creatorName}` : `video:${video.id}`;
}

function daysSince(timestamp: string, now: number): number | null {
  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, (now - parsed) / DAY_MS);
}

function eventInterest(event: ActivityEvent): number {
  if (event.event_type === "play") return 0.12;
  if (event.event_type === "skip") return -0.08;

  const watchWeight = clamp(event.watched_seconds / 90, 0, 0.55);
  const completionWeight = clamp(event.completion_ratio) * 0.35;
  if (event.event_type === "complete") return 0.55 + watchWeight * 0.5 + completionWeight;
  if (event.event_type === "progress" || event.event_type === "pause") {
    return 0.12 + watchWeight + completionWeight;
  }
  return 0;
}

function rankCandidates(
  input: RecommendationInput,
  profile: ActivityProfile | null,
  now: number,
): CandidateVideo[] {
  const candidates = [...new Map(input.videos.map((video) => [video.id, video])).values()];
  if (!candidates.length) return [];

  const candidateById = new Map(candidates.map((video) => [video.id, video]));
  const creatorPoolCounts = new Map<string, number>();

  for (const video of candidates) {
    const key = creatorIdentity(video);
    creatorPoolCounts.set(key, (creatorPoolCounts.get(key) ?? 0) + 1);
  }

  const categoryScores = new Map<string, number>();
  const creatorScores = new Map<string, number>();
  const categoryNegativeScores = new Map<string, number>();
  const creatorNegativeScores = new Map<string, number>();
  const completedIds = new Set<string>();
  const recentlyWatchedIds = new Set<string>();
  const recentlyRecommendedIds = new Set<string>();

  for (const event of profile?.events ?? []) {
    const ageDays = daysSince(event.created_at, now);
    if (ageDays === null) continue;

    if (
      event.event_type === "complete" &&
      ageDays <= RECENT_COMPLETION_DAYS
    ) {
      completedIds.add(event.video_id);
    }

    if (
      ageDays <= RECENT_WATCH_DAYS &&
      ["play", "progress", "pause", "complete", "skip"].includes(event.event_type)
    ) {
      recentlyWatchedIds.add(event.video_id);
    }

    if (
      event.event_type === "impression" &&
      event.recommendation_source_shelf === "Recommended for You" &&
      ageDays <= RECENT_IMPRESSION_DAYS
    ) {
      recentlyRecommendedIds.add(event.video_id);
    }

    const video = candidateById.get(event.video_id) ??
      profile?.historicalVideos.get(event.video_id);

    if (!video) continue;

    const recency = 0.5 ** (ageDays / 21);
    const interest = eventInterest(event) * recency;

    if (interest < 0) {
      addAffinity(categoryNegativeScores, video.category, -interest);
      addAffinity(creatorNegativeScores, video.creator, -interest);
    } else {
      addAffinity(categoryScores, video.category, interest);
      addAffinity(creatorScores, video.creator, interest);
    }
  }

  for (const progress of profile?.progress ?? []) {
    if (
      progress.is_completed &&
      daysSince(progress.last_watched_at, now) !== null &&
      daysSince(progress.last_watched_at, now)! <= RECENT_COMPLETION_DAYS
    ) {
      completedIds.add(progress.video_id);
    }

    const ageDays = daysSince(progress.last_watched_at, now);
    if (ageDays === null) continue;

    if (ageDays <= RECENT_WATCH_DAYS) {
      recentlyWatchedIds.add(progress.video_id);
    }

    const video = candidateById.get(progress.video_id) ??
      profile?.historicalVideos.get(progress.video_id);

    if (!video) continue;

    const recency = 0.5 ** (ageDays / 21);
    const progressInterest = progress.is_completed
      ? 0.8
      : 0.15 + clamp(progress.completion_ratio) * 0.55;

    addAffinity(categoryScores, video.category, progressInterest * recency);
    addAffinity(creatorScores, video.creator, progressInterest * recency);
  }

  for (const videoId of input.likedVideoIds) {
    const video = candidateById.get(videoId) ??
      profile?.historicalVideos.get(videoId);

    if (!video) continue;

    addAffinity(categoryScores, video.category, 0.8);
    if (video.creator) addAffinity(creatorScores, video.creator, 0.8);
  }

  for (const videoId of input.savedVideoIds) {
    const video = candidateById.get(videoId) ??
      profile?.historicalVideos.get(videoId);

    if (!video) continue;

    addAffinity(categoryScores, video.category, 0.65);
    if (video.creator) addAffinity(creatorScores, video.creator, 0.65);
  }

  const maxCategoryScore = Math.max(0, ...categoryScores.values());
  const maxCreatorScore = Math.max(0, ...creatorScores.values());
  const maxCategoryNegativeScore = Math.max(0, ...categoryNegativeScores.values());
  const maxCreatorNegativeScore = Math.max(0, ...creatorNegativeScores.values());
  const maxViews = Math.max(...candidates.map((video) => Math.log1p(video.views)));
  const maxLikes = Math.max(...candidates.map((video) => Math.log1p(video.likes)));

  const hasPersonalSignals =
    maxCategoryScore > 0 ||
    maxCreatorScore > 0 ||
    maxCategoryNegativeScore > 0 ||
    maxCreatorNegativeScore > 0 ||
    candidates.some((video) =>
      input.likedVideoIds.has(video.id) ||
      input.savedVideoIds.has(video.id) ||
      Boolean(video.creatorId && input.followedCreatorIds.has(video.creatorId)),
    );

  // Recent watches and completions are always excluded.
  const eligible = candidates.filter((video) =>
    !completedIds.has(video.id) && !recentlyWatchedIds.has(video.id),
  );

  // Prefer fresh recommendations. If all eligible videos were recently
  // recommended, reuse the eligible pool instead of returning an empty shelf.
  const freshEligible = eligible.filter(
    (video) => !recentlyRecommendedIds.has(video.id),
  );

  const recommendationPool = freshEligible.length > 0
    ? freshEligible
    : eligible;

  const ranked = recommendationPool
    .map((video) => {
      const categoryAffinity = normalizedAffinity(categoryScores, video.category, maxCategoryScore);

      const creatorAffinity = Math.max(
        normalizedAffinity(creatorScores, video.creator, maxCreatorScore),
        video.creatorId && input.followedCreatorIds.has(video.creatorId) ? 1 : 0,
      );

      const categoryNegativeAffinity = normalizedAffinity(
        categoryNegativeScores, video.category, maxCategoryNegativeScore,
      );

      const creatorNegativeAffinity = normalizedAffinity(
        creatorNegativeScores, video.creator, maxCreatorNegativeScore,
      );

      const skipPenalty = categoryNegativeAffinity * 0.12 + creatorNegativeAffinity * 0.08;

      const directEngagement = Math.max(
        input.likedVideoIds.has(video.id) ? 1 : 0,
        input.savedVideoIds.has(video.id) ? 1 : 0,
        video.creatorId && input.followedCreatorIds.has(video.creatorId) ? 0.8 : 0,
      );

      const viewPopularity = maxViews > 0 ? Math.log1p(video.views) / maxViews : 0;
      const likePopularity = maxLikes > 0 ? Math.log1p(video.likes) / maxLikes : 0;
      const popularity = viewPopularity * 0.7 + likePopularity * 0.3;

      const discovery = (1 - categoryAffinity) * 0.5 + (1 - creatorAffinity) * 0.5;

      const publishedAgeDays = video.publishedAt
        ? daysSince(video.publishedAt, now)
        : null;

      const freshness = publishedAgeDays === null
        ? 0
        : Math.pow(0.5, publishedAgeDays / FRESHNESS_HALF_LIFE_DAYS);

      const creatorPoolSize = creatorPoolCounts.get(creatorIdentity(video)) ?? 1;
      const creatorDiscoveryBoost = 0.04 / Math.sqrt(creatorPoolSize);

      const score = hasPersonalSignals
        ? categoryAffinity * 0.32 +
          creatorAffinity * 0.22 +
          directEngagement * 0.16 +
          popularity * 0.14 +
          discovery * 0.08 +
          freshness * 0.08 +
          creatorDiscoveryBoost -
          skipPenalty
        : popularity * 0.60 +
          discovery * 0.30 +
          freshness * 0.10 +
          creatorDiscoveryBoost -
          skipPenalty;

      return { video, score, popularity };
    })
    .sort((a, b) =>
      b.score - a.score ||
      b.popularity - a.popularity ||
      a.video.id.localeCompare(b.video.id),
    );

  const result: CandidateVideo[] = [];
  const creatorCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const remaining = [...ranked];

  while (remaining.length && result.length < 8) {
    const diverseIndex = remaining.findIndex(({ video }) =>
      (creatorCounts.get(creatorIdentity(video)) ?? 0) < 2 &&
      (categoryCounts.get(video.category) ?? 0) < 3,
    );

    const [next] = remaining.splice(diverseIndex < 0 ? 0 : diverseIndex, 1);
    result.push(next.video);

    const creatorKey = creatorIdentity(next.video);
    creatorCounts.set(creatorKey, (creatorCounts.get(creatorKey) ?? 0) + 1);
    categoryCounts.set(next.video.category, (categoryCounts.get(next.video.category) ?? 0) + 1);
  }

  return result;
}

export async function POST(request: NextRequest) {
  let input: RecommendationInput | null;

  try {
    input = parseInput(await request.json());
  } catch {
    input = null;
  }

  if (!input) {
    return NextResponse.json({ error: "Invalid recommendation request" }, { status: 400 });
  }

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError && authError.name !== "AuthSessionMissingError") {
      console.error("Could not verify LOOMA recommendation session", authError);
      return NextResponse.json({ error: "Recommendations are temporarily unavailable" }, { status: 503 });
    }

    const candidateIds = [...new Set(input.videos.map((video) => video.id))];

    const { data: catalogueOwners, error: catalogueError } = candidateIds.length
      ? await supabase
          .from("looma_videos")
          .select("id,uploader_id,published_at")
          .eq("status", "published")
          .in("id", candidateIds)
      : { data: [], error: null };

    if (catalogueError) {
      console.error("Could not verify LOOMA recommendation candidates", catalogueError);
      return NextResponse.json({ error: "Recommendations are temporarily unavailable" }, { status: 503 });
    }

    const catalogueByVideoId = new Map(
      (catalogueOwners ?? []).map((row) => [row.id, row]),
    );

    input = {
      ...input,
      videos: input.videos.map((video) => {
        const catalogueVideo = catalogueByVideoId.get(video.id);

        return {
          ...video,
          creatorId: catalogueVideo?.uploader_id ?? null,
          publishedAt: catalogueVideo?.published_at ?? null,
        };
      }),
    };

    let profile: ActivityProfile | null = null;
    let rankingInput = input;

    if (user) {
      const [
        eventsResult,
        progressResult,
        likesResult,
        savesResult,
        followsResult,
      ] = await Promise.all([
        supabase
          .from("looma_video_events")
          .select("video_id,event_type,watched_seconds,completion_ratio,recommendation_source_shelf,created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(MAX_ACTIVITY_ROWS),

        supabase
          .from("looma_watch_progress")
          .select("video_id,completion_ratio,is_completed,last_watched_at")
          .eq("user_id", user.id)
          .order("last_watched_at", { ascending: false })
          .limit(MAX_ACTIVITY_ROWS),

        supabase
          .from("looma_video_likes")
          .select("video_id")
          .eq("user_id", user.id),

        supabase
          .from("looma_saved_videos")
          .select("video_id")
          .eq("user_id", user.id),

        supabase
          .from("looma_creator_follows")
          .select("creator_user_id")
          .eq("user_id", user.id),
      ]);

      const readError =
        eventsResult.error ??
        progressResult.error ??
        likesResult.error ??
        savesResult.error ??
        followsResult.error;

      if (readError) {
        console.error("Could not load LOOMA recommendation activity", readError);
        return NextResponse.json(
          { error: "Recommendations are temporarily unavailable" },
          { status: 503 },
        );
      }

      const historicalActivityIds = [...new Set([
        ...(eventsResult.data ?? []).map((row) => row.video_id),
        ...(progressResult.data ?? []).map((row) => row.video_id),
        ...(likesResult.data ?? []).map((row) => row.video_id),
        ...(savesResult.data ?? []).map((row) => row.video_id),
      ].filter((id): id is string =>
        typeof id === "string" && !candidateIds.includes(id),
      ))].slice(0, 2000);

      const { data: historicalRows, error: historicalError } = historicalActivityIds.length
        ? await supabase
            .from("looma_videos")
            .select("id,value")
            .eq("status", "published")
            .in("id", historicalActivityIds)
        : { data: [], error: null };

      if (historicalError) {
        console.error("Could not load LOOMA historical video metadata", historicalError);
        return NextResponse.json(
          { error: "Recommendations are temporarily unavailable" },
          { status: 503 },
        );
      }

      const historicalVideos = new Map<
        string,
        Pick<CandidateVideo, "category" | "creator">
      >();

      for (const row of historicalRows ?? []) {
        if (!isRecord(row.value)) continue;

        const category = typeof row.value.category === "string"
          ? row.value.category.trim()
          : "";

        const creator = typeof row.value.creator === "string"
          ? row.value.creator.trim()
          : "";

        if (category) {
          historicalVideos.set(row.id, { category, creator });
        }
      }

      profile = {
        events: (eventsResult.data ?? []) as ActivityEvent[],
        progress: (progressResult.data ?? []) as WatchProgress[],
        historicalVideos,
      };

      rankingInput = {
        ...input,
        likedVideoIds: new Set((likesResult.data ?? []).map((row) => row.video_id)),
        savedVideoIds: new Set((savesResult.data ?? []).map((row) => row.video_id)),
        followedCreatorIds: new Set((followsResult.data ?? []).map((row) => row.creator_user_id)),
      };
    }

    const recommendations = rankCandidates(rankingInput, profile, Date.now());

    return NextResponse.json({
      videoIds: recommendations.map((video) => video.id),
    });
  } catch (error) {
    console.error("LOOMA recommendation request failed", error);
    return NextResponse.json(
      { error: "Recommendations are temporarily unavailable" },
      { status: 503 },
    );
  }
}
