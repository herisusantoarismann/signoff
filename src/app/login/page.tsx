"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { loadBrowserSupabaseClient } from "@/lib/supabase/client-lazy";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { hasSupabaseAuthCookie } from "@/lib/supabase/auth-cookie";
import { sanitizeNextPath } from "@/lib/security/redirect";
import { InlineError } from "@/components/atoms/InlineError";
import { HeaderLocaleToggle } from "@/components/atoms/HeaderLocaleToggle";
import { useLocale } from "@/components/providers/LocaleProvider";

function LoginFormInner() {
  const router = useRouter();
  const { locale } = useLocale();
  const searchParams = useSearchParams();
  const safeNextPath = sanitizeNextPath(searchParams.get("next"));
  const authErrorParam = searchParams.get("error");

  const [tab, setTab] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    authErrorParam === "link_expired"
      ? "Link verifikasi atau reset password sudah kedaluwarsa. Silakan minta link baru."
      : null
  );
  const [info, setInfo] = useState<string | null>(null);
  const [magicSentTo, setMagicSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const configured = isSupabaseConfigured();

  useEffect(() => {
    // Already signed in? Skip the login form. Without a session cookie there is nothing to
    // check, so the Supabase SDK is not even downloaded until the user submits the form.
    if (!configured || !hasSupabaseAuthCookie(document.cookie)) return;
    let cancelled = false;
    void loadBrowserSupabaseClient()
      .then((supabase) => supabase?.auth.getUser())
      .then((res) => {
        if (!cancelled && res?.data.user) router.replace(safeNextPath);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [configured, router, safeNextPath]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || password.length < 6) {
      setError("Masukkan email valid dan password minimal 6 karakter.");
      return;
    }
    const supabase = await loadBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "Supabase belum dikonfigurasi (.env.local). Gunakan /demo untuk mencoba tanpa login."
      );
      return;
    }

    setBusy(true);
    try {
      if (tab === "signup") {
        const { error: signErr } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            ...(locale !== "id" ? { data: { locale } } : {}),
          },
        });
        if (signErr) {
          setError(
            signErr.message.toLowerCase().includes("already")
              ? "Email ini sudah terdaftar. Silakan masuk."
              : signErr.message
          );
          return;
        }
        setInfo("Akun dibuat. Cek email kamu untuk konfirmasi pendaftaran.");
      } else {
        const { error: inErr } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (inErr) {
          setError("Email atau password tidak sesuai.");
          return;
        }
        router.push(safeNextPath);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMagicLink() {
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Masukkan email terlebih dahulu.");
      return;
    }
    const supabase = await loadBrowserSupabaseClient();
    if (!supabase) {
      setError(
        "Supabase belum dikonfigurasi (.env.local). Gunakan /demo untuk mencoba tanpa login."
      );
      return;
    }
    setBusy(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNextPath)}`,
          ...(locale !== "id" ? { data: { locale } } : {}),
        },
      });
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setMagicSentTo(trimmedEmail);
      setCooldown(60);
    } finally {
      setBusy(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Masukkan email kamu.");
      return;
    }
    const supabase = await loadBrowserSupabaseClient();
    if (!supabase) {
      setError("Supabase belum dikonfigurasi (.env.local).");
      return;
    }
    setBusy(true);
    try {
      await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      setInfo("Jika email terdaftar, link reset password telah dikirim. Cek inbox kamu.");
    } finally {
      setBusy(false);
    }
  }

  if (magicSentTo) {
    return (
      <div className="w-full max-w-md rounded-lg border border-[#C9C9C0] bg-white p-6">
        <img src="/brand/signoff-mark.svg" alt="" className="mb-4 h-7 w-7" />
        <h1 className="text-xl font-bold">Cek email kamu</h1>
        <p className="mt-2 text-sm text-[#52524E]">
          Magic link sudah dikirim ke <span className="font-mono-data">{magicSentTo}</span>. Jika
          link dibuka di HP atau browser lain, proses masuk terjadi di perangkat tersebut.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={cooldown > 0 || busy}
            onClick={handleMagicLink}
            className="min-h-[38px] rounded bg-[#141414] px-4 text-xs font-semibold text-[#F3F3EF] disabled:opacity-45"
          >
            {cooldown > 0 ? `Kirim ulang (${cooldown}s)` : "Kirim ulang"}
          </button>
          <button
            type="button"
            onClick={() => setMagicSentTo(null)}
            className="min-h-[38px] rounded border border-[#C9C9C0] px-4 text-xs font-semibold"
          >
            Salah email?
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-lg border border-[#C9C9C0] bg-white p-6">
      {tab !== "forgot" ? (
        <>
          <div className="mb-5 flex gap-1.5 rounded-md bg-[#F3F3EF] p-1">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError(null);
              }}
              className={`min-h-[36px] flex-1 rounded text-xs font-semibold ${
                tab === "login" ? "bg-[#141414] text-[#F3F3EF]" : "text-[#52524E]"
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("signup");
                setError(null);
              }}
              className={`min-h-[36px] flex-1 rounded text-xs font-semibold ${
                tab === "signup" ? "bg-[#141414] text-[#F3F3EF]" : "text-[#52524E]"
              }`}
            >
              Daftar
            </button>
          </div>

          <h1 className="text-xl font-bold">
            {tab === "signup" ? "Buat akun desainer" : "Masuk ke SignOff"}
          </h1>

          {!configured && (
            <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              Mode lokal: Supabase belum diatur di{" "}
              <span className="font-mono-data">.env.local</span>. Kamu tetap bisa mencoba seluruh
              fitur lewat{" "}
              <Link href="/demo" className="font-bold underline">
                /demo
              </Link>
              .
            </div>
          )}

          {error && <InlineError className="mt-3">{error}</InlineError>}
          {info && (
            <p
              role="status"
              className="mt-3 rounded border border-[#141414] bg-[#F3F3EF] px-3 py-2 text-xs text-[#141414]"
            >
              {info}
            </p>
          )}

          <form onSubmit={handlePasswordAuth} className="mt-4 space-y-3">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@studio.id"
                className="mt-1 min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold">
                Password{" "}
                {tab === "signup" && (
                  <span className="font-normal text-[#52524E]">(min 6 karakter)</span>
                )}
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] w-full rounded bg-[#141414] text-sm font-semibold text-[#F3F3EF] disabled:opacity-50"
            >
              {busy ? "Memproses..." : tab === "signup" ? "Daftar" : "Masuk"}
            </button>
          </form>

          <button
            type="button"
            disabled={busy}
            onClick={handleMagicLink}
            className="mt-2.5 min-h-[40px] w-full rounded border border-[#C9C9C0] bg-white text-xs font-semibold text-[#141414] hover:bg-[#FAFAF8]"
          >
            Kirim magic link (tanpa password)
          </button>

          <div className="mt-4 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setTab("forgot");
                setError(null);
                setInfo(null);
              }}
              className="text-[#52524E] hover:underline"
            >
              Lupa password?
            </button>
            <Link href="/demo" className="font-semibold hover:underline">
              Coba demo interaktif
            </Link>
          </div>
          {tab === "signup" && (
            <p className="mt-3 text-xs text-[#52524E]">
              Dengan mendaftar, kamu menyetujui{" "}
              <Link
                href="/privasi"
                className="font-semibold text-[#141414] underline underline-offset-2"
              >
                kebijakan privasi
              </Link>{" "}
              SignOff.
            </p>
          )}
        </>
      ) : (
        <>
          <h1 className="text-xl font-bold">Reset password</h1>
          <p className="mt-1 text-xs text-[#52524E]">
            Masukkan email untuk menerima link pengaturan ulang password.
          </p>
          {error && <InlineError className="mt-3">{error}</InlineError>}
          {info && (
            <p
              role="status"
              className="mt-3 rounded border border-[#141414] bg-[#F3F3EF] px-3 py-2 text-xs text-[#141414]"
            >
              {info}
            </p>
          )}
          <form onSubmit={handleForgot} className="mt-4 space-y-3">
            <input
              aria-label="Email untuk reset password"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@studio.id"
              className="min-h-[40px] w-full rounded border border-[#C9C9C0] px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] w-full rounded bg-[#141414] text-sm font-semibold text-[#F3F3EF]"
            >
              {busy ? "Mengirim..." : "Kirim link reset"}
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError(null);
              setInfo(null);
            }}
            className="mt-3 w-full text-center text-xs text-[#52524E] hover:underline"
          >
            Kembali ke Masuk
          </button>
        </>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F3F3EF] text-[#141414]">
      <header className="flex items-center justify-between border-b border-[#DFDFD8] bg-white px-4 py-3 sm:px-8">
        <Link href="/">
          <img src="/brand/signoff-lockup-light.svg" alt="SignOff" className="h-6 w-auto" />
        </Link>
        <HeaderLocaleToggle />
      </header>
      <main className="flex flex-1 items-center justify-center p-4">
        <Suspense
          fallback={<div className="h-64 w-full max-w-md animate-pulse rounded-lg bg-white" />}
        >
          <LoginFormInner />
        </Suspense>
      </main>
    </div>
  );
}
