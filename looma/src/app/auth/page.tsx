
"use client";

import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useRouter } from "next/navigation";

function withAuthTimeout<T>(request: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error("Authentication is taking too long. Check your connection and try again.")),
      15000,
    );
    request.then(
      value => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      error => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

const subscribeToSearch = () => () => {};
const getSearch = () => window.location.search;
const getServerSearch = () => "";

export default function AuthPage() {
  const supabase = createClient();
  const router = useRouter();
  const search = useSyncExternalStore(subscribeToSearch, getSearch, getServerSearch);
  const searchParams = new URLSearchParams(search);
  const callbackError = searchParams.get("error");
  const requestedNext = searchParams.get("next") ?? "/";
  const nextPath = requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/";

  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const callbackMessage = callbackError === "confirmation_failed"
    ? "The sign-in link could not be verified. It may have expired or already been used. Request a fresh link and try again."
    : callbackError === "oauth_cancelled"
      ? "Google sign-in was cancelled. You can try again whenever you are ready."
      : "";

  async function handleGoogleSignIn() {
    setLoading(true);
    setMessage("");
    try {
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      callbackUrl.searchParams.set("next", nextPath);
      const redirectTo = callbackUrl.toString();
      const { error } = await withAuthTimeout<Awaited<ReturnType<typeof supabase.auth.signInWithOAuth>>>(supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      }));
      if (error) throw error;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in could not be started.");
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (mode === "signup") {
        const { data, error } = await withAuthTimeout<Awaited<ReturnType<typeof supabase.auth.signUp>>>(supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
          },
        }));

        if (error) throw error;

        if (data.session) {
          router.replace(nextPath);
          router.refresh();
        } else {
          setMessage("Account created! Check your email to confirm your address.");
        }
      } else {
        const { error } = await withAuthTimeout<Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>>(supabase.auth.signInWithPassword({
          email,
          password,
        }));

        if (error) throw error;

        router.replace(nextPath);
        router.refresh();
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#090711] px-5 py-12 text-white">
      <div className="w-full max-w-md">
        <Link href="/" className="text-3xl font-black tracking-tight">
          LOO<span className="text-purple-500">MA</span>
        </Link>

        <div className="mt-10 rounded-3xl border border-white/10 bg-white/[0.04] p-7 shadow-2xl">
          <h1 className="text-3xl font-black">
            {mode === "signup" ? "Join LOOMA" : "Welcome back"}
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            {mode === "signup"
              ? "Create your account and discover something new."
              : "Sign in to continue your journey."}
          </p>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="mt-6 w-full rounded-xl border border-white/15 bg-white/5 py-3 font-bold transition hover:bg-white/10 disabled:opacity-50"
          >
            Continue with Google
          </button>
          <div className="my-5 flex items-center gap-3 text-xs text-gray-500">
            <span className="h-px flex-1 bg-white/10" />
            or use email
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            {mode === "signup" && (
              <div>
                <label className="mb-2 block text-sm font-semibold">
                  Display name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-purple-500"
                  placeholder="Your name"
                />
              </div>
            )}

            <div>
              <label className="mb-2 block text-sm font-semibold">
                Email address
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-purple-500"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">
                Password
              </label>
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 outline-none focus:border-purple-500"
                placeholder="At least 8 characters"
              />
            </div>

            <button
              disabled={loading}
              className="w-full rounded-xl bg-purple-600 py-3 font-bold transition hover:bg-purple-500 disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          {(message || callbackMessage) && (
            <p className="mt-5 rounded-xl bg-white/5 p-3 text-sm text-gray-200">
              {message || callbackMessage}
            </p>
          )}

          <p className="mt-6 text-center text-sm text-gray-400">
            {mode === "signup"
              ? "Already have an account?"
              : "New to LOOMA?"}{" "}
            <button
              onClick={() => {
                setMode(mode === "signup" ? "login" : "signup");
                setMessage("");
              }}
              className="font-bold text-purple-400 hover:text-purple-300"
            >
              {mode === "signup" ? "Sign in" : "Create account"}
            </button>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-gray-500">
          Watch. Create. Discover.
        </p>
      </div>
    </main>
  );
}
