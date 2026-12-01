import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReleaseNotesForNextUpload } from "@/lib/utils/release-notes";
import type {
  DesignFrameRecord,
  DesignVersionRecord,
  PinCommentRecord,
  PinRecord,
  ReviewActor,
} from "@/lib/domain/types";

// ---------- Fake Supabase Realtime channel that captures handlers ----------
const channelMock = vi.hoisted(() => {
  const handlers: Record<string, () => void> = {};
  let subscribeCb: ((status: string) => void) | null = null;
  const channel = {
    on: (type: string, filter: { event: string }, cb: () => void) => {
      handlers[`${type}:${filter.event}`] = cb;
      return channel;
    },
    subscribe: (cb: (status: string) => void) => {
      subscribeCb = cb;
      return channel;
    },
    track: vi.fn(async () => undefined),
    presenceState: () => ({}),
  };
  return {
    handlers,
    channel,
    emitStatus: (s: string) => subscribeCb?.(s),
    reset: () => {
      for (const k of Object.keys(handlers)) delete handlers[k];
      subscribeCb = null;
    },
  };
});

vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => ({
    channel: () => channelMock.channel,
    removeChannel: vi.fn(),
  }),
}));

import { useReviewRealtime } from "@/lib/supabase/use-review-realtime";

/** The hook loads the Supabase SDK lazily; let that import settle before driving the channel. */
const flushLazySdk = () =>
  act(async () => {
    await vi.dynamicImportSettled();
  });

// ---------- Fixtures ----------
function version(id: string, n: number): DesignVersionRecord {
  return {
    id,
    project_id: "p1",
    version_number: n,
    round_number: n - 1,
    label: `v${n}`,
    notes: "",
    status: "in_review",
    approved_by_name: null,
    approved_at: null,
    approval_statement: null,
    approval_method: null,
    approval_source: null,
    approval_note: null,
    created_at: "2026-11-27T00:00:00Z",
  } as DesignVersionRecord;
}

function frame(id: string, versionId: string): DesignFrameRecord {
  return {
    id,
    version_id: versionId,
    project_id: "p1",
    title: id,
    media_type: "image",
    image_path: `p/${id}.png`,
    width_px: 100,
    height_px: 100,
    frame_meta: null,
    sort_order: 0,
  };
}

function pin(
  id: string,
  frameId: string,
  n: number,
  status: PinRecord["status"],
  body: string
): PinRecord {
  const comment = {
    id: `c-${id}`,
    pin_id: id,
    project_id: "p1",
    author_name: "Budi",
    author_role: "client",
    author_session_id: "g1",
    body,
    edited_at: null,
    deleted_at: null,
    created_at: "2026-11-27T00:00:00Z",
  } as PinCommentRecord;
  return {
    id,
    frame_id: frameId,
    project_id: "p1",
    pin_number: n,
    kind: "point",
    category: "copy",
    x_norm: 0.1,
    y_norm: 0.1,
    w_norm: null,
    h_norm: null,
    status,
    scope_status: "in_scope",
    visibility: "public",
    client_meta: null,
    author_name: "Budi",
    author_role: "client",
    author_session_id: "g1",
    submitted_at: "2026-11-27T00:00:00Z",
    created_at: "2026-11-27T00:00:00Z",
    comments: [comment],
  } as PinRecord;
}

describe("buildReleaseNotesForNextUpload", () => {
  it("lists the latest version's RESOLVED pins (regression: notes were always empty)", () => {
    const notes = buildReleaseNotesForNextUpload({
      versions: [version("ver-1", 1), version("ver-2", 2)],
      frames: [frame("f-old", "ver-1"), frame("f-new", "ver-2")],
      pins: [
        pin("p-old", "f-old", 1, "resolved", "Typo lama di v1"),
        pin("p-fixed", "f-new", 2, "resolved", "Judul hero typo"),
        pin("p-open", "f-new", 3, "open", "Masih open"),
      ],
    });
    expect(notes).toContain("#2 Judul hero typo");
    expect(notes).not.toContain("Masih open");
    expect(notes).not.toContain("Typo lama di v1");
  });

  it("returns empty text when there is no version yet", () => {
    expect(buildReleaseNotesForNextUpload({ versions: [], frames: [], pins: [] })).toBe("");
  });
});

