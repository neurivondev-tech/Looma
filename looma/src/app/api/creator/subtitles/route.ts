import { NextRequest, NextResponse } from "next/server";
import Mux from "@mux/mux-node";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "looma-subtitles";
const MAX_FILE_SIZE = 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function getMuxClient() {
  const tokenId = process.env.MUX_TOKEN_ID;
  const tokenSecret = process.env.MUX_TOKEN_SECRET;

  if (!tokenId || !tokenSecret) {
    throw new Error("Mux credentials are not configured");
  }

  return new Mux({ tokenId, tokenSecret });
}

async function getOwnedVideo(recordId: string, userId: string) {
  const supabase = await createClient();

  const { data: video, error } = await supabase
    .from("looma_videos")
    .select("id,value,status")
    .eq("id", recordId)
    .eq("uploader_id", userId)
    .eq("status", "published")
    .maybeSingle();

  if (error || !video || !isRecord(video.value)) {
    return null;
  }

  const muxAssetId = video.value.muxAssetId;

  if (typeof muxAssetId !== "string" || !muxAssetId.trim()) {
    return null;
  }

  return { video, muxAssetId };
}

function validRecordId(value: string | null): value is string {
  return Boolean(value && value.trim().length > 0 && value.length <= 128);
}

function safeTrack(track: {
  id?: string;
  name?: string;
  language_code?: string;
  status?: string;
  text_source?: string;
}) {
  return {
    id: track.id ?? "",
    name: track.name ?? "Unnamed subtitle",
    languageCode: track.language_code ?? "",
    status: track.status ?? "unknown",
    source: track.text_source ?? "unknown",
  };
}

export async function GET(request: NextRequest) {
  const recordId = request.nextUrl.searchParams.get("recordId");

  if (!validRecordId(recordId)) {
    return jsonError("A valid video record ID is required", 400);
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonError("Sign in to manage subtitles", 401);
  }

  const owned = await getOwnedVideo(recordId, user.id);

  if (!owned) {
    return jsonError("Published video not found for this account", 404);
  }

  try {
    const mux = getMuxClient();
    const asset = await mux.video.assets.retrieve(owned.muxAssetId);

    const tracks = (asset.tracks ?? [])
      .filter((track) =>
        track.type === "text" &&
        track.text_type === "subtitles" &&
        track.status !== "deleted"
      )
      .map(safeTrack);

    return NextResponse.json({
      assetStatus: asset.status ?? "unknown",
      tracks,
    });
  } catch (error) {
    console.error("LOOMA subtitle track lookup failed", error);
    return jsonError("Could not retrieve subtitle tracks from Mux", 502);
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonError("Sign in to upload subtitles", 401);
  }

  let form: FormData;

  try {
    form = await request.formData();
  } catch {
    return jsonError("Invalid subtitle upload form", 400);
  }

  const recordId = form.get("recordId");
  const languageInput = form.get("languageCode");
  const nameInput = form.get("name");
  const file = form.get("file");

  if (
    typeof recordId !== "string" ||
    !validRecordId(recordId) ||
    typeof languageInput !== "string" ||
    typeof nameInput !== "string" ||
    !(file instanceof File)
  ) {
    return jsonError("Video, language, name, and subtitle file are required", 400);
  }

  const languageCode = languageInput.trim();
  const name = nameInput.trim();

  let canonicalLanguage: string;

  try {
    canonicalLanguage = Intl.getCanonicalLocales(languageCode)[0] ?? "";
  } catch {
    return jsonError("Enter a valid language code, such as en or en-US", 400);
  }

  if (!canonicalLanguage || canonicalLanguage.length > 35) {
    return jsonError("Enter a valid language code, such as en or en-US", 400);
  }

  if (name.length < 1 || name.length > 80) {
    return jsonError("Subtitle name must be between 1 and 80 characters", 400);
  }

  if (file.size < 1 || file.size > MAX_FILE_SIZE) {
    return jsonError("Subtitle files must be smaller than 1 MB", 400);
  }

  const extension = file.name.toLowerCase().endsWith(".vtt")
    ? "vtt"
    : file.name.toLowerCase().endsWith(".srt")
      ? "srt"
      : null;

  if (!extension) {
    return jsonError("Only .srt and .vtt subtitle files are supported", 400);
  }

  let subtitleText: string;

  try {
    subtitleText = new TextDecoder("utf-8", { fatal: true })
      .decode(await file.arrayBuffer())
      .replace(/^\uFEFF/, "")
      .trim();
  } catch {
    return jsonError("Subtitle file must contain valid UTF-8 text", 400);
  }

  if (!subtitleText || subtitleText.includes("\0") || !subtitleText.includes("-->")) {
    return jsonError("The subtitle file does not contain valid caption timings", 400);
  }

  if (extension === "vtt" && !/^WEBVTT(?:\s|$)/.test(subtitleText)) {
    return jsonError("The VTT file must begin with WEBVTT", 400);
  }

  if (
    extension === "srt" &&
    !/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(subtitleText)
  ) {
    return jsonError("The SRT file does not contain valid subtitle timestamps", 400);
  }

  const owned = await getOwnedVideo(recordId, user.id);

  if (!owned) {
    return jsonError("Published video not found for this account", 404);
  }

  try {
    const mux = getMuxClient();
    const asset = await mux.video.assets.retrieve(owned.muxAssetId);

    if (asset.status !== "ready") {
      return jsonError("Wait until the video has finished processing before adding subtitles", 409);
    }

    const admin = createAdminClient();
    const path = `${user.id}/${recordId}/${crypto.randomUUID()}.${extension}`;
    const contentType = extension === "vtt" ? "text/vtt" : "application/x-subrip";
    const bytes = new TextEncoder().encode(subtitleText);

    const { error: uploadError } = await admin.storage
      .from(BUCKET)
      .upload(path, bytes, {
        contentType,
        upsert: false,
      });

    if (uploadError) {
      console.error("LOOMA subtitle storage upload failed", uploadError);
      return jsonError("Could not store the subtitle file", 503);
    }

    const { data: signed, error: signedError } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(path, 3600);

    if (signedError || !signed?.signedUrl) {
      console.error("LOOMA subtitle signed URL creation failed", signedError);
      return jsonError("Could not prepare the subtitle file for Mux", 503);
    }

    const track = await mux.video.assets.createTrack(owned.muxAssetId, {
      type: "text",
      text_type: "subtitles",
      language_code: canonicalLanguage,
      name,
      closed_captions: false,
      url: signed.signedUrl,
    });

    return NextResponse.json({
      message: "Subtitle track submitted to Mux",
      track: safeTrack(track),
    }, { status: 201 });
  } catch (error) {
    console.error("LOOMA subtitle upload failed", error);
    return jsonError("Mux could not attach this subtitle track", 502);
  }
}
