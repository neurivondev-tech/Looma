import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";


const CREATOR_ID = "97d3ac39-d375-44c3-aaac-2e0e93a993b3";

const assets = [
  {
    assetId: "RmM9Lm01WZME3oX6Wv02379UQDSbCQnY7cXX787mQMF0200",
    playbackId: "h1gLpSWSf3cXhHW3FsVkiIlnxfMJvDd5Cf2Bv800LmV4",
    duration: 31.852333,
    createdAt: 1795693395,
  },
  {
    assetId: "DnqmQ9RvRAW6Q6qptifUP48XpiDfvfcN1TIM8cVX02YY",
    playbackId: "y6YalDSC02YqKRZAGft69Ml5uQuRPzTdb22Js4I1zNYE",
    duration: 216.035667,
    createdAt: 1795693076,
  },
  {
    assetId: "drUEzgeJ1rGkCrsTs9lcfGqOZKoxF2VNhnHP00umeCFE",
    playbackId: "gYbqxokJioN6BZV7wWYCW6vZHiFVKu6HaQLPEYnLezs",
    duration: 259.3,
    createdAt: 1795691936,
  },
  {
    assetId: "pNXXtunWEUdfunbbdyMrGRycH6kbkTFb02xtFPaQ8hLc",
    playbackId: "gul7xEs3Pqcn010200DKrsCluEqdPa3yEJucoApzm5akng",
    duration: 259.3,
    createdAt: 1795615857,
  },
  {
    assetId: "34JL01hOumqsOrah2BXjmdoGOdT022Nw8oa6IgNixMKxo",
    playbackId: "zOHNmgb2tQhbYky8GccQMnHH7T3th01yB01LTm602MNFBE",
    duration: 259.3,
    createdAt: 1795607624,
  },
  {
    assetId: "15gmqrvpEg00uvk00RaTdZpH7Zb5s1501KnXkqsThKLCbU",
    playbackId: "CCUedLBTmYxqKjVA0273ZaiKc5VgJD35rmzArTR6IwxE",
    duration: 259.3,
    createdAt: 1795607580,
  },
  {
    assetId: "nzlTaGkjgdpwAMwZZyMkVJ027zAreYNimGOffis02bOJI",
    playbackId: "U3uI4X851pkuWixx00PSKyNy01XxlcKaQHBJ3iPEfuW00U",
    duration: 259.3,
    createdAt: 1795607142,
  },
  {
    assetId: "pIDakkOGcC9L7b5yFi1NmkqrxbgpZ2HB9T6IA3ZlFBM",
    playbackId: "Pc01UpZV1qMxhBm02HDizW49015GtUbxi401OLh01EqfIcxk",
    duration: 259.3,
    createdAt: 1795606711,
  },
  {
    assetId: "PMRc02xFEKoM800QTuboxuRVjqhCd006tP1WQoESz2PNOA",
    playbackId: "SqNiEKI9N01Y1cXldCbLUKKPjcw00XfgpBnV8y2Q8n01Ic",
    duration: 259.3,
    createdAt: 1795527598,
  },
];

function formatDuration(seconds: number) {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "Sign in to your LOOMA creator account first." },
      { status: 401 },
    );
  }

  if (user.id !== CREATOR_ID) {
    return NextResponse.json(
      { error: "This recovery is restricted to the original creator account." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid confirmation." }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("confirm" in body) ||
    body.confirm !== "RESTORE_MY_NINE_MUX_VIDEOS"
  ) {
    return NextResponse.json(
      { error: "Recovery confirmation did not match." },
      { status: 400 },
    );
  }

  try {
    const { data: profile, error: profileError } = await supabase
      .from("looma_profiles")
      .select("username,display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      console.error("Recovery could not load creator profile", profileError);
      return NextResponse.json(
        { error: "Could not load your LOOMA creator profile." },
        { status: 503 },
      );
    }

    const admin = createAdminClient();
    const ids = assets.map((asset) => `mux_recovered_${asset.assetId}`);

    const { data: existing, error: existingError } = await admin
      .from("looma_videos")
      .select("id")
      .in("id", ids);

    if (existingError) {
      console.error("Recovery duplicate check failed", existingError);
      return NextResponse.json(
        { error: "Could not check existing video records." },
        { status: 503 },
      );
    }

    const existingIds = new Set((existing ?? []).map((row) => row.id));

    const rows = assets
      .filter((asset) => !existingIds.has(`mux_recovered_${asset.assetId}`))
      .map((asset, index) => {
        const id = `mux_recovered_${asset.assetId}`;
        const timestamp = new Date(asset.createdAt * 1000).toISOString();

        const value = {
          id,
          title: `Recovered Video ${index + 1}`,
          creator: profile.display_name,
          handle: `@${profile.username}`,
          category: "Recovered",
          views: 0,
          likes: 0,
          duration: formatDuration(asset.duration),
          gradient: "from-violet-700 via-indigo-700 to-slate-950",
          desc: "Video recovered from your original Mux library. Update this description in Creator Studio.",
          mine: true,
          playbackId: asset.playbackId,
          muxAssetId: asset.assetId,
          thumbnailUrl: null,
          thumbnailTime: 1,
        };

        return {
          id,
          value,
          uploader_id: user.id,
          status: "published" as const,
          created_at: timestamp,
          published_at: timestamp,
        };
      });

    let restored = 0;

    if (rows.length > 0) {
      const { data: inserted, error: insertError } = await admin
        .from("looma_videos")
        .insert(rows)
        .select("id");

      if (insertError) {
        console.error("Mux video recovery insert failed", insertError);
        return NextResponse.json(
          { error: "Recovery could not save the video records. You can safely retry." },
          { status: 503 },
        );
      }

      restored = inserted?.length ?? 0;
    }

    // Register every recovered asset, including records from an earlier
    // partial attempt, so retries can safely repair missing tracking rows.
    const ledgerRows = assets.map((asset) => ({
      video_id: `mux_recovered_${asset.assetId}`,
      uploader_id: user.id,
      mux_asset_id: asset.assetId,
      playback_id: asset.playbackId,
      status: "recovered" as const,
      updated_at: new Date().toISOString(),
      last_event_at: new Date().toISOString(),
    }));

    const { error: ledgerError } = await admin
      .from("looma_mux_uploads")
      .upsert(ledgerRows, { onConflict: "mux_asset_id" });

    if (ledgerError) {
      console.error("Mux recovery tracking registration failed", ledgerError);
      return NextResponse.json(
        {
          error: "Video records were saved, but tracking registration needs a retry. No Mux assets were changed.",
          restored,
        },
        { status: 503 },
      );
    }

    return NextResponse.json({
      success: true,
      restored,
      skipped: assets.length - restored,
      tracked: ledgerRows.length,
      message: "Mux video recovery and tracking registration completed.",
    });
  } catch (error) {
    console.error("Mux video recovery failed", error);
    return NextResponse.json(
      { error: "Unexpected recovery error. No existing Mux assets were changed." },
      { status: 500 },
    );
  }
}
