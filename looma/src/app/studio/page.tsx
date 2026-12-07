"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  BarChart3,
  Bell,
  Captions,
  Check,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Eye,
  Film,
  Gauge,
  LayoutDashboard,
  LoaderCircle,
  Menu,
  MessageCircle,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";

type Section =
  | "overview"
  | "videos"
  | "analytics"
  | "audience"
  | "community"
  | "monetization"
  | "live"
  | "settings";

type MetricSet = {
  totalViews: number;
  totalWatchSeconds: number;
  subscribers: number;
  engagementRate: number;
};

type SeriesPoint = {
  date: string;
  views: number;
  watchSeconds: number;
  subscriberFollows: number;
};

type CreatorVideo = {
  id: string;
  title: string;
  category: string;
  thumbnailUrl: string;
  playbackId: string;
  gradient: string;
  views: number;
  status: "pending" | "published" | "failed";
  createdAt: string;
  publishedAt: string | null;
};

type SubtitleTrack = {
  id: string;
  name: string;
  languageCode: string;
  status: string;
  source: string;
};

type SubtitlePayload = {
  assetStatus: string;
  tracks: SubtitleTrack[];
};

type CreatorSubscriber = {
  userId: string;
  followedAt: string;
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    bio: string;
  } | null;
};

type SubscribersPayload = {
  subscribers: CreatorSubscriber[];
  total: number;
  page: number;
  limit: number;
};

type CreatorComment = {
  id: string;
  videoId: string;
  videoTitle: string;
  author: string;
  text: string;
  createdAt: string;
};

type DashboardPayload = {
  profile: { displayName: string; username: string };
  metrics: MetricSet;
  series: SeriesPoint[];
  trafficSources: { source: string; impressions: number }[];
  videos: CreatorVideo[];
  recentComments: CreatorComment[];
};

const SECTIONS: {
  id: Section;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "videos", label: "My Videos", icon: Film },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "audience", label: "Audience", icon: Users },
  { id: "community", label: "Community", icon: MessageCircle },
  { id: "monetization", label: "Monetization", icon: CircleDollarSign },
  { id: "live", label: "Live Studio", icon: Radio },
  { id: "settings", label: "Settings", icon: Settings },
];

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];
type ChartMetric = "views" | "watchSeconds" | "subscriberFollows";

function isDashboardPayload(value: unknown): value is DashboardPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Partial<DashboardPayload>;
  return Boolean(
    data.profile &&
      typeof data.profile.displayName === "string" &&
      typeof data.profile.username === "string" &&
      data.metrics &&
      typeof data.metrics.totalViews === "number" &&
      typeof data.metrics.totalWatchSeconds === "number" &&
      typeof data.metrics.subscribers === "number" &&
      typeof data.metrics.engagementRate === "number" &&
      Array.isArray(data.series) &&
      Array.isArray(data.trafficSources) &&
      Array.isArray(data.videos) &&
      Array.isArray(data.recentComments),
  );
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(value);
}

function formatWatchTime(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${formatNumber(hours)}h ${minutes}m`;
  if (totalMinutes > 0) return `${formatNumber(totalMinutes)}m`;
  return `${Math.floor(seconds)}s`;
}

function formatDate(value: string, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en", options ?? { month: "short", day: "numeric" }).format(
    new Date(`${value}T12:00:00`),
  );
}

function statusLabel(status: CreatorVideo["status"]): string {
  if (status === "published") return "Published";
  if (status === "pending") return "Processing";
  return "Failed";
}

function SectionTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && (
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-300">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-6 text-zinc-400">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-white/[0.07] bg-[#111116] ${className}`}>
      {children}
    </section>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Film;
  title: string;
  description: string;
}) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03]">
        <Icon className="h-5 w-5 text-zinc-400" />
      </span>
      <h3 className="mt-4 text-sm font-semibold text-zinc-200">{title}</h3>
      <p className="mt-1.5 max-w-sm text-xs leading-5 text-zinc-500">{description}</p>
    </div>
  );
}

