
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const callbackUrl = new URL(request.url);
  const { searchParams, origin } = callbackUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");
  const requestedNext = searchParams.get("next") ?? "/";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("LOOMA auth callback could not establish a session", error);
  } else if (tokenHash && (otpType === "signup" || otpType === "email")) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: otpType });
    if (!error && data.session) {
      return NextResponse.redirect(new URL(next, origin));
    }
    console.error("LOOMA email confirmation could not establish a session", error);
  }

  const providerError = searchParams.get("error");
  const errorType = providerError === "access_denied" ? "oauth_cancelled" : "confirmation_failed";
  return NextResponse.redirect(
    new URL(`/auth?error=${errorType}`, origin)
  );
}