describe("useReviewRealtime", () => {
  const actor: ReviewActor = { role: "client", name: "Budi", guestId: "g1" };

  beforeEach(() => {
    vi.useFakeTimers();
    channelMock.reset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("treats broadcasts as refetch signals only, batching bursts into one call", async () => {
    const onSignal = vi.fn();
    renderHook(() => useReviewRealtime({ shareToken: "tok", actor, onSignal }));
    await flushLazySdk();

    // A forged event with a malicious payload: the hook has no way to apply it.
    act(() => {
      channelMock.handlers["broadcast:version_approved"]?.();
      channelMock.handlers["broadcast:pin_deleted"]?.();
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(onSignal).toHaveBeenCalledTimes(1);
    const signals = onSignal.mock.calls[0][0] as Set<string>;
    expect([...signals].sort()).toEqual(["pin_deleted", "version_approved"]);
  });

  it("resyncs after a reconnect and does not resubscribe on every render", async () => {
    const onSignal = vi.fn();
    const { rerender } = renderHook(
      ({ a }) => useReviewRealtime({ shareToken: "tok", actor: a, onSignal: () => onSignal() }),
      { initialProps: { a: actor } }
    );
    await flushLazySdk();
    // New actor object with the same identity + new inline callback: must not resubscribe.
    const handlerBefore = channelMock.handlers["broadcast:pin_created"];
    rerender({ a: { ...actor } });
    expect(channelMock.handlers["broadcast:pin_created"]).toBe(handlerBefore);

    await act(async () => {
      channelMock.emitStatus("SUBSCRIBED");
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(onSignal).not.toHaveBeenCalled(); // first subscribe is not a resync

    await act(async () => {
      channelMock.emitStatus("SUBSCRIBED");
    }); // reconnect
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(onSignal).toHaveBeenCalledTimes(1);
  });
});

describe("useReviewRealtime: connection, presence, cleanup", () => {
  const actor: ReviewActor = { role: "client", name: "Budi", guestId: "g1" };

  beforeEach(() => {
    vi.useFakeTimers();
    channelMock.reset();
    channelMock.channel.presenceState = () => ({});
    channelMock.channel.track.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing without a share token or actor", () => {
    const { result } = renderHook(() =>
      useReviewRealtime({ shareToken: null, actor, onSignal: vi.fn() })
    );
    expect(channelMock.handlers["broadcast:pin_created"]).toBeUndefined();
    expect(result.current.connectionState).toBe("connected");
    renderHook(() => useReviewRealtime({ shareToken: "tok", actor: null, onSignal: vi.fn() }));
    expect(channelMock.handlers["broadcast:pin_created"]).toBeUndefined();
  });

  it("lists who is online from presence and tracks itself after subscribing", async () => {
    channelMock.channel.presenceState = () =>
      ({
        g1: [{ actorName: "Budi", role: "client" }],
        o1: [{ actorName: "Raka", role: "owner" }],
        empty: [],
      }) as never;
    const { result } = renderHook(() =>
      useReviewRealtime({ shareToken: "tok", actor, onSignal: vi.fn() })
    );
    await flushLazySdk();
    act(() => channelMock.handlers["presence:sync"]?.());
    expect(result.current.presenceMembers).toEqual([
      { key: "g1", actorName: "Budi", role: "client" },
      { key: "o1", actorName: "Raka", role: "owner" },
    ]);
    await act(async () => {
      channelMock.emitStatus("SUBSCRIBED");
    });
    expect(channelMock.channel.track).toHaveBeenCalledWith({ actorName: "Budi", role: "client" });
  });

  it("shows reconnecting on channel errors and timeouts", async () => {
    const { result } = renderHook(() =>
      useReviewRealtime({ shareToken: "tok", actor, onSignal: vi.fn() })
    );
    await flushLazySdk();
    await act(async () => {
      channelMock.emitStatus("CHANNEL_ERROR");
    });
    expect(result.current.connectionState).toBe("reconnecting");
    await act(async () => {
      channelMock.emitStatus("SUBSCRIBED");
    });
    expect(result.current.connectionState).toBe("connected");
    await act(async () => {
      channelMock.emitStatus("TIMED_OUT");
    });
    expect(result.current.connectionState).toBe("reconnecting");
    await act(async () => {
      channelMock.emitStatus("CLOSED");
    });
    expect(result.current.connectionState).toBe("reconnecting");
  });

  it("offline → online shows 'restored' then 'connected' and resyncs", async () => {
    const onSignal = vi.fn();
    const { result } = renderHook(() => useReviewRealtime({ shareToken: "tok", actor, onSignal }));
    await flushLazySdk();
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(result.current.connectionState).toBe("offline");
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current.connectionState).toBe("restored");
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.connectionState).toBe("connected");
    expect([...(onSignal.mock.calls[0][0] as Set<string>)]).toEqual(["resync"]);
  });

  it("dropping again within 3 s stays offline (bug fix)", async () => {
    const { result } = renderHook(() =>
      useReviewRealtime({ shareToken: "tok", actor, onSignal: vi.fn() })
    );
    await flushLazySdk();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.connectionState).toBe("offline");
  });

  it("resyncs when the tab becomes visible, not when hidden; cleans up on unmount", async () => {
    const onSignal = vi.fn();
    const { unmount } = renderHook(() => useReviewRealtime({ shareToken: "tok", actor, onSignal }));
    await flushLazySdk();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(onSignal).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    unmount();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(onSignal).not.toHaveBeenCalled(); // pending batch is dropped with the component
  });

  it("does not subscribe when unmounted before the lazily loaded SDK arrives", async () => {
    const { unmount } = renderHook(() =>
      useReviewRealtime({ shareToken: "tok", actor, onSignal: vi.fn() })
    );
    unmount();
    await flushLazySdk();
    expect(channelMock.handlers["broadcast:pin_created"]).toBeUndefined();
  });

  it("uses the owner id as presence key for designers", async () => {
    renderHook(() =>
      useReviewRealtime({
        shareToken: "tok",
        actor: { role: "owner", name: "Raka", ownerId: "o1" },
        onSignal: vi.fn(),
      })
    );
    await flushLazySdk();
    await act(async () => {
      channelMock.emitStatus("SUBSCRIBED");
    });
    expect(channelMock.channel.track).toHaveBeenCalledWith({ actorName: "Raka", role: "owner" });
  });
});
