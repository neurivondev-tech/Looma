import { connection, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  await connection();

  try {
    // Verify the creator's session first.
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Sign in to view your subscribers" },
        { status: 401 }
      );
    }

    // Validate pagination.
    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") ?? "1");
    const limit = Number(url.searchParams.get("limit") ?? "20");

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    ) {
      return NextResponse.json(
        { error: "Invalid page or limit" },
        { status: 400 }
      );
    }

    // Only retrieve follows belonging to this authenticated creator.
    const admin = createAdminClient();
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data: follows, error: followsError, count } = await admin
      .from("looma_creator_follows")
      .select("user_id, created_at", { count: "exact" })
      .eq("creator_user_id", user.id)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (followsError) {
      console.error("Could not load LOOMA subscribers", followsError);
      return NextResponse.json(
        { error: "Could not load subscribers" },
        { status: 503 }
      );
    }

    const followerIds = (follows ?? []).map((follow) => follow.user_id);

    if (followerIds.length === 0) {
      return NextResponse.json({
        subscribers: [],
        total: count ?? 0,
        page,
        limit,
      });
    }

    // Return only public profile fields.
    const { data: profiles, error: profilesError } = await admin
      .from("looma_profiles")
      .select("user_id, username, display_name, bio")
      .in("user_id", followerIds);

    if (profilesError) {
      console.error("Could not load LOOMA subscriber profiles", profilesError);
      return NextResponse.json(
        { error: "Could not load subscriber profiles" },
        { status: 503 }
      );
    }

    const profileMap = new Map(
      (profiles ?? []).map((profile) => [profile.user_id, profile])
    );

    const subscribers = (follows ?? []).map((follow) => ({
      userId: follow.user_id,
      followedAt: follow.created_at,
      profile: profileMap.get(follow.user_id) ?? null,
    }));

    return NextResponse.json({
      subscribers,
      total: count ?? 0,
      page,
      limit,
    });
  } catch (error) {
    console.error("LOOMA subscriber API error", error);
    return NextResponse.json(
      { error: "Subscriber service is temporarily unavailable" },
      { status: 503 }
    );
  }
}
