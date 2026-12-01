import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type LoomaNotificationType =
  | "new_follower"
  | "new_comment"
  | "comment_reply"
  | "new_video";

type LoomaNotificationInput = {
  userId: string;
  actorId?: string | null;
  type: LoomaNotificationType;
  title: string;
  body?: string;
  href?: string;
  eventKey?: string | null;
};

export async function createLoomaNotification(input: LoomaNotificationInput) {
  if (!input.userId || input.userId === input.actorId) return;

  try {
    const admin = createAdminClient();
    const { error } = await admin.from("looma_notifications").insert({
      user_id: input.userId,
      actor_id: input.actorId ?? null,
      type: input.type,
      title: input.title.slice(0, 160),
      body: (input.body ?? "").slice(0, 500),
      href: input.href ?? "/",
      event_key: input.eventKey ?? null,
    });

    if (error && error.code !== "23505") {
      console.error("Could not create LOOMA notification", error);
    }
  } catch (error) {
    console.error("Could not create LOOMA notification", error);
  }
}
