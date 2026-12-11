"use client";

import { useEffect, useRef, useState } from "react";
import { loadBrowserSupabaseClient, type BrowserSupabaseClient } from "@/lib/supabase/client-lazy";
import type { ConnectionState } from "@/components/atoms/ConnectionBanner";
import type { PresenceMember } from "@/components/atoms/PresenceAvatars";
import type { ReviewActor } from "@/lib/domain/types";

/** Broadcast events the server sends after a commit (see src/lib/supabase/broadcast.ts). */
export const REVIEW_SIGNAL_EVENTS = [
  "pin_created",
  "pin_updated",
  "pin_deleted",
  "comment_created",
  "comment_updated",
  "version_created",
  "version_approved",
  "version_updated",
  "frames_updated",
  "project_archived",
  "change_order_updated",
  "invoice_updated",
] as const;

/** A signal that local state may be stale. `resync` = reconnect, back online, or tab visible again. */
export type ReviewSignal = (typeof REVIEW_SIGNAL_EVENTS)[number] | "resync";

const DEBOUNCE_MS = 400;

/**
 * Subscribes to `review:${shareToken}` for Presence and change signals.
 *
 * Broadcast payloads are NEVER applied to state: the channel is public, so anyone holding the
 * share token could send a forged event. Every event only triggers `onSignal`, and the page
 * refetches the authoritative bundle from the API. A forged event can at most cause a refetch.
 */
export function useReviewRealtime(params: {
  shareToken: string | null;
  actor: ReviewActor | null;
  onSignal: (signals: Set<ReviewSignal>) => void | Promise<void>;
}) {
  const { shareToken, actor, onSignal } = params;
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const [connectionState, setConnectionState] = useState<ConnectionState>("connected");

  // Refs keep the subscription stable across renders (inline callbacks and fresh actor objects).
  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;
  const actorRef = useRef(actor);
  actorRef.current = actor;

  const pendingRef = useRef<Set<ReviewSignal>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const presenceKey = actor ? actor.ownerId || actor.guestId || actor.name : null;

  useEffect(() => {
    if (!shareToken || !presenceKey) return;

    const schedule = (signal: ReviewSignal) => {
      pendingRef.current.add(signal);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const batch = pendingRef.current;
        pendingRef.current = new Set();
        void onSignalRef.current(batch);
      }, DEBOUNCE_MS);
    };

    // "Tersambung lagi" shows briefly after reconnecting. Cancel that if the connection drops
    // again meanwhile, otherwise the banner would claim "connected" while offline.
    let restoredTimer: ReturnType<typeof setTimeout> | null = null;
    const clearRestored = () => {
      if (restoredTimer) clearTimeout(restoredTimer);
      restoredTimer = null;
    };
    const onOffline = () => {
      clearRestored();
      setConnectionState("offline");
    };
    const onOnline = () => {
      clearRestored();
      setConnectionState("restored");
      restoredTimer = setTimeout(() => setConnectionState("connected"), 3000);
      schedule("resync");
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule("resync");
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);

    let removeChannel: (() => void) | null = null;
    let disposed = false;

    // The SDK loads after the page is on screen; realtime is an enhancement on top of it.
    const connect = (supabase: BrowserSupabaseClient) => {
      const channel = supabase.channel(`review:${shareToken}`, {
        config: { presence: { key: presenceKey } },
      });

      channel.on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ actorName: string; role: "owner" | "client" }>();
        const list: PresenceMember[] = [];
        for (const [key, metas] of Object.entries(state)) {
          const first = metas[0];
          if (first) list.push({ key, actorName: first.actorName, role: first.role });
        }
        setPresenceMembers(list);
      });

      for (const event of REVIEW_SIGNAL_EVENTS) {
        channel.on("broadcast", { event }, () => schedule(event));
      }

      let subscribedOnce = false;
      channel.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setConnectionState("connected");
          // Events sent while we were disconnected are lost: resync after every reconnect.
          if (subscribedOnce) schedule("resync");
          subscribedOnce = true;
          const current = actorRef.current;
          if (current) {
            await channel.track({ actorName: current.name, role: current.role });
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConnectionState("reconnecting");
        }
      });

      removeChannel = () => {
        void supabase.removeChannel(channel);
      };
    };

    void loadBrowserSupabaseClient()
      .then((supabase) => {
        if (supabase && !disposed) connect(supabase);
      })
      .catch(() => setConnectionState("reconnecting"));

    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      disposed = true;
      clearRestored();
      if (timerRef.current) clearTimeout(timerRef.current);
      removeChannel?.();
    };
  }, [shareToken, presenceKey]);

  return { presenceMembers, connectionState };
}
