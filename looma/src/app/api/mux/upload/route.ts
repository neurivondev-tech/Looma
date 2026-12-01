import { NextRequest, NextResponse } from "next/server";
import Mux from "@mux/mux-node";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createLoomaNotification } from "@/lib/notifications";

type VideoValue = Record<string, unknown> & {
  id: string;
  thumbnailTime?: number;
  muxUploadId?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds)) return "00:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

export async function POST(request: NextRequest) {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid upload settings" }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid upload settings" }, { status: 400 });
  }

  if (!tokenId || !tokenSecret) {
    return NextResponse.json(
      { error: "Mux credentials are not configured" },
      { status: 500 },
    );
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Sign in to upload a video" }, { status: 401 });
  }

  const videoId = body.videoId;
  const videoQuality = body.videoQuality ?? "basic";
  const normalizeAudio = body.normalizeAudio ?? false;
  if (typeof videoId !== "string" || videoId.length === 0 || videoId.length > 512) {
    return NextResponse.json({ error: "Missing pending video record" }, { status: 400 });
  }
  if (
    videoQuality !== "basic" &&
    videoQuality !== "plus" &&
    videoQuality !== "premium"
  ) {
    return NextResponse.json({ error: "Invalid video quality" }, { status: 400 });
  }
  if (typeof normalizeAudio !== "boolean") {
    return NextResponse.json({ error: "Invalid audio normalization setting" }, { status: 400 });
  }
  try {
    const { data: pendingVideo, error: pendingError } = await supabase
      .from("looma_videos")
      .select("id,value,status")
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .eq("status", "pending")
      .single();
    if (pendingError || !pendingVideo) {
      return NextResponse.json({ error: "Pending video was not found for this account" }, { status: 404 });
    }

    const currentValue = pendingVideo.value as VideoValue;
    if (typeof currentValue.muxUploadId === "string") {
      return NextResponse.json({ error: "Mux upload has already been created for this video" }, { status: 409 });
    }

    const admin = createAdminClient();
    const mux = new Mux({ tokenId, tokenSecret });
    const origin = request.headers.get("origin") || "*";
    const upload = await mux.video.uploads.create({
      cors_origin: origin,
      new_asset_settings: {
        playback_policies: ["public"],
        video_quality: videoQuality,
        normalize_audio: normalizeAudio,
        inputs: [
          {
            generated_subtitles: [
              {
                language_code: "auto",
                name: "LOOMA Captions",
              },
            ],
          },
        ],
      },
      timeout: 3600,
    });

    const { data: savedUpload, error: saveUploadError } = await admin
      .from("looma_videos")
      .update({ value: { ...currentValue, muxUploadId: upload.id } })
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .eq("status", "pending")
      .select("id")
      .single();
    if (saveUploadError || !savedUpload) {
      console.error("Could not save Mux upload ID", saveUploadError);
      return NextResponse.json({ error: "Could not save the Mux upload record" }, { status: 503 });
    }

    const { error: ledgerError } = await admin
      .from("looma_mux_uploads")
      .upsert({
        video_id: videoId,
        uploader_id: user.id,
        mux_upload_id: upload.id,
        status: "uploading",
        updated_at: new Date().toISOString(),
      }, { onConflict: "mux_upload_id" });

    if (ledgerError) {
      console.error("Could not save permanent Mux upload history", ledgerError);
    }

    return NextResponse.json({
      videoId,
      uploadId: upload.id,
      uploadUrl: upload.url,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mux upload creation failed";
    const status = message === "Server-side Supabase service role configuration is missing" ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET(request: NextRequest) {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;
  const videoId = request.nextUrl.searchParams.get("videoId");

  if (!tokenId || !tokenSecret) {
    return NextResponse.json(
      { error: "Mux credentials are not configured" },
      { status: 500 },
    );
  }
  if (!videoId) {
    return NextResponse.json({ error: "Missing video record ID" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Sign in to check upload status" }, { status: 401 });
  }

  try {
    const { data: videoRecord, error: recordError } = await supabase
      .from("looma_videos")
      .select("id,value,status,created_at,published_at,uploader_id")
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .single();
    if (recordError || !videoRecord) {
      return NextResponse.json({ error: "Video record was not found for this account" }, { status: 404 });
    }

    const currentValue = videoRecord.value as VideoValue;
    if (videoRecord.status === "published") {
      return NextResponse.json({
        status: "published",
        video: { ...currentValue, recordId: videoRecord.id, status: videoRecord.status, publishedAt: videoRecord.published_at },
      });
    }
    if (videoRecord.status === "failed") {
      return NextResponse.json({ status: "failed", error: currentValue.failureReason ?? "Mux upload failed" });
    }
    if (!currentValue.muxUploadId) {
      const failureReason = "Mux upload was not initialized. Start a new upload from Creator Studio.";
      const admin = createAdminClient();
      const { error: saveFailureError } = await admin
        .from("looma_videos")
        .update({
          status: "failed",
          value: { ...currentValue, failureReason },
        })
        .eq("id", videoId)
        .eq("uploader_id", user.id)
        .eq("status", "pending");
      if (saveFailureError) {
        console.error("Could not save uninitialized Mux upload status", saveFailureError);
        return NextResponse.json({ error: "Could not save the failed upload status" }, { status: 503 });
      }
      return NextResponse.json({ status: "failed", error: failureReason });
    }

    const mux = new Mux({ tokenId, tokenSecret });
    const upload = await mux.video.uploads.retrieve(currentValue.muxUploadId);

    if (["errored", "cancelled", "timed_out"].includes(upload.status)) {
      const failureReason = upload.error?.message ?? `Mux upload ${upload.status}`;
      const admin = createAdminClient();
      const { error: saveFailureError } = await admin
        .from("looma_videos")
        .update({
          status: "failed",
          value: { ...currentValue, failureReason },
        })
        .eq("id", videoId)
        .eq("uploader_id", user.id)
        .eq("status", "pending");
      if (saveFailureError) {
        console.error("Could not save failed Mux upload status", saveFailureError);
        return NextResponse.json({ error: "Could not save the failed upload status" }, { status: 503 });
      }
      return NextResponse.json({ status: "failed", error: failureReason });
    }

    if (upload.status !== "asset_created" || !upload.asset_id) {
      return NextResponse.json({ status: "pending", muxStatus: upload.status });
    }

    const asset = await mux.video.assets.retrieve(upload.asset_id);
    if (asset.id !== upload.asset_id) {
      return NextResponse.json({ error: "Mux asset verification failed" }, { status: 502 });
    }
    if (asset.status === "errored") {
      const failureReason = "Mux could not process this video asset";
      const admin = createAdminClient();
      const { error: saveFailureError } = await admin
        .from("looma_videos")
        .update({
          status: "failed",
          value: { ...currentValue, failureReason },
        })
        .eq("id", videoId)
        .eq("uploader_id", user.id)
        .eq("status", "pending");
      if (saveFailureError) {
        console.error("Could not save failed Mux asset status", saveFailureError);
        return NextResponse.json({ error: "Could not save the failed upload status" }, { status: 503 });
      }
      return NextResponse.json({ status: "failed", error: failureReason });
    }
    if (asset.status !== "ready") {
      return NextResponse.json({ status: "pending", muxStatus: asset.status });
    }

    const finalizedAsset = await mux.video.assets.update(upload.asset_id, {
      thumbnail_time: currentValue.thumbnailTime ?? 1,
    });
    if (finalizedAsset.id !== upload.asset_id || finalizedAsset.status !== "ready") {
      return NextResponse.json({ status: "pending", muxStatus: finalizedAsset.status });
    }
    const playbackId = finalizedAsset.playback_ids?.find((id) => id.policy === "public")?.id;
    if (!playbackId) {
      return NextResponse.json({ status: "pending", muxStatus: "playback_id_pending" });
    }

    const publishedAt = new Date().toISOString();
    const admin = createAdminClient();

    const { error: ledgerUpdateError } = await admin
      .from("looma_mux_uploads")
      .upsert({
        video_id: videoId,
        uploader_id: user.id,
        mux_upload_id: currentValue.muxUploadId,
        mux_asset_id: finalizedAsset.id,
        playback_id: playbackId,
        status: "ready",
        updated_at: publishedAt,
        last_event_at: publishedAt,
        last_error: null,
      }, { onConflict: "mux_upload_id" });

    if (ledgerUpdateError) {
      console.error("Could not finalize permanent Mux upload history", ledgerUpdateError);
      return NextResponse.json({
        error: "Mux is ready, but LOOMA could not save its permanent upload history. Retry the status check.",
      }, { status: 503 });
    }

    const videoValue: VideoValue = {
      ...currentValue,
      playbackId,
      muxAssetId: finalizedAsset.id,
      duration: formatDuration(finalizedAsset.duration),
    };
    delete videoValue.muxUploadId;
    delete videoValue.failureReason;
    const { data: publishedRecord, error: publishError } = await admin
      .from("looma_videos")
      .update({
        value: videoValue,
        status: "published",
        published_at: publishedAt,
      })
      .eq("id", videoId)
      .eq("uploader_id", user.id)
      .eq("status", "pending")
      .select("id")
      .single();
    if (publishError || !publishedRecord) {
      console.error("Could not publish LOOMA video metadata", publishError);
      return NextResponse.json({ error: "Mux is ready, but LOOMA could not publish the video metadata" }, { status: 503 });
    }

    try {
      const { data: followers, error: followersError } = await admin
        .from("looma_creator_follows")
        .select("user_id")
        .eq("creator_user_id", user.id);

      if (followersError) {
        console.error("Could not load LOOMA video followers for notifications", followersError);
      } else {
        const videoTitle = typeof videoValue.title === "string"
          ? videoValue.title
          : "a new video";
        const creatorName = typeof videoValue.creator === "string"
          ? videoValue.creator
          : "A LOOMA creator";

        await Promise.all((followers ?? []).map((follower) =>
          createLoomaNotification({
            userId: follower.user_id,
            actorId: user.id,
            type: "new_video",
            title: "New video from a creator you follow",
            body: `${creatorName} published “${videoTitle}”.`,
            href: `/?v=${encodeURIComponent(videoId)}`,
            eventKey: `video:${videoId}:published`,
          })
        ));
      }
    } catch (notificationError) {
      console.error("Could not send LOOMA new-video notifications", notificationError);
    }

    return NextResponse.json({
      status: "published",
      video: {
        ...videoValue,
        recordId: videoId,
        status: "published",
        publishedAt,
        mine: true,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mux status lookup failed";
    const status = message === "Server-side Supabase service role configuration is missing" ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
