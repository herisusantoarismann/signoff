"use client";

import React from "react";
import { Wifi, WifiOff } from "lucide-react";

export type ConnectionState = "connected" | "reconnecting" | "offline" | "restored";

export function ConnectionBanner({ state }: { state: ConnectionState }) {
  if (state === "connected") return null;

  const isOffline = state === "offline";
  const isRestored = state === "restored";

  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-2 border-b px-3 py-1.5 text-xs font-medium ${
        isOffline
          ? "border-[#141414] bg-[#F3F3EF] text-[#141414]"
          : "border-white/10 bg-[#141414] text-[#F3F3EF]"
      }`}
    >
      {isOffline ? (
        <WifiOff className="h-3.5 w-3.5" />
      ) : (
        <Wifi className="h-3.5 w-3.5" />
      )}
      <span>
        {isRestored
          ? "Tersambung lagi"
          : isOffline
          ? "Kamu sedang offline, perubahan belum terkirim"
          : "Menyambung ulang..."}
      </span>
    </div>
  );
}
