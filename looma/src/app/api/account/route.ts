import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createLoomaNotification } from "@/lib/notifications";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= maxLength;
}

async function getAccountClient() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { supabase, user: null };
  return { supabase, user };
}

async function ensureProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: NonNullable<Awaited<ReturnType<typeof getAccountClient>>["user"]>,
) {
  const { data: existing, error: readError } = await supabase
    .from("looma_profiles")
    .select("user_id,username,display_name,bio")
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) throw readError;
  if (existing) return existing;

  const metadataName = user.user_metadata?.display_name;
  const displayName = typeof metadataName === "string" && metadataName.trim()
    ? metadataName.trim().slice(0, 120)
    : "LOOMA Creator";
  const { data: profile, error } = await supabase
    .from("looma_profiles")
    .insert({
      user_id: user.id,
      username: `creator_${user.id.slice(0, 8)}`,
      display_name: displayName,
      bio: "",
    })
    .select("user_id,username,display_name,bio")
    .single();
  if (error) throw error;
  return profile;
}

export async function GET() {
  const { supabase, user } = await getAccountClient();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  try {
    const [profile, preferencesResult, likesResult, savesResult, followsResult, historyResult, playlistsResult] =
      await Promise.all([
        ensureProfile(supabase, user),
        supabase.from("looma_user_preferences").select("dark_mode").eq("user_id", user.id).maybeSingle(),
        supabase.from("looma_video_likes").select("video_id").eq("user_id", user.id),
        supabase.from("looma_saved_videos").select("video_id").eq("user_id", user.id),
        supabase.from("looma_creator_follows").select("creator_user_id").eq("user_id", user.id),
        supabase
          .from("looma_watch_history")
          .select("video_id")
          .eq("user_id", user.id)
          .order("last_watched_at", { ascending: false })
          .limit(40),
        supabase.from("looma_playlists").select("id,name").eq("user_id", user.id).order("created_at"),
      ]);

    const readError = preferencesResult.error ?? likesResult.error ?? savesResult.error ??
      followsResult.error ?? historyResult.error ?? playlistsResult.error;
    if (readError) throw readError;

    const playlistIds = playlistsResult.data ?? [];
    const itemResults = await Promise.all(playlistIds.map(playlist =>
      supabase
        .from("looma_playlist_videos")
        .select("video_id")
        .eq("user_id", user.id)
        .eq("playlist_id", playlist.id),
    ));
    const itemError = itemResults.find(result => result.error)?.error;
    if (itemError) throw itemError;

    return NextResponse.json({
      userId: user.id,
      profile,
      dark: preferencesResult.data?.dark_mode ?? true,
      likedVideoIds: (likesResult.data ?? []).map(row => row.video_id),
      savedVideoIds: (savesResult.data ?? []).map(row => row.video_id),
      followedCreatorIds: (followsResult.data ?? []).map(row => row.creator_user_id),
      historyIds: (historyResult.data ?? []).map(row => row.video_id),
      playlists: playlistIds.map((playlist, index) => ({
        ...playlist,
        ids: (itemResults[index].data ?? []).map(row => row.video_id),
      })),
    });
  } catch (error) {
    console.error("Could not load LOOMA account data", error);
    return NextResponse.json({ error: "Could not load account data" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getAccountClient();
  if (!user) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid account update" }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid account update" }, { status: 400 });
  }

  const insertOrDelete = async (
    table: "looma_video_likes" | "looma_saved_videos" | "looma_creator_follows",
    column: "video_id" | "creator_user_id",
    value: unknown,
    insert: boolean,
  ) => {
    if (!isText(value, 512)) return NextResponse.json({ error: "Invalid account item" }, { status: 400 });
    const query = supabase.from(table);
    const result = insert
      ? await query.insert({ user_id: user.id, [column]: value.trim() })
      : await query.delete().eq("user_id", user.id).eq(column, value.trim());
    if (result.error) {
      console.error(`Could not update ${table}`, result.error);
      return NextResponse.json({ error: "Could not save account changes" }, { status: 503 });
    }
    return NextResponse.json({ success: true });
  };

  switch (body.action) {
    case "like":
    case "unlike":
      return insertOrDelete("looma_video_likes", "video_id", body.videoId, body.action === "like");
    case "save":
    case "unsave":
      return insertOrDelete("looma_saved_videos", "video_id", body.videoId, body.action === "save");
    case "follow": {
      if (!isText(body.creatorId, 512)) {
        return NextResponse.json({ error: "Invalid account item" }, { status: 400 });
      }

      const creatorId = body.creatorId.trim();
      const { error } = await supabase
        .from("looma_creator_follows")
        .insert({ user_id: user.id, creator_user_id: creatorId });

      if (error) {
        console.error("Could not update looma_creator_follows", error);
        return NextResponse.json({ error: "Could not save account changes" }, { status: 503 });
      }

      const { data: actorProfile } = await supabase
        .from("looma_profiles")
        .select("display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      await createLoomaNotification({
        userId: creatorId,
        actorId: user.id,
        type: "new_follower",
        title: "New follower",
        body: `${actorProfile?.display_name || "A LOOMA creator"} followed you.`,
        href: "/studio",
      });

      return NextResponse.json({ success: true });
    }
    case "unfollow":
      return insertOrDelete("looma_creator_follows", "creator_user_id", body.creatorId, false);
    case "profile": {
      if (
        !isText(body.username, 80) ||
        !isText(body.displayName, 120) ||
        !(typeof body.bio === "string" && body.bio.length <= 1000)
      ) {
        return NextResponse.json({ error: "Invalid profile details" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("looma_profiles")
        .upsert({
          user_id: user.id,
          username: body.username.trim(),
          display_name: body.displayName.trim(),
          bio: body.bio,
        }, { onConflict: "user_id" })
        .select("user_id,username,display_name,bio")
        .single();
      if (error) {
        console.error("Could not save LOOMA profile", error);
        return NextResponse.json({ error: "Could not save profile; the username may already be in use" }, { status: 409 });
      }
      return NextResponse.json({ profile: data });
    }
    case "preferences": {
      if (typeof body.dark !== "boolean") {
        return NextResponse.json({ error: "Invalid preferences" }, { status: 400 });
      }
      const { error } = await supabase
        .from("looma_user_preferences")
        .upsert({ user_id: user.id, dark_mode: body.dark }, { onConflict: "user_id" });
      if (error) {
        console.error("Could not save LOOMA preferences", error);
        return NextResponse.json({ error: "Could not save preferences" }, { status: 503 });
      }
      return NextResponse.json({ success: true });
    }
    case "createPlaylist": {
      if (!isText(body.name, 120)) {
        return NextResponse.json({ error: "Playlist name is required" }, { status: 400 });
      }
      const { data, error } = await supabase
        .from("looma_playlists")
        .insert({ user_id: user.id, name: body.name.trim() })
        .select("id,name")
        .single();
      if (error) {
        console.error("Could not create LOOMA playlist", error);
        return NextResponse.json({ error: "Could not create playlist" }, { status: 503 });
      }
      return NextResponse.json({ playlist: { ...data, ids: [] } }, { status: 201 });
    }
    case "addPlaylistVideo":
    case "removePlaylistVideo": {
      if (!isText(body.playlistId, 64) || !isText(body.videoId, 512)) {
        return NextResponse.json({ error: "Invalid playlist item" }, { status: 400 });
      }
      const result = body.action === "addPlaylistVideo"
        ? await supabase.from("looma_playlist_videos").upsert({
            user_id: user.id,
            playlist_id: body.playlistId,
            video_id: body.videoId,
          }, { onConflict: "user_id,playlist_id,video_id" })
        : await supabase.from("looma_playlist_videos")
            .delete()
            .eq("user_id", user.id)
            .eq("playlist_id", body.playlistId)
            .eq("video_id", body.videoId);
      if (result.error) {
        console.error("Could not update LOOMA playlist", result.error);
        return NextResponse.json({ error: "Could not update playlist" }, { status: 503 });
      }
      return NextResponse.json({ success: true });
    }
    case "clearHistory": {
      const [historyResult, progressResult, eventsResult] = await Promise.all([
        supabase.from("looma_watch_history").delete().eq("user_id", user.id),
        supabase.from("looma_watch_progress").delete().eq("user_id", user.id),
        supabase.from("looma_video_events").delete().eq("user_id", user.id),
      ]);
      const error = historyResult.error ?? progressResult.error ?? eventsResult.error;
      if (error) {
        console.error("Could not clear LOOMA watch history", error);
        return NextResponse.json({ error: "Could not clear watch history" }, { status: 503 });
      }
      return NextResponse.json({ success: true });
    }
    default:
      return NextResponse.json({ error: "Unsupported account update" }, { status: 400 });
  }
}
