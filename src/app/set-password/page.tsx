"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function SetPasswordPage() {
  const router = useRouter();

  const [checking, setChecking] = useState(true);
  const [sessionValid, setSessionValid] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    async function initializeRecoverySession() {
      try {
        // First check whether a session already exists.
        let { data } = await supabase.auth.getSession();

        // Read the password reset URL.
        const url = new URL(window.location.href);
        const code = url.searchParams.get("code");

        // Handle PKCE recovery links.
        if (!data.session && code) {
          const { error } =
            await supabase.auth.exchangeCodeForSession(code);

          if (error) {
            throw error;
          }

          data = (await supabase.auth.getSession()).data;
        }

        // Handle access-token recovery links.
        if (!data.session) {
          const hashParams = new URLSearchParams(
            window.location.hash.replace(/^#/, "")
          );

          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          const recoveryType = hashParams.get("type");

          if (accessToken && refreshToken) {
            if (recoveryType && recoveryType !== "recovery") {
              throw new Error("Invalid password recovery link.");
            }

            const { error } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });

            if (error) {
              throw error;
            }

            data = (await supabase.auth.getSession()).data;
          }
        }

        if (!mounted) return;

        const valid = Boolean(data.session);

        setSessionValid(valid);

        // Remove authentication tokens from the visible URL.
        if (valid) {
          window.history.replaceState(
            {},
            document.title,
            window.location.pathname
          );
        }
      } catch (error) {
        if (!mounted) return;

        setSessionValid(false);

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to verify password reset link."
        );
      } finally {
        if (mounted) {
          setChecking(false);
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;

      if (session?.user) {
        setSessionValid(true);
      }
    });

    initializeRecoverySession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setMessage("");
    setErrorMessage("");

    if (password.length < 8) {
      setErrorMessage(
        "Password must contain at least 8 characters."
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { data: sessionData } =
        await supabase.auth.getSession();

      if (!sessionData.session) {
        setSessionValid(false);

        setErrorMessage(
          "Your password reset session has expired. Please request a new reset link."
        );

        return;
      }

      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      setMessage(
        "Password updated successfully. Redirecting to Login..."
      );

      setPassword("");
      setConfirmPassword("");

      // Sign out after successfully changing the password.
      await supabase.auth.signOut();

      setTimeout(() => {
        router.replace("/login");
        router.refresh();
      }, 2000);
    } catch {
      setErrorMessage(
        "Unable to update password. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#061D42] p-5">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-[#FFA928]" />

          <p className="font-semibold text-white">
            Verifying secure session...
          </p>
        </div>
      </main>
    );
  }

  if (!sessionValid) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#061D42] p-5">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#061D42] text-3xl font-bold text-[#FFA928]">
            T
          </div>

          <h1 className="text-2xl font-bold text-[#061D42]">
            Reset Link Required
          </h1>

          <p className="mt-4 text-sm leading-6 text-gray-600">
            Your password reset session is missing or expired.
            Please request a new reset link using your registered
            email address.
          </p>

          {errorMessage && (
            <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
              {errorMessage}
            </p>
          )}

          <Link
            href="/forgot-password"
            className="mt-6 inline-block rounded-lg bg-[#061D42] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#0b2b5e]"
          >
            Request New Reset Link
          </Link>

          <div>
            <Link
              href="/login"
              className="mt-5 inline-block text-sm font-medium text-gray-500 hover:text-[#061D42]"
            >
              Back to Login
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#061D42] p-5">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#061D42] text-3xl font-bold text-[#FFA928]">
            T
          </div>

          <h1 className="text-2xl font-bold text-[#061D42]">
            Set New Password
          </h1>

          <p className="mt-3 text-sm text-gray-500">
            Create a secure password for your TCSS account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              New Password
            </label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Confirm New Password
            </label>

            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Enter password again"
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-[#FFA928] focus:ring-2 focus:ring-[#FFA928]/20"
            />
          </div>

          {message && (
            <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
              {message}
            </p>
          )}

          {errorMessage && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#061D42] py-3 font-semibold text-white transition hover:bg-[#0b2b5e] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Updating Password..." : "Set Password"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-gray-400">
          © 2026 The Creative Schooling System™
        </p>
      </div>
    </main>
  );
}