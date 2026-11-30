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

function pin(id: string, frameId: string, n: number, status: PinRecord["status"], body: string): PinRecord {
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
    // New actor object with the same identity + new inline callback: must not resubscribe.
    const handlerBefore = channelMock.handlers["broadcast:pin_created"];
    rerender({ a: { ...actor } });
    expect(channelMock.handlers["broadcast:pin_created"]).toBe(handlerBefore);

    act(() => channelMock.emitStatus("SUBSCRIBED"));
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(onSignal).not.toHaveBeenCalled(); // first subscribe is not a resync

    act(() => channelMock.emitStatus("SUBSCRIBED")); // reconnect
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(onSignal).toHaveBeenCalledTimes(1);
  });
});
