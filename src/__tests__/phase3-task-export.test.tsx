import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ExportTasksModal } from "@/components/molecules/ExportTasksModal";
import { IntegrationsCard } from "@/components/molecules/IntegrationsCard";
import {
  buildTaskExportItems,
  buildTasksCsv,
  buildTasksMarkdown,
  escapeCsvCell,
} from "@/lib/export/task-export";
import type { DesignFrameRecord, PinRecord } from "@/lib/domain/types";

const FRAMES: DesignFrameRecord[] = [
  {
    id: "frame-1",
    project_id: "proj-1",
    version_id: "ver-1",
    title: "Hero Checkout",
    image_path: "projects/proj-1/v1/frame-1.png",
    signed_url: "https://cdn.example.test/frame-1.png",
    media_type: "image",
    frame_meta: {
      sourceUrl: "https://staging.kopikita.id/checkout",
      consoleErrors: ["TypeError: undefined total"],
    },
    width_px: 1440,
    height_px: 900,
    sort_order: 0,
  },
];

const PINS: PinRecord[] = [
  {
    id: "pin-1",
    project_id: "proj-1",
    frame_id: "frame-1",
    pin_number: 1,
    kind: "point",
    category: "visual",
    x_norm: 0.4,
    y_norm: 0.5,
    w_norm: null,
    h_norm: null,
    timestamp_ms: 14000,
    status: "open",
    scope_status: "in_scope",
    visibility: "public",
    vote_count: 1,
    viewer_has_voted: false,
    client_verified_at: null,
    client_verified_by_name: null,
    submitted_at: "2026-12-01T00:05:00Z",
    author_name: "Budi",
    author_role: "client",
    author_session_id: "guest-1",
    client_meta: null,
    created_at: "2026-12-01T00:05:00Z",
    comments: [
      {
        id: "c-1",
        project_id: "proj-1",
        pin_id: "pin-1",
        author_name: "Budi",
        author_role: "client",
        author_session_id: "guest-1",
        body: "=SUM(A1:A2) tombol kurang kontras",
        edited_at: null,
        deleted_at: null,
        created_at: "2026-12-01T00:05:00Z",
      },
    ],
  },
  {
    id: "pin-draft",
    project_id: "proj-1",
    frame_id: "frame-1",
    pin_number: 2,
    kind: "point",
    category: "copy",
    x_norm: 0.2,
    y_norm: 0.2,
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
    submitted_at: null,
    author_name: "Budi",
    author_role: "client",
    author_session_id: "guest-1",
    client_meta: null,
    created_at: "2026-12-01T00:05:00Z",
    comments: [],
  },
];

describe("Phase 3.7 Export to Developer Task Tools", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("builds task items without drafts, defuses CSV formula injection, and formats Markdown", () => {
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+123")).toBe("'+123");
    expect(escapeCsvCell('-hi,"quoted"')).toBe('"\'-hi,""quoted"""');

    const items = buildTaskExportItems({
      reviewPath: "/r/tok123",
      appOrigin: "https://signoff.app",
      frames: FRAMES,
      pins: PINS,
    });
    expect(items).toHaveLength(1);
    expect(items[0].pinNumber).toBe(1);
    expect(items[0].timecodeLabel).toBe("0:14");
    expect(items[0].deepLinkUrl).toBe("https://signoff.app/r/tok123?frame=frame-1&pin=pin-1");

    const csv = buildTasksCsv(items);
    expect(csv).toContain("Pin,Frame,Category");
    expect(csv).toContain("'=SUM(A1:A2) tombol kurang kontras");
    expect(csv).not.toContain("pin-draft");

    const md = buildTasksMarkdown("Kopi Kita", "v1", items);
    expect(md).toContain("**#1 · Warna/Visual · Hero Checkout** · @ 0:14 (In Scope)");
    expect(md).toContain("https://staging.kopikita.id/checkout");
    expect(md).toContain("TypeError: undefined total");
  });

  it("ExportTasksModal downloads CSV/MD, copies Markdown, and pushes issues to connected providers", async () => {
    const createUrl = vi.fn(() => "blob:task-export");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          provider: "github",
          exportedCount: 1,
          created: [
            { pinNumber: 1, externalId: "42", url: "https://github.com/org/repo/issues/42" },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    const onNotified = vi.fn();

    render(
      <ExportTasksModal
        open={true}
        projectId="proj-1"
        projectTitle="Kopi Kita"
        shareToken="tok123"
        versionId="ver-1"
        versionLabel="v1"
        mode="owner"
        frames={FRAMES}
        pins={PINS}
        selectedPin={PINS[0]}
        onClose={vi.fn()}
        onNotified={onNotified}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Download Markdown" }));
    expect(createUrl).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Salin Checklist" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Push ke GITHUB" }));
    await waitFor(() => expect(screen.getByText("42")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/proj-1/export-tasks",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("IntegrationsCard stays idle until expanded and saves GitHub credentials cleanly", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ integrations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ integration: { provider: "github", target_label: "studio/web" } }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            integrations: [
              {
                provider: "github",
                target_label: "studio/web",
                updated_at: "2026-12-01T00:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    render(<IntegrationsCard />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kelola Integrasi Task" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/integrations"));

    fireEvent.change(screen.getByLabelText("GitHub Owner"), { target: { value: "studio" } });
    fireEvent.change(screen.getByLabelText("GitHub Repo"), { target: { value: "web" } });
    fireEvent.change(screen.getByLabelText("GitHub Token"), {
      target: { value: "ghp_secret_123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan GitHub Issues" }));

    await waitFor(() => expect(screen.getByText("studio/web")).toBeInTheDocument());
    expect((screen.getByLabelText("GitHub Token") as HTMLInputElement).value).toBe("");
  });
});