function PerformanceChart({
  points,
  metric,
}: {
  points: SeriesPoint[];
  metric: ChartMetric;
}) {
  const chart = useMemo(() => {
    const values = points.map((point) => point[metric]);
    const max = Math.max(...values, 1);
    const width = 720;
    const height = 220;
    const left = 8;
    const right = 712;
    const top = 14;
    const bottom = 194;
    const coordinates = values.map((value, index) => {
      const x = points.length < 2 ? (left + right) / 2 : left + (index / (points.length - 1)) * (right - left);
      const y = bottom - (value / max) * (bottom - top);
      return { x, y, value, point: points[index] };
    });
    const line = coordinates.map(({ x, y }) => `${x},${y}`).join(" ");
    const fill = `${left},${bottom} ${line} ${right},${bottom}`;
    return { coordinates, fill, line, width, height, bottom };
  }, [metric, points]);

  if (points.length === 0 || !points.some((point) => point[metric] > 0)) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No activity in this range yet"
        description="LOOMA will chart your video activity here as real viewer data is recorded."
      />
    );
  }

  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const label = metric === "views"
    ? "Views"
    : metric === "watchSeconds"
      ? "Watch time"
      : "Active subscriber follows";

  return (
    <div className="px-4 pb-4 pt-2 sm:px-6">
      <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{label}</span>
        <span>{points.length ? `${formatDate(points[0].date)} – ${formatDate(points[points.length - 1].date)}` : ""}</span>
      </div>
      <svg
        aria-label={`${label} performance chart`}
        className="h-52 w-full overflow-visible"
        role="img"
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        preserveAspectRatio="none"
      >
        {[0, 1, 2, 3].map((line) => {
          const y = 14 + (line * 60);
          return <line key={line} x1="0" x2="720" y1={y} y2={y} stroke="rgba(255,255,255,.07)" strokeDasharray="3 5" />;
        })}
        <defs>
          <linearGradient id="creator-chart-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" stopOpacity=".28" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={chart.fill} fill="url(#creator-chart-fill)" />
        <polyline points={chart.line} fill="none" stroke="#a78bfa" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        {chart.coordinates.map(({ x, y, value, point }) => (
          <circle key={point.date} cx={x} cy={y} r="3" fill="#c4b5fd">
            <title>{`${formatDate(point.date, { weekday: "short", month: "short", day: "numeric" })}: ${metric === "watchSeconds" ? formatWatchTime(value) : formatNumber(value)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="flex justify-between px-1 text-[10px] text-zinc-500">
        {labelIndexes.map((index) => (
          <span key={points[index].date}>{formatDate(points[index].date, { month: "short", day: "numeric" })}</span>
        ))}
      </div>
    </div>
  );
}

function VideoThumbnail({ video }: { video: CreatorVideo }) {
  const src = video.thumbnailUrl.startsWith("data:image/")
    ? video.thumbnailUrl
    : video.playbackId
      ? `https://image.mux.com/${encodeURIComponent(video.playbackId)}/thumbnail.jpg?time=1`
      : "";
  return (
    <div
      className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-xl sm:w-36"
      style={{ background: video.gradient }}
    >
      {src && <Image alt="" className="object-cover" fill sizes="(max-width: 640px) 112px, 144px" src={src} unoptimized />}
      <span className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
      <span className="absolute bottom-2 left-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white">
        <Film className="h-3 w-3" />
      </span>
    </div>
  );
}

export default function CreatorStudioPage() {
  const [section, setSection] = useState<Section>("overview");
  const [days, setDays] = useState<Period>(30);
  const [chartMetric, setChartMetric] = useState<ChartMetric>("views");
  const [payload, setPayload] = useState<DashboardPayload | null>(null);
  const [subscribers, setSubscribers] = useState<SubscribersPayload | null>(null);
  const [subscriberPage, setSubscriberPage] = useState(1);
  const [subscriberSearch, setSubscriberSearch] = useState("");
  const [subscriberLoading, setSubscriberLoading] = useState(false);
  const [subscriberError, setSubscriberError] = useState("");
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [submittingComment, setSubmittingComment] = useState<string | null>(null);
  const [commentTexts, setCommentTexts] = useState<Record<string, string>>({});
  const [commentError, setCommentError] = useState("");
  const [subtitleVideo, setSubtitleVideo] = useState<CreatorVideo | null>(null);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [subtitleAssetStatus, setSubtitleAssetStatus] = useState("unknown");
  const [subtitleLoading, setSubtitleLoading] = useState(false);
  const [subtitleUploading, setSubtitleUploading] = useState(false);
  const [subtitleError, setSubtitleError] = useState("");
  const [subtitleNotice, setSubtitleNotice] = useState("");
  const [subtitleName, setSubtitleName] = useState("English");
  const [subtitleLanguage, setSubtitleLanguage] = useState("en");
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);

  useEffect(() => {
    if (section !== "audience") return;

    const controller = new AbortController();
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setSubscriberLoading(true);
        setSubscriberError("");
      }
    });

    fetch(`/api/creator/subscribers?page=${subscriberPage}&limit=20`, {
      credentials: "same-origin",
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Could not load subscribers.");
        }
        if (active) setSubscribers(result as SubscribersPayload);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== "AbortError" && active) {
          setSubscriberError(error.message);
        }
      })
      .finally(() => {
        if (active) setSubscriberLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [section, subscriberPage]);

  useEffect(() => {
    const rawSection = window.location.hash.slice(1) as Section;
    const frame = window.requestAnimationFrame(() => {
      if (SECTIONS.some((item) => item.id === rawSection)) setSection(rawSection);
    });
    const onHashChange = () => {
      const next = window.location.hash.slice(1) as Section;
      if (SECTIONS.some((item) => item.id === next)) setSection(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void fetch(`/api/creator/analytics?days=${days}`, {
      credentials: "same-origin",
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        let result: unknown;
        try {
          result = await response.json();
        } catch {
          throw new Error("The dashboard returned an invalid response.");
        }
        if (response.status === 401) {
          if (active) setAuthRequired(true);
          return;
        }
        if (!response.ok) {
          const message = result && typeof result === "object" && "error" in result &&
            typeof result.error === "string"
            ? result.error
            : "Could not load creator analytics.";
          throw new Error(message);
        }
        if (!isDashboardPayload(result)) throw new Error("The dashboard returned incomplete analytics data.");
        if (active) setPayload(result);
      })
      .catch((cause: unknown) => {
        if (!active || (cause instanceof DOMException && cause.name === "AbortError")) return;
        setError(cause instanceof Error ? cause.message : "Could not load creator analytics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [days, refreshKey]);

  function refreshDashboard() {
    setLoading(true);
    setError("");
    setAuthRequired(false);
    setPayload(null);
    setRefreshKey((key) => key + 1);
  }

  function changeDays(nextDays: Period) {
    if (nextDays === days) return;
    setLoading(true);
    setError("");
    setAuthRequired(false);
    setPayload(null);
    setDays(nextDays);
  }

  function navigate(next: Section) {
    setSection(next);
    setMobileMenuOpen(false);
    window.history.replaceState(null, "", `/studio#${next}`);
  }

  async function loadSubtitleTracks(video: CreatorVideo) {
    setSubtitleLoading(true);
    setSubtitleError("");
    try {
      const response = await fetch(
        `/api/creator/subtitles?recordId=${encodeURIComponent(video.id)}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          result && typeof result === "object" && "error" in result && typeof result.error === "string"
            ? result.error
            : "Could not load subtitle tracks.",
        );
      }
      if (!result || typeof result !== "object" || !("tracks" in result) || !Array.isArray(result.tracks)) {
        throw new Error("The subtitle service returned an invalid response.");
      }
      const data = result as SubtitlePayload;
      setSubtitleTracks(data.tracks);
      setSubtitleAssetStatus(data.assetStatus ?? "unknown");
    } catch (cause) {
      setSubtitleError(cause instanceof Error ? cause.message : "Could not load subtitle tracks.");
    } finally {
      setSubtitleLoading(false);
    }
  }

  async function openSubtitleManager(video: CreatorVideo) {
    setSubtitleVideo(video);
    setSubtitleTracks([]);
    setSubtitleError("");
    setSubtitleNotice("");
    setSubtitleName("English");
    setSubtitleLanguage("en");
    setSubtitleFile(null);
    await loadSubtitleTracks(video);
  }

  async function uploadSubtitle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subtitleVideo || !subtitleFile) {
      setSubtitleError("Choose an SRT or VTT subtitle file first.");
      return;
    }

    setSubtitleUploading(true);
    setSubtitleError("");
    setSubtitleNotice("");

    try {
      const form = new FormData();
      form.set("recordId", subtitleVideo.id);
      form.set("languageCode", subtitleLanguage);
      form.set("name", subtitleName);
      form.set("file", subtitleFile);

      const response = await fetch("/api/creator/subtitles", {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          result && typeof result === "object" && "error" in result && typeof result.error === "string"
            ? result.error
            : "Could not upload this subtitle file.",
        );
      }

      setSubtitleNotice("Subtitle track submitted. Mux is processing it now.");
      setSubtitleFile(null);
      await loadSubtitleTracks(subtitleVideo);
    } catch (cause) {
      setSubtitleError(cause instanceof Error ? cause.message : "Could not upload this subtitle file.");
    } finally {
      setSubtitleUploading(false);
    }
  }

  async function deleteVideo(video: CreatorVideo) {
    if (!window.confirm(`Delete “${video.title}” from your account?`)) return;
    setNotice("");
    try {
      const response = await fetch("/api/videos", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordId: video.id }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          result && typeof result === "object" && "error" in result && typeof result.error === "string"
            ? result.error
            : "Could not delete this video.",
        );
      }
      setNotice("Video deleted.");
      refreshDashboard();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Could not delete this video.");
    }
  }

  async function postComment(event: React.FormEvent<HTMLFormElement>, comment: CreatorComment) {
    event.preventDefault();
    setCommentError("");
    setSubmittingComment(comment.id);
    try {
      const response = await fetch("/api/comments", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId: comment.videoId, text: commentTexts[comment.id] ?? "" }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(
          result && typeof result === "object" && "error" in result && typeof result.error === "string"
            ? result.error
            : "Could not post your comment.",
        );
      }
      setCommentTexts((current) => ({ ...current, [comment.id]: "" }));
      setNotice("Your comment was posted.");
      refreshDashboard();
    } catch (cause) {
      setCommentError(cause instanceof Error ? cause.message : "Could not post your comment.");
    } finally {
      setSubmittingComment(null);
    }
  }

  const publishedVideos = payload?.videos.filter((video) => video.status === "published") ?? [];
  const topVideos = [...publishedVideos].sort((a, b) => b.views - a.views).slice(0, 4);
  const sectionName = SECTIONS.find((item) => item.id === section)?.label ?? "Overview";

  if (authRequired) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#09090d] px-5 text-white">
        <Panel className="w-full max-w-md p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-semibold">Sign in to Creator Studio</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Your dashboard only shows analytics and videos belonging to your LOOMA account.
          </p>
          <Link
            className="mt-6 inline-flex rounded-xl bg-violet-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-400"
            href="/auth?next=%2Fstudio"
          >
            Sign in or create an account
          </Link>
        </Panel>
      </main>
    );
  }

  const metricCards = [
    { label: "Total video views", value: loading ? "—" : formatNumber(payload?.metrics.totalViews ?? 0), icon: Eye, sub: "Across published videos" },
    { label: "Watch time", value: loading ? "—" : formatWatchTime(payload?.metrics.totalWatchSeconds ?? 0), icon: Clock3, sub: `Last ${days} days` },
    { label: "Subscribers", value: loading ? "—" : formatNumber(payload?.metrics.subscribers ?? 0), icon: Users, sub: "Active followers" },
    { label: "Engagement rate", value: loading ? "—" : `${(payload?.metrics.engagementRate ?? 0).toFixed(1)}%`, icon: Gauge, sub: "Likes + comments / views" },
  ];

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100">
      <div className="flex min-h-screen">
        {mobileMenuOpen && (
          <button
            aria-label="Close navigation"
            className="fixed inset-0 z-30 bg-black/70 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-white/[0.07] bg-[#0d0d12] px-4 py-5 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between px-2">
            <Link aria-label="LOOMA home" className="text-xl font-black tracking-[-0.06em] text-white" href="/">
              LOO<span className="text-violet-400">MA</span>
              <span className="ml-2 align-middle text-[9px] font-semibold uppercase tracking-[0.17em] text-zinc-500">Studio</span>
            </Link>
            <button
              aria-label="Close navigation"
              className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 lg:hidden"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-9 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
            Workspace
          </div>
          <nav aria-label="Creator dashboard" className="mt-3 space-y-1">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                aria-current={section === id ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${
                  section === id
                    ? "bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/15"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
                }`}
                onClick={() => navigate(id)}
              >
                <Icon className={`h-[17px] w-[17px] ${section === id ? "text-violet-300" : "text-zinc-500"}`} />
                <span>{label}</span>
                {section === id && <ChevronRight className="ml-auto h-4 w-4 text-violet-300/70" />}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-400/10 text-violet-200">
              <ShieldCheck className="h-[18px] w-[18px]" />
            </div>
            <p className="mt-3 text-xs font-semibold text-zinc-200">Your studio, your data</p>
            <p className="mt-1 text-[11px] leading-5 text-zinc-500">
              Analytics are scoped to videos on your account.
            </p>
            <Link className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200" href="/">
              Back to LOOMA <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-white/[0.06] bg-[#09090d]/90 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
            <div className="flex items-center gap-3">
              <button
                aria-label="Open navigation"
                className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 lg:hidden"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="text-xs text-zinc-500">Creator Studio</span>
              <span className="text-zinc-700">/</span>
              <span className="text-xs font-medium text-zinc-200">{sectionName}</span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="hidden text-xs text-zinc-500 sm:inline">
                {payload?.profile.username ? `@${payload.profile.username}` : payload?.profile.displayName}
              </span>
              <button
                aria-label="Refresh dashboard data"
                className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.05] hover:text-white disabled:opacity-50"
                disabled={loading}
                onClick={refreshDashboard}
                title="Refresh dashboard data"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-violet-300/20 bg-violet-400/10 text-[11px] font-semibold text-violet-200">
                {payload?.profile.displayName.slice(0, 1).toUpperCase() ?? "L"}
              </span>
            </div>
          </header>

          <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-7 sm:px-7 sm:pt-9 lg:px-9">
            {notice && (
              <div className="mb-5 flex items-center justify-between rounded-xl border border-violet-400/20 bg-violet-400/[0.08] px-4 py-3 text-sm text-violet-100" role="status">
                <span>{notice}</span>
                <button aria-label="Dismiss message" className="text-violet-200/70 hover:text-white" onClick={() => setNotice("")}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {error && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-400/20 bg-red-400/[0.07] px-4 py-3 text-sm text-red-200" role="alert">
                <span>{error}</span>
                <button className="inline-flex items-center gap-2 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-zinc-100" onClick={refreshDashboard}>
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            )}

            {error ? (
              <Panel className="p-6 sm:p-8">
                <EmptyState
                  icon={BarChart3}
                  title="Dashboard data is unavailable"
                  description="LOOMA could not load your creator data. Retry the request to see current account information."
                />
              </Panel>
            ) : (
              <>
            {section === "overview" && (
              <>
                <SectionTitle
                  eyebrow="Your channel"
                  title={`Welcome back${payload?.profile.displayName ? `, ${payload.profile.displayName}` : ""}`}
                  description="A clear view of your videos, audience, and the activity around your channel."
                  action={
                    <Link className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-violet-400" href="/?view=studio">
                      <Film className="h-4 w-4" /> Upload a video
                    </Link>
                  }
                />
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {metricCards.map(({ label, value, icon: Icon, sub }) => (
                    <Panel className="p-4 sm:p-5" key={label}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-zinc-400">{label}</span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-400/[0.09] text-violet-300">
                          <Icon className="h-4 w-4" />
                        </span>
                      </div>
                      <p className="mt-4 text-2xl font-semibold tracking-tight text-white">{value}</p>
                      <p className="mt-1 text-[11px] text-zinc-500">{sub}</p>
                    </Panel>
                  ))}
                </div>

                <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,.8fr)]">
                  <Panel>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-6">
                      <div>
                        <h2 className="text-sm font-semibold text-white">Performance</h2>
                        <p className="mt-1 text-[11px] text-zinc-500">Activity from your published videos</p>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-black/20 p-1" aria-label="Chart range">
                        {PERIODS.map((period) => (
                          <button
                            key={period}
                            aria-pressed={days === period}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                              days === period ? "bg-violet-500/20 text-violet-200" : "text-zinc-500 hover:text-zinc-200"
                            }`}
                            onClick={() => changeDays(period)}
                          >
                            {period}d
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 px-4 pt-4 sm:px-6">
                      {([
                        ["views", "Views"],
                        ["watchSeconds", "Watch time"],
                        ["subscriberFollows", "Subscriber growth"],
                      ] as const).map(([metric, label]) => (
                        <button
                          key={metric}
                          aria-pressed={chartMetric === metric}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                            chartMetric === metric ? "bg-white/[0.08] text-white" : "text-zinc-500 hover:text-zinc-200"
                          }`}
                          onClick={() => setChartMetric(metric)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {loading ? (
                      <div className="m-5 h-52 animate-pulse rounded-xl bg-white/[0.03]" />
                    ) : (
                      <PerformanceChart points={payload?.series ?? []} metric={chartMetric} />
                    )}
                    {chartMetric === "subscriberFollows" && (
                      <p className="px-5 pb-4 text-[10px] leading-4 text-zinc-600 sm:px-6">
                        Shows currently active follows by their recorded start date. Unfollow history is not stored.
                      </p>
                    )}
                  </Panel>

                  <Panel>
                    <div className="border-b border-white/[0.06] px-5 py-4">
                      <h2 className="text-sm font-semibold text-white">Traffic sources</h2>
                      <p className="mt-1 text-[11px] text-zinc-500">Recorded impressions · last {days} days</p>
                    </div>
                    {loading ? (
                      <div className="space-y-4 p-5">
                        {[1, 2, 3].map((item) => <div key={item} className="h-8 animate-pulse rounded-lg bg-white/[0.03]" />)}
                      </div>
                    ) : payload?.trafficSources.length ? (
                      <TrafficSources sources={payload.trafficSources} />
                    ) : (
                      <EmptyState icon={BarChart3} title="No source data yet" description="Source information will appear as video impressions are recorded." />
                    )}
                  </Panel>
                </div>

                <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,.8fr)]">
                  <Panel>
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
                      <div>
                        <h2 className="text-sm font-semibold text-white">Top-performing videos</h2>
                        <p className="mt-1 text-[11px] text-zinc-500">Ranked by recorded views</p>
                      </div>
                      <button className="text-xs font-medium text-violet-300 hover:text-violet-200" onClick={() => navigate("videos")}>Manage videos</button>
                    </div>
                    {loading ? <LoadingRows /> : topVideos.length ? (
                      <div className="divide-y divide-white/[0.05] px-4">
                        {topVideos.map((video, index) => (
                          <VideoRow key={video.id} video={video} rank={index + 1} />
                        ))}
                      </div>
                    ) : (
                      <EmptyState icon={Film} title="Your videos will show up here" description="Publish a video to start building your creator catalogue." />
                    )}
                  </Panel>

                  <div className="grid gap-5">
                    <Panel>
                      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
                        <div>
                          <h2 className="text-sm font-semibold text-white">Recent comments</h2>
                          <p className="mt-1 text-[11px] text-zinc-500">From viewers on your videos</p>
                        </div>
                        <button className="text-xs font-medium text-violet-300 hover:text-violet-200" onClick={() => navigate("community")}>Community</button>
                      </div>
                      {loading ? <LoadingRows /> : payload?.recentComments.length ? (
                        <div className="divide-y divide-white/[0.05] px-5">
                          {payload.recentComments.slice(0, 3).map((comment) => (
                            <div className="py-4" key={comment.id}>
                              <p className="text-xs leading-5 text-zinc-300">{comment.text}</p>
                              <p className="mt-2 truncate text-[10px] text-zinc-500">{comment.author} · {comment.videoTitle}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <EmptyState icon={MessageCircle} title="No comments yet" description="New comments on your published videos will appear here." />
                      )}
                    </Panel>

                    <Panel>
                      <div className="border-b border-white/[0.06] px-5 py-4">
                        <h2 className="text-sm font-semibold text-white">Recent notifications</h2>
                      </div>
                      <EmptyState icon={Bell} title="No notifications" description="LOOMA notifications are not connected to a dashboard feed yet." />
                    </Panel>
                  </div>
                </div>

                <Panel className="mt-5">
                  <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
                    <div>
                      <h2 className="text-sm font-semibold text-white">Publishing status</h2>
                      <p className="mt-1 text-[11px] text-zinc-500">Your latest video uploads</p>
                    </div>
                    <button className="text-xs font-medium text-violet-300 hover:text-violet-200" onClick={() => navigate("videos")}>View all</button>
                  </div>
                  {loading ? <LoadingRows /> : payload?.videos.length ? (
                    <div className="divide-y divide-white/[0.05] px-4">
                      {[...payload.videos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3).map((video) => (
                        <VideoRow key={video.id} video={video} showStatus />
                      ))}
                    </div>
                  ) : (
                    <EmptyState icon={Film} title="Nothing published yet" description="Videos you upload to your account will be listed here." />
                  )}
                </Panel>
              </>
            )}

            {section === "videos" && (
              <>
                <SectionTitle
                  eyebrow="Your library"
                  title="My Videos"
                  description="Manage videos and check their publishing status."
                  action={
                    <Link className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-400" href="/?view=studio">
                      <Film className="h-4 w-4" /> Upload a video
                    </Link>
                  }
                />
                <Panel>
                  {loading ? <LoadingRows /> : payload?.videos.length ? (
                    <div className="divide-y divide-white/[0.05] px-4">
                      {payload.videos.map((video) => (
                        <VideoRow
                          key={video.id}
                          video={video}
                          showStatus
                          onDelete={() => void deleteVideo(video)}
                          onSubtitles={video.status === "published" ? () => void openSubtitleManager(video) : undefined}
                        />
                      ))}
                    </div>
                  ) : (
                    <EmptyState icon={Film} title="No videos in your library" description="Upload a video to LOOMA and it will appear here with its real publishing status." />
                  )}
                </Panel>

                {subtitleVideo && (
                  <Panel className="mt-4 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
                          <Captions className="h-5 w-5" />
                        </span>
                        <div>
                          <h2 className="text-sm font-semibold">Subtitle manager</h2>
                          <p className="mt-1 max-w-md truncate text-[11px] text-zinc-500">{subtitleVideo.title}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Close subtitle manager"
                        onClick={() => setSubtitleVideo(null)}
                        className="rounded-lg p-2 text-zinc-500 hover:bg-white/[0.06] hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid gap-6 p-5 lg:grid-cols-[1fr_1fr]">
                      <div>
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-xs font-semibold text-zinc-200">Available subtitle tracks</h3>
                          <button
                            type="button"
                            onClick={() => void loadSubtitleTracks(subtitleVideo)}
                            disabled={subtitleLoading}
                            className="inline-flex items-center gap-1.5 text-[10px] text-violet-300 hover:text-violet-200 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${subtitleLoading ? "animate-spin" : ""}`} />
                            Refresh
                          </button>
                        </div>
                        <p className="mt-1 text-[10px] text-zinc-500">Video processing: {subtitleAssetStatus}</p>

                        {subtitleLoading ? (
                          <div className="mt-4 flex items-center gap-2 text-xs text-zinc-400">
                            <LoaderCircle className="h-4 w-4 animate-spin" /> Loading tracks…
                          </div>
                        ) : subtitleTracks.length ? (
                          <div className="mt-3 divide-y divide-white/[0.06] rounded-xl border border-white/[0.06] px-3">
                            {subtitleTracks.map((track) => (
                              <div key={track.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-medium text-zinc-200">{track.name}</p>
                                  <p className="mt-1 text-[10px] text-zinc-500">
                                    {track.languageCode || "Language unspecified"} · {track.source}
                                  </p>
                                </div>
                                <span className={`rounded-full px-2 py-1 text-[9px] font-medium ${
                                  track.status === "ready"
                                    ? "bg-emerald-400/10 text-emerald-300"
                                    : track.status === "errored"
                                      ? "bg-red-400/10 text-red-300"
                                      : "bg-amber-300/10 text-amber-200"
                                }`}>
                                  {track.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-4 rounded-xl border border-dashed border-white/[0.08] px-4 py-5 text-xs text-zinc-500">
                            No subtitle tracks found yet. Upload an SRT or VTT file to add a language.
                          </p>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xs font-semibold text-zinc-200">Upload subtitles</h3>
                        <p className="mt-1 text-[10px] leading-5 text-zinc-500">
                          Add a subtitle file for viewers to select from the video player&apos;s captions menu. Maximum file size: 1 MB.
                        </p>
                        <form className="mt-4 space-y-3" onSubmit={uploadSubtitle}>
                          <label className="block">
                            <span className="mb-1.5 block text-[10px] text-zinc-400">Track name</span>
                            <input
                              required
                              maxLength={80}
                              value={subtitleName}
                              onChange={(event) => setSubtitleName(event.target.value)}
                              placeholder="English"
                              className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b10] px-3 py-2.5 text-xs text-white outline-none focus:border-violet-400/50"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1.5 block text-[10px] text-zinc-400">Language code</span>
                            <input
                              required
                              maxLength={35}
                              value={subtitleLanguage}
                              onChange={(event) => setSubtitleLanguage(event.target.value)}
                              placeholder="en or en-US"
                              className="w-full rounded-xl border border-white/[0.08] bg-[#0b0b10] px-3 py-2.5 text-xs text-white outline-none focus:border-violet-400/50"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1.5 block text-[10px] text-zinc-400">Subtitle file (.srt or .vtt)</span>
                            <input
                              required
                              type="file"
                              accept=".srt,.vtt,text/vtt,application/x-subrip"
                              onChange={(event) => setSubtitleFile(event.target.files?.[0] ?? null)}
                              className="block w-full rounded-xl border border-white/[0.08] bg-[#0b0b10] px-3 py-2.5 text-[10px] text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-500/15 file:px-3 file:py-1.5 file:text-[10px] file:font-semibold file:text-violet-200"
                            />
                          </label>
                          <button
                            type="submit"
                            disabled={subtitleUploading || !subtitleFile}
                            className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {subtitleUploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Captions className="h-4 w-4" />}
                            {subtitleUploading ? "Uploading…" : "Upload subtitle"}
                          </button>
                        </form>
                      </div>
                    </div>

                    {subtitleError && (
                      <p role="alert" className="mx-5 mb-3 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-3 py-2 text-xs text-red-300">
                        {subtitleError}
                      </p>
                    )}
                    {subtitleNotice && (
                      <p role="status" className="mx-5 mb-4 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2 text-xs text-emerald-300">
                        {subtitleNotice}
                      </p>
                    )}
                  </Panel>
                )}
              </>
            )}

            {section === "analytics" && (
              <>
                <SectionTitle eyebrow="Measure what matters" title="Analytics" description="Explore recorded performance for your published videos. No estimated or modeled statistics are shown." />
                <RangePicker days={days} onChange={changeDays} />
                <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,.8fr)]">
                  <Panel>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
                      <div>
                        <h2 className="text-sm font-semibold">Performance trends</h2>
                        <p className="mt-1 text-[11px] text-zinc-500">Select a measure to inspect</p>
                      </div>
                      <select
                        aria-label="Performance metric"
                        className="rounded-lg border border-white/[0.08] bg-[#15151b] px-3 py-2 text-xs text-zinc-200"
                        onChange={(event) => setChartMetric(event.target.value as ChartMetric)}
                        value={chartMetric}
                      >
                        <option value="views">Views</option>
                        <option value="watchSeconds">Watch time</option>
                        <option value="subscriberFollows">Subscriber follows</option>
                      </select>
                    </div>
                    {loading ? <div className="m-5 h-52 animate-pulse rounded-xl bg-white/[0.03]" /> : <PerformanceChart points={payload?.series ?? []} metric={chartMetric} />}
                  </Panel>
                  <Panel>
                    <div className="border-b border-white/[0.06] px-5 py-4">
                      <h2 className="text-sm font-semibold">Traffic sources</h2>
                      <p className="mt-1 text-[11px] text-zinc-500">Recorded impressions · last {days} days</p>
                    </div>
                    {loading ? <LoadingRows /> : payload?.trafficSources.length ? (
                      <TrafficSources sources={payload.trafficSources} />
                    ) : (
                      <EmptyState icon={BarChart3} title="No source data yet" description="Traffic sources will appear when impressions are tracked." />
                    )}
                  </Panel>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {metricCards.map(({ label, value, icon: Icon, sub }) => (
                    <Panel className="p-4" key={label}>
                      <div className="flex items-center gap-2 text-xs text-zinc-400"><Icon className="h-4 w-4 text-violet-300" />{label}</div>
                      <p className="mt-3 text-xl font-semibold text-white">{value}</p>
                      <p className="mt-1 text-[10px] text-zinc-500">{sub}</p>
                    </Panel>
                  ))}
                </div>
              </>
            )}

            {section === "audience" && (
              <>
                <SectionTitle eyebrow="People who follow your work" title="Audience" description="Understand your current LOOMA subscriber community and recorded follow activity." />
                <Panel className="mb-4 p-5 sm:p-6">
                  <div className="flex items-start gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-400/10 text-violet-300"><Users className="h-5 w-5" /></span>
                    <div>
                      <p className="text-xs text-zinc-400">Active subscribers</p>
                      <p className="mt-1 text-3xl font-semibold text-white">{loading ? "—" : formatNumber(payload?.metrics.subscribers ?? 0)}</p>
                      <p className="mt-2 text-xs leading-5 text-zinc-500">Count of active creator follows currently recorded for your account.</p>
                    </div>
                  </div>
                </Panel>
                <Panel>
                  <div className="border-b border-white/[0.06] px-5 py-4">
                    <h2 className="text-sm font-semibold">Subscriber growth</h2>
                    <p className="mt-1 text-[11px] text-zinc-500">Current active follows, grouped by the date they started following</p>
                  </div>
                  <RangePicker days={days} onChange={changeDays} />
                  {loading ? <div className="m-5 h-52 animate-pulse rounded-xl bg-white/[0.03]" /> : (
                    <PerformanceChart points={payload?.series ?? []} metric="subscriberFollows" />
                  )}
                  <p className="px-5 pb-5 text-[10px] leading-4 text-zinc-600">
                    LOOMA does not currently retain unfollow events, so this chart reflects active follow records only and is not a historical net-growth report.
                  </p>
                </Panel>

                <Panel className="mt-4">
                  <div className="flex flex-col gap-3 border-b border-white/[0.06] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold">Your subscribers</h2>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {formatNumber(subscribers?.total ?? 0)} active subscribers
                      </p>
                    </div>
                    <input
                      aria-label="Search subscribers"
                      className="w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-violet-400/50 focus:outline-none sm:max-w-xs"
                      onChange={(event) => setSubscriberSearch(event.target.value)}
                      placeholder="Search name or username"
                      value={subscriberSearch}
                    />
                  </div>

                  {subscriberError && (
                    <p className="m-5 rounded-xl border border-red-400/20 bg-red-400/[0.07] px-4 py-3 text-sm text-red-200" role="alert">
                      {subscriberError}
                    </p>
                  )}

                  {subscriberLoading ? (
                    <LoadingRows />
                  ) : (() => {
                    const query = subscriberSearch.trim().toLowerCase();
                    const visibleSubscribers = (subscribers?.subscribers ?? []).filter(({ profile }) => {
                      if (!query) return true;
                      return [profile?.display_name, profile?.username, profile?.bio]
                        .some((value) => value?.toLowerCase().includes(query));
                    });

                    if (visibleSubscribers.length === 0) {
                      return (
                        <EmptyState
                          icon={Users}
                          title={query ? "No matching subscribers" : "No subscribers yet"}
                          description={query ? "Try another name or username." : "When people follow your creator profile, they will appear here."}
                        />
                      );
                    }

                    return (
                      <div className="divide-y divide-white/[0.05]">
                        {visibleSubscribers.map((subscriber) => {
                          const profile = subscriber.profile;
                          const displayName = profile?.display_name || profile?.username || "LOOMA member";
                          const username = profile?.username;

                          return (
                            <article className="flex items-center gap-3 px-5 py-4" key={subscriber.userId}>
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-400/10 text-sm font-semibold text-violet-200">
                                {displayName.slice(0, 1).toUpperCase()}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-zinc-200">{displayName}</p>
                                <p className="mt-0.5 truncate text-xs text-zinc-500">
                                  {username ? `@${username}` : "Profile unavailable"}
                                </p>
                              </div>
                              <p className="shrink-0 text-right text-[10px] text-zinc-500">
                                Followed {formatDate(subscriber.followedAt.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}
                              </p>
                            </article>
                          );
                        })}
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-3">
                    <p className="text-[11px] text-zinc-500">
                      Page {subscriberPage} of {Math.max(1, Math.ceil((subscribers?.total ?? 0) / 20))}
                    </p>
                    <div className="flex gap-2">
                      <button
                        className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={subscriberPage <= 1 || subscriberLoading}
                        onClick={() => setSubscriberPage((page) => Math.max(1, page - 1))}
                        type="button"
                      >
                        Previous
                      </button>
                      <button
                        className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={subscriberPage >= Math.ceil((subscribers?.total ?? 0) / 20) || subscriberLoading}
                        onClick={() => setSubscriberPage((page) => page + 1)}
                        type="button"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </Panel>
              </>
            )}

            {section === "community" && (
              <>
                <SectionTitle eyebrow="Stay close to your viewers" title="Community" description="Read and respond to recent comments on your published videos." />
                {commentError && <p className="mb-4 rounded-xl border border-red-400/20 bg-red-400/[0.07] px-4 py-3 text-sm text-red-200" role="alert">{commentError}</p>}
                <Panel>
                  {loading ? <LoadingRows /> : payload?.recentComments.length ? (
                    <div className="divide-y divide-white/[0.05]">
                      {payload.recentComments.map((comment) => (
                        <article className="p-5 sm:p-6" key={comment.id}>
                          <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs font-semibold text-zinc-300">
                              {comment.author.slice(0, 1).toUpperCase()}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-xs font-semibold text-zinc-200">{comment.author}</span>
                                <span className="text-[10px] text-zinc-600">{formatDate(comment.createdAt.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</span>
                              </div>
                              <p className="mt-2 text-sm leading-6 text-zinc-300">{comment.text}</p>
                              <p className="mt-2 text-[10px] text-zinc-500">On <span className="text-zinc-300">{comment.videoTitle}</span></p>
                              <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={(event) => void postComment(event, comment)}>
                                <label className="sr-only" htmlFor={`comment-${comment.id}`}>Write a comment on {comment.videoTitle}</label>
                                <input
                                  id={`comment-${comment.id}`}
                                  className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-violet-400/50 focus:outline-none"
                                  maxLength={5000}
                                  onChange={(event) => setCommentTexts((current) => ({ ...current, [comment.id]: event.target.value }))}
                                  placeholder="Leave a comment on this video"
                                  value={commentTexts[comment.id] ?? ""}
                                />
                                <button
                                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.07] px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/[0.12] disabled:opacity-50"
                                  disabled={submittingComment === comment.id || (commentTexts[comment.id] ?? "").trim().length === 0}
                                  type="submit"
                                >
                                  {submittingComment === comment.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
                                  Comment
                                </button>
                              </form>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <EmptyState icon={MessageCircle} title="Your community is quiet for now" description="Comments on your published videos will appear here when viewers join the conversation." />
                  )}
                </Panel>
              </>
            )}

            {section === "monetization" && (
              <>
                <SectionTitle eyebrow="Creator earnings" title="Monetization" description="Earnings and payouts are intentionally unavailable until LOOMA's creator eligibility and payment systems are ready." />
                <Panel className="overflow-hidden">
                  <div className="border-b border-white/[0.06] bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,.12),transparent_55%)] p-6 sm:p-8">
                    <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/15 bg-amber-300/[0.06] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200">
                      <ShieldCheck className="h-3.5 w-3.5" /> Not available yet
                    </span>
                    <h2 className="mt-5 text-xl font-semibold text-white">Monetization is not enabled</h2>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">
                      LOOMA is preparing creator eligibility rules, payment integration, compliance, and earnings reporting. No balances, rates, or payout estimates are displayed until those systems are in place.
                    </p>
                  </div>
                  <div className="grid gap-px bg-white/[0.06] sm:grid-cols-2">
                    {[
                      ["Eligibility", "Creator requirements are being defined."],
                      ["Payments", "Payout accounts are not connected."],
                      ["Compliance", "Required checks are not yet available."],
                      ["Reporting", "Verified earnings statements are not yet available."],
                    ].map(([title, detail]) => (
                      <div className="bg-[#111116] p-5" key={title}>
                        <h3 className="text-xs font-semibold text-zinc-200">{title}</h3>
                        <p className="mt-1.5 text-xs leading-5 text-zinc-500">{detail}</p>
                      </div>
                    ))}
                  </div>
                </Panel>
              </>
            )}

            {section === "live" && (
              <>
                <SectionTitle eyebrow="Broadcast from LOOMA" title="Live Studio" description="Live broadcasts are not available yet. This space will be enabled when LOOMA's live publishing workflow is ready." />
                <Panel className="p-6 sm:p-8">
                  <div className="flex max-w-xl flex-col items-start">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-400/10 text-violet-300"><Radio className="h-6 w-6" /></span>
                    <span className="mt-5 rounded-full border border-white/[0.08] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-400">Coming soon</span>
                    <h2 className="mt-4 text-lg font-semibold">Your live room is not active</h2>
                    <p className="mt-2 text-sm leading-6 text-zinc-500">Live streaming setup, audience controls, and broadcast analytics will be available here once supported end to end.</p>
                    <button className="mt-5 inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-zinc-500" disabled>
                      <Radio className="h-4 w-4" /> Start a live stream
                    </button>
                  </div>
                </Panel>
              </>
            )}

            {section === "settings" && (
              <>
                <SectionTitle eyebrow="Studio preferences" title="Settings" description="Review the account associated with this creator workspace." />
                <Panel className="max-w-2xl p-5 sm:p-6">
                  {loading ? <div className="h-24 animate-pulse rounded-xl bg-white/[0.03]" /> : (
                    <div className="flex items-start gap-4">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-400/10 text-sm font-semibold text-violet-200">
                        {payload?.profile.displayName.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-semibold text-white">{payload?.profile.displayName}</h2>
                        <p className="mt-1 text-xs text-zinc-500">{payload?.profile.username ? `@${payload.profile.username}` : "LOOMA creator account"}</p>
                        <p className="mt-4 text-xs leading-5 text-zinc-500">Your profile and account settings can be managed from LOOMA.</p>
                        <Link className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/[0.08] px-3.5 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.04]" href="/?view=settings">
                          Open account settings <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  )}
                </Panel>
                <Panel className="mt-4 max-w-2xl p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-zinc-400"><ShieldCheck className="h-4 w-4" /></span>
                    <div>
                      <h2 className="text-xs font-semibold text-zinc-200">Private creator data</h2>
                      <p className="mt-1.5 text-xs leading-5 text-zinc-500">This workspace uses your authenticated session. Analytics requests only include videos owned by your account.</p>
                    </div>
                  </div>
                </Panel>
              </>
            )}
              </>
            )}

            {loading && !error && (
              <p className="sr-only" role="status">Loading your creator dashboard</p>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function LoadingRows() {
  return (
    <div aria-label="Loading" className="space-y-4 p-5" role="status">
      {[1, 2, 3].map((item) => <div className="h-14 animate-pulse rounded-xl bg-white/[0.03]" key={item} />)}
    </div>
  );
}

function RangePicker({ days, onChange }: { days: Period; onChange: (days: Period) => void }) {
  return (
    <div className="mt-3 flex w-fit items-center gap-1 rounded-xl border border-white/[0.06] bg-black/20 p-1">
      {PERIODS.map((period) => (
        <button
          key={period}
          aria-pressed={days === period}
          className={`rounded-lg px-3 py-2 text-[11px] font-medium ${days === period ? "bg-violet-500/20 text-violet-200" : "text-zinc-500 hover:text-zinc-200"}`}
          onClick={() => onChange(period)}
        >
          Last {period} days
        </button>
      ))}
    </div>
  );
}

function TrafficSources({ sources }: { sources: DashboardPayload["trafficSources"] }) {
  const total = sources.reduce((sum, source) => sum + source.impressions, 0);
  const colors = ["bg-violet-400", "bg-sky-400", "bg-emerald-400", "bg-amber-300", "bg-rose-400"];
  return (
    <div className="p-5">
      <div className="mb-5 flex h-2 overflow-hidden rounded-full bg-white/[0.05]">
        {sources.map((source, index) => (
          <span
            className={colors[index % colors.length]}
            key={source.source}
            style={{ width: `${total ? (source.impressions / total) * 100 : 0}%` }}
            title={`${source.source}: ${formatNumber(source.impressions)}`}
          />
        ))}
      </div>
      <div className="space-y-4">
        {sources.slice(0, 6).map((source, index) => (
          <div className="flex items-center gap-3" key={source.source}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${colors[index % colors.length]}`} />
            <span className="min-w-0 flex-1 truncate text-xs text-zinc-400">{source.source}</span>
            <span className="text-xs font-medium text-zinc-200">{formatNumber(source.impressions)}</span>
            <span className="w-10 text-right text-[10px] text-zinc-600">{total ? `${Math.round((source.impressions / total) * 100)}%` : "0%"}</span>
          </div>
        ))}
      </div>
      <p className="mt-5 text-[10px] leading-4 text-zinc-600">Counts are tracked impressions, not attributed views. “Unattributed” means no source shelf was recorded.</p>
    </div>
  );
}

function VideoRow({
  video,
  rank,
  showStatus = false,
  onDelete,
  onSubtitles,
}: {
  video: CreatorVideo;
  rank?: number;
  showStatus?: boolean;
  onDelete?: () => void;
  onSubtitles?: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 py-4 sm:gap-4">
      {rank && <span className="w-4 shrink-0 text-xs font-medium text-zinc-600">{String(rank).padStart(2, "0")}</span>}
      <VideoThumbnail video={video} />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-xs font-medium leading-5 text-zinc-200 sm:text-sm">{video.title}</h3>
        <p className="mt-1 truncate text-[10px] text-zinc-500">{video.category} · {formatNumber(video.views)} views</p>
        {showStatus && (
          <span className={`mt-2 inline-flex items-center gap-1.5 text-[10px] font-medium ${
            video.status === "published" ? "text-emerald-300" : video.status === "failed" ? "text-red-300" : "text-amber-200"
          }`}>
            {video.status === "published" ? <Check className="h-3 w-3" /> : video.status === "failed" ? <X className="h-3 w-3" /> : <LoaderCircle className="h-3 w-3" />}
            {statusLabel(video.status)}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {onSubtitles && (
          <button
            type="button"
            aria-label={`Manage subtitles for ${video.title}`}
            onClick={onSubtitles}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/20 px-2.5 py-2 text-[10px] font-medium text-violet-200 hover:bg-violet-400/10"
          >
            <Captions className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Subtitles</span>
          </button>
        )}
        <Link
          aria-label={`Manage ${video.title}`}
          className="rounded-lg border border-white/[0.08] px-2.5 py-2 text-[10px] font-medium text-zinc-300 hover:bg-white/[0.05]"
          href="/?view=studio"
        >
          Manage
        </Link>
        {onDelete && (
          <button
            aria-label={`Delete ${video.title}`}
            className="rounded-lg p-2 text-zinc-500 hover:bg-red-400/10 hover:text-red-300"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
