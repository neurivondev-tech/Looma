import "server-only";

import { SignJWT } from "jose";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type EngineVideoRecord = {
  recordId: string;
  engineVideoId: string;
  ownerId: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isEngineRecordId(value: string): boolean {
  return /^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function getEngineBaseUrl(): URL {
  const configured = process.env.LOOMA_ENGINE_URL?.trim();

  if (!configured) {
    throw new Error("LOOMA_ENGINE_URL is not configured");
  }

  const url = new URL(configured);

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid LOOMA_ENGINE_URL configuration");
  }

  return url;
}

export async function getPublishedEngineVideo(
  recordId: string,
): Promise<EngineVideoRecord | null> {
  if (!isEngineRecordId(recordId)) return null;

  const admin = createAdminClient();

  const { data, error } = await admin
    .from("looma_videos")
    .select("id,value,uploader_id")
    .eq("id", recordId)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    throw new Error("Could not verify the published LOOMA video");
  }

  if (
    !data ||
    !isRecord(data.value) ||
    data.value.provider !== "looma-engine" ||
    typeof data.uploader_id !== "string" ||
    !UUID_PATTERN.test(data.uploader_id) ||
    typeof data.value.engineVideoId !== "string" ||
    !UUID_PATTERN.test(data.value.engineVideoId)
  ) {
    return null;
  }

  return {
    recordId: data.id,
    engineVideoId: data.value.engineVideoId,
    ownerId: data.uploader_id,
  };
}

export async function createEnginePlaybackAssertion(
  video: EngineVideoRecord,
): Promise<string> {
  const secret = process.env.LOOMA_ENGINE_INTERNAL_AUTH_SECRET;

  if (!secret || new TextEncoder().encode(secret).byteLength < 32) {
    throw new Error("LOOMA engine internal authorization is not configured");
  }

  return new SignJWT({ videoId: video.engineVideoId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("looma-web")
    .setAudience("looma-video-engine-internal")
    .setSubject(video.ownerId)
    .setIssuedAt()
    .setExpirationTime("45s")
    .sign(new TextEncoder().encode(secret));
}
