"use client";

import React, { useState } from "react";
import { Bell, BellRing, Mail, Smartphone, X } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";

interface NotificationOptInBarProps {
  shareToken?: string;
  locale?: "id" | "en";
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function detectPushPlatformHint(): "ios_safari_tab" | "whatsapp_webview" | "ready" {
  if (typeof navigator === "undefined" || typeof window === "undefined") return "ready";
  const ua = navigator.userAgent || "";
  if (/WhatsApp/i.test(ua)) return "whatsapp_webview";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  if (isIos && !isStandalone) return "ios_safari_tab";
  return "ready";
}

export function NotificationOptInBar({ shareToken, locale = "id" }: NotificationOptInBarProps) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [emailSaved, setEmailSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isEn = locale === "en";
  const platformHint = detectPushPlatformHint();

  async function enablePush() {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator)
    ) {
      showToast({
        message: isEn
          ? "Browser notifications are not supported on this device. Use email updates below."
          : "Notifikasi browser tidak didukung di perangkat ini. Gunakan opsi email di bawah.",
        tone: "info",
      });
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        showToast({
          message: isEn ? "Notification permission denied." : "Izin notifikasi ditolak browser.",
          tone: "error",
        });
        return;
      }

      const cfgRes = await fetch("/api/notifications/push-subscribe");
      const cfg = (await cfgRes.json().catch(() => ({}))) as { vapidPublicKey?: string | null };
      if (!cfg.vapidPublicKey) {
        showToast({
          message: isEn
            ? "Web Push VAPID key is not configured on this server yet."
            : "VAPID key Web Push belum dikonfigurasi di server.",
          tone: "info",
        });
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey) as BufferSource,
      });

      const res = await fetch("/api/notifications/push-subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), ...(shareToken ? { shareToken } : {}) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast({ message: d.error || "Gagal menyimpan langganan notifikasi.", tone: "error" });
        return;
      }
      setPushSubscribed(true);
      showToast({
        message: isEn
          ? "Device notifications enabled for HP & laptop."
          : "Notifikasi perangkat diaktifkan!",
        tone: "success",
      });
    } catch {
      showToast({ message: "Gagal mengaktifkan notifikasi browser.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function saveEmailOptIn(e: React.FormEvent) {
    e.preventDefault();
    if (!shareToken || !emailInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/review/${shareToken}/notifications/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast({ message: d.error || "Gagal menyimpan email notifikasi.", tone: "error" });
        return;
      }
      setEmailSaved(d.email ?? emailInput.trim());
      setEmailInput("");
      showToast({
        message: isEn ? "Email updates enabled." : "Update via email diaktifkan.",
        tone: "success",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded border px-2.5 text-xs font-semibold transition ${
          pushSubscribed || emailSaved
            ? "border-[#10B981]/60 bg-[#10B981]/10 text-[#10B981]"
            : "border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500"
        }`}
      >
        {pushSubscribed ? (
          <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>
          {pushSubscribed || emailSaved
            ? isEn
              ? "Alerts On"
              : "Notif Aktif"
            : isEn
              ? "Get Notified"
              : "Notif HP/Laptop"}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={isEn ? "Notification preferences" : "Pengaturan notifikasi"}
          className="absolute top-10 right-0 z-50 w-80 rounded-lg border border-slate-700 bg-[#1E293B] p-3.5 text-xs text-slate-100 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold text-[#F3F3EF]">
              {isEn ? "Auto updates on HP & laptop" : "Notifikasi otomatis ke HP & laptop"}
            </p>
            <button
              type="button"
              aria-label={isEn ? "Close" : "Tutup"}
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-300">
            {isEn
              ? "Get notified automatically when new versions arrive or sign-off completes — no manual chat needed."
              : "Langsung dapat kabar saat revisi baru diunggah atau feedback dikirim tanpa perlu chat manual."}
          </p>

          {platformHint === "ios_safari_tab" && (
            <p className="mt-2 flex items-start gap-1.5 rounded bg-amber-950/60 p-2 text-[11px] text-amber-200">
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'iPhone Safari requires Share -> "Add to Home Screen" before enabling Web Push.'
                  : 'Di iPhone Safari, pilih Bagikan -> "Tambah ke Layar Utama" dulu agar Web Push aktif.'}
              </span>
            </p>
          )}

          {platformHint === "whatsapp_webview" && (
            <p className="mt-2 rounded bg-amber-950/60 p-2 text-[11px] text-amber-200">
              {isEn
                ? "Open this link in Chrome/Safari to enable browser push notifications."
                : "Buka link ini di Chrome/Safari biasa untuk mengaktifkan notifikasi browser."}
            </p>
          )}

          <button
            type="button"
            disabled={busy || pushSubscribed}
            onClick={() => void enablePush()}
            className="mt-3 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded bg-[#F3F3EF] px-3 text-xs font-bold text-[#141414] disabled:opacity-55"
          >
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            {pushSubscribed
              ? isEn
                ? "Browser Push Active"
                : "Notif Browser Aktif"
              : isEn
                ? "Enable Browser Push"
                : "Aktifkan Notif Perangkat"}
          </button>

          {shareToken && (
            <form onSubmit={saveEmailOptIn} className="mt-3 border-t border-slate-700 pt-3">
              <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-300">
                <Mail className="h-3 w-3" aria-hidden="true" />
                {isEn ? "Or email updates (no login):" : "Atau kabar via Email (tanpa akun):"}
              </label>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="client@company.com"
                  className="min-h-[34px] flex-1 rounded border border-slate-600 bg-slate-900 px-2.5 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={busy || !emailInput.trim()}
                  className="min-h-[34px] rounded border border-slate-600 bg-slate-800 px-2.5 text-[11px] font-semibold text-white disabled:opacity-45"
                >
                  {isEn ? "Save" : "Simpan"}
                </button>
              </div>
              {emailSaved && (
                <p className="mt-1 text-[11px] text-[#10B981]">
                  {isEn ? `Active: ${emailSaved}` : `Aktif: ${emailSaved}`}
                </p>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
