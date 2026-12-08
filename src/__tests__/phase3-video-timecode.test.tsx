import React from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { formatTimecode } from "@/lib/canvas/timecode";
import { sniffVideoMime, validatePlannedUploads } from "@/lib/upload/design-upload";
import { DesignCanvas } from "@/components/organisms/DesignCanvas";
import { ThreadSidebar } from "@/components/organisms/ThreadSidebar";
import type { DesignFrameRecord, PinRecord } from "@/lib/domain/types";

describe("Phase 3.5 HTML5 Video Timecode Pinning", () => {
  it("formats timecodes accurately and sniffs MP4/WebM magic bytes", () => {
    expect(formatTimecode(0)).toBe("0:00");
    expect(formatTimecode(14500)).toBe("0:14");
    expect(formatTimecode(75000)).toBe("1:15");
    expect(formatTimecode(3661000)).toBe("1:01:01");
    expect(formatTimecode(null)).toBe("0:00");

    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f]);
    expect(sniffVideoMime(mp4)).toBe("video/mp4");
    expect(sniffVideoMime(webm)).toBe("video/webm");
    expect(sniffVideoMime(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(validatePlannedUploads([{ type: "video/mp4", size: 5_000_000 }])).toBeNull();
  });

  it("DesignCanvas renders video stage, captures currentTime on pin placement, and ThreadSidebar renders @ timecode", async () => {
    const videoFrame: DesignFrameRecord = {
      id: "vf-1",
      version_id: "v1",
      project_id: "p1",
      title: "Motion Intro",
      media_type: "video",
      image_path: "/demo/intro.mp4",
      width_px: 1280,
      height_px: 720,
      frame_meta: { durationMs: 22000 },
      sort_order: 0,
    };

    const existingVideoPin: PinRecord = {
      id: "pin-v1",
      frame_id: "vf-1",
      project_id: "p1",
      pin_number: 1,
      kind: "point",
      category: "visual",
      x_norm: 0.5,
      y_norm: 0.5,
      w_norm: null,
      h_norm: null,
      timestamp_ms: 14000,
      status: "open",
      scope_status: "in_scope",
      visibility: "public",
      client_meta: null,
      author_name: "Budi",
      author_role: "client",
      author_session_id: "g-1",
      submitted_at: "2026-12-08T00:00:00Z",
      created_at: "2026-12-08T00:00:00Z",
      comments: [
        {
          id: "c-1",
          pin_id: "pin-v1",
          project_id: "p1",
          author_name: "Budi",
          author_role: "client",
          author_session_id: "g-1",
          body: "Logo pop-in di detik 14 terlalu cepat",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-12-08T00:00:00Z",
        },
      ],
    };

    const onCreatePin = vi.fn(async () => {});
    const { rerender } = render(
      <DesignCanvas
        frame={videoFrame}
        pins={[existingVideoPin]}
        selectedPinId={null}
        locked={false}
        tool="pin"
        onToolChange={vi.fn()}
        hideResolved={false}
        onToggleHideResolved={vi.fn()}
        peekPreviousPins={false}
        canPeekPrevious={false}
        onTogglePeekPrevious={vi.fn()}
        onSelectPin={vi.fn()}
        onCreatePin={onCreatePin}
      />
    );

    const videoEl = document.querySelector("video") as HTMLVideoElement;
    expect(videoEl).toBeInTheDocument();

    // Stub loaded metadata + current playback position at 12.4s
    Object.defineProperty(videoEl, "currentTime", {
      value: 12.4,
      writable: true,
      configurable: true,
    });
    videoEl.pause = vi.fn();
    fireEvent.loadedMetadata(videoEl);

    const surface = screen.getByTestId("canvas-surface");
    surface.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 450, right: 800, bottom: 450 }) as DOMRect;

    fireEvent.pointerDown(surface, { clientX: 400, clientY: 225 });
    fireEvent.pointerUp(surface, { clientX: 400, clientY: 225 });

    expect(videoEl.pause).toHaveBeenCalled();
    expect(screen.getByText("@ 0:12")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Tulis revisi spesifik/), {
      target: { value: "Transition fade-in halus" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    });
    expect(onCreatePin).toHaveBeenCalledWith(
      expect.objectContaining({ timestampMs: 12400, body: "Transition fade-in halus" })
    );

    // Selecting an existing pin seeks the video element cleanly
    rerender(
      <DesignCanvas
        frame={videoFrame}
        pins={[existingVideoPin]}
        selectedPinId="pin-v1"
        locked={false}
        tool="pin"
        onToolChange={vi.fn()}
        hideResolved={false}
        onToggleHideResolved={vi.fn()}
        peekPreviousPins={false}
        canPeekPrevious={false}
        onTogglePeekPrevious={vi.fn()}
        onSelectPin={vi.fn()}
        onCreatePin={onCreatePin}
      />
    );
    expect(videoEl.currentTime).toBe(14);

    // ThreadSidebar renders clickable timecode pill
    render(
      <ThreadSidebar
        pins={[existingVideoPin]}
        activities={[]}
        versionNotes=""
        versionLabel="v1"
        actorRole="owner"
        locked={false}
        selectedPinId="pin-v1"
        onSelectPin={vi.fn()}
        onCopyPinLink={vi.fn()}
        onChangePinStatus={vi.fn()}
        onDeletePin={vi.fn()}
        onAddReply={vi.fn()}
        onEditComment={vi.fn()}
        onDeleteComment={vi.fn()}
        draftCount={0}
        submittingDrafts={false}
        onSubmitDrafts={vi.fn()}
        mobileSheetOpen={true}
        onToggleMobileSheet={vi.fn()}
      />
    );
    expect(screen.getByText("@ 0:14")).toBeInTheDocument();
  });
});
