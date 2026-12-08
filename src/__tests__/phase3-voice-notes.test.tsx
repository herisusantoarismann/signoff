import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThreadSidebar } from "@/components/organisms/ThreadSidebar";
import { VoiceRecorderButton } from "@/components/molecules/VoiceRecorderButton";
import { sniffAudioMime, normalizeAudioMime, audioPath } from "@/lib/upload/design-upload";
import { createInitialDemoBundle, demoAddReply } from "@/lib/demo/demo-store";
import type { PinRecord } from "@/lib/domain/types";

describe("Phase 3.6 Voice-Note Comments", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("validates audio magic bytes, mime normalization, and scoped storage paths", () => {
    expect(normalizeAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(sniffAudioMime(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01]))).toBe("audio/webm");
    expect(sniffAudioMime(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00]))).toBe("audio/ogg");
    expect(
      sniffAudioMime(
        new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20])
      )
    ).toBe("audio/mp4");
    expect(sniffAudioMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(audioPath("proj-1", "c-1", "webm")).toBe("projects/proj-1/audio/c-1.webm");
  });

  it("records, stops, previews, and submits voice notes through ThreadSidebar", async () => {
    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue(fakeStream),
      },
    });

    class FakeMediaRecorder {
      static isTypeSupported = vi.fn(() => true);
      state: "inactive" | "recording" = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["webm-bytes"], { type: "audio/webm" }) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:voice-preview"),
      revokeObjectURL: vi.fn(),
    });

    const onAddReply = vi.fn(async () => undefined);
    const pin: PinRecord = {
      id: "pin-voice-1",
      project_id: "proj-1",
      frame_id: "frame-1",
      pin_number: 1,
      kind: "point",
      category: "visual",
      x_norm: 0.4,
      y_norm: 0.4,
      w_norm: null,
      h_norm: null,
      timestamp_ms: null,
      status: "open",
      scope_status: "in_scope",
      visibility: "public",
      vote_count: 0,
      viewer_has_voted: false,
      client_verified_at: null,
      client_verified_by_name: null,
      submitted_at: "2026-12-01T00:00:00Z",
      author_name: "Budi",
      author_role: "client",
      author_session_id: "guest-1",
      client_meta: null,
      created_at: "2026-12-01T00:00:00Z",
      comments: [
        {
          id: "c-existing-voice",
          project_id: "proj-1",
          pin_id: "pin-voice-1",
          author_name: "Budi",
          author_role: "client",
          author_session_id: "guest-1",
          body: "Voice note (0:08)",
          attachment_path: "projects/proj-1/audio/c-existing-voice.webm",
          attachment_kind: "audio",
          attachment_url: "https://signed.example.test/c-existing-voice.webm",
          edited_at: null,
          deleted_at: null,
          created_at: "2026-12-01T00:01:00Z",
        },
      ],
    };

    render(
      <ThreadSidebar
        pins={[pin]}
        activities={[]}
        versionNotes=""
        versionLabel="v1"
        actorRole="owner"
        locked={false}
        selectedPinId="pin-voice-1"
        onSelectPin={vi.fn()}
        onCopyPinLink={vi.fn()}
        onChangePinStatus={vi.fn()}
        onDeletePin={vi.fn()}
        onAddReply={onAddReply}
        onEditComment={vi.fn()}
        onDeleteComment={vi.fn()}
        draftCount={0}
        submittingDrafts={false}
        onSubmitDrafts={vi.fn()}
        mobileSheetOpen={true}
        onToggleMobileSheet={vi.fn()}
      />
    );

    const existingAudio = screen.getByLabelText("Putar voice note dari Budi") as HTMLAudioElement;
    expect(existingAudio.getAttribute("src")).toBe(
      "https://signed.example.test/c-existing-voice.webm"
    );

    fireEvent.click(screen.getByRole("button", { name: "Rekam voice note" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Hentikan rekaman suara" })).toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: "Hentikan rekaman suara" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Hapus rekaman suara" })).toBeInTheDocument()
    );
    expect(stopTrack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Kirim balasan" }));
    await waitFor(() =>
      expect(onAddReply).toHaveBeenCalledWith(
        "pin-voice-1",
        "",
        expect.objectContaining({
          previewUrl: "blob:voice-preview",
        })
      )
    );
  });

  it("shows fallback message when browser does not support MediaRecorder", () => {
    vi.stubGlobal("MediaRecorder", undefined);
    render(<VoiceRecorderButton recording={null} onRecorded={vi.fn()} onClear={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Rekam voice note" }));
    expect(screen.getByText("Browser tidak mendukung rekaman suara.")).toBeInTheDocument();
  });

  it("demoAddReply preserves audio attachment metadata in standalone demo store", () => {
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:demo-audio"),
      revokeObjectURL: vi.fn(),
    });
    const bundle = createInitialDemoBundle("client");
    const pin = bundle.pins[0];
    const next = demoAddReply(bundle, pin.id, "", {
      blob: new Blob(["demo"], { type: "audio/webm" }),
      durationSec: 12,
      previewUrl: "blob:temp",
    });
    const updatedPin = next.pins.find((p) => p.id === pin.id)!;
    const latest = updatedPin.comments[updatedPin.comments.length - 1];
    expect(latest.body).toBe("Voice note (0:12)");
    expect(latest.attachment_kind).toBe("audio");
    expect(latest.attachment_url).toBe("blob:demo-audio");
  });
});
