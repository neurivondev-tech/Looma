import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const [notificationsResult, unreadResult] = await Promise.all([
    supabase
      .from("looma_notifications")
      .select("id,type,title,body,href,is_read,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("looma_notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
  ]);

  if (notificationsResult.error || unreadResult.error) {
    console.error(
      "Could not load LOOMA notifications",
      notificationsResult.error ?? unreadResult.error,
    );
    return NextResponse.json({ error: "Could not load notifications" }, { status: 503 });
  }

  return NextResponse.json({
    notifications: notificationsResult.data ?? [],
    unreadCount: unreadResult.count ?? 0,
  });
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid notification update" }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid notification update" }, { status: 400 });
  }

  let query = supabase
    .from("looma_notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (body.markAll === true) {
    // Mark every unread notification belonging to this account.
  } else if (typeof body.id === "string" && body.id.length > 0 && body.id.length <= 64) {
    query = query.eq("id", body.id);
  } else {
    return NextResponse.json({ error: "A notification ID or markAll is required" }, { status: 400 });
  }

  const { error } = await query;

  if (error) {
    console.error("Could not update LOOMA notification", error);
    return NextResponse.json({ error: "Could not update notification" }, { status: 503 });
  }

  return NextResponse.json({ success: true });
}
