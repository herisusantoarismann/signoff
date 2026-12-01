import { beforeEach, describe, expect, it } from "vitest";
import {
  createInitialDemoBundle,
  demoRecordApproval,
  demoRenameFrame,
  demoReorderFrames,
  demoSwitchVersionStatus,
  demoUploadVersion,
  loadDemoBundle,
} from "@/lib/demo/demo-store";

describe("demo owner actions", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // jsdom has no object URLs; give each upload a stable fake blob: URL
    let n = 0;
    URL.createObjectURL = () => `blob:http://localhost/fake-${n++}`;
  });

  it("records an owner approval with the recorded label, and refuses a second one", () => {
    const owner = createInitialDemoBundle("owner");
    const latest = [...owner.versions].sort((a, b) => b.version_number - a.version_number)[0];
    const next = demoRecordApproval(owner, latest.id, {
      clientName: "Budi",
      source: "whatsapp",
      note: "ACC di chat",
    });
    const v = next.versions.find((x) => x.id === latest.id)!;
    expect(v.status).toBe("approved");
    expect(v.approval_method).toBe("owner_recorded");
    expect(v.approval_statement).toMatch(/via WhatsApp/);
    expect(() =>
      demoRecordApproval(next, latest.id, { clientName: "Budi", source: "email", note: "" })
    ).toThrow();
  });

  it("uploads a version in-browser, and drops it again on reload (its blob URLs are dead)", () => {
    const owner = createInitialDemoBundle("owner");
    const before = owner.versions.length;
    const file = new File([new Uint8Array([1, 2, 3])], "hero.png", { type: "image/png" });
    const next = demoUploadVersion(owner, {
      notes: "Yang sudah diperbaiki",
      frames: [{ file, title: "01 - Hero", width: 1440, height: 900 }],
    });
    expect(next.versions).toHaveLength(before + 1);
    const added = next.versions[next.versions.length - 1];
    expect(added.label).toBe(`v${before + 1}`);
    expect(
      next.frames.some((f) => f.version_id === added.id && f.image_path.startsWith("blob:"))
    ).toBe(true);

    const reloaded = loadDemoBundle("owner");
    expect(reloaded.versions.some((v) => v.id === added.id)).toBe(false);
    expect(reloaded.frames.some((f) => f.version_id === added.id)).toBe(false);
  });

  it("renames, reorders frames and switches version status", () => {
    const owner = createInitialDemoBundle("owner");
    const latest = [...owner.versions].sort((a, b) => b.version_number - a.version_number)[0];
    const frames = owner.frames
      .filter((f) => f.version_id === latest.id)
      .sort((a, b) => a.sort_order - b.sort_order);

    const renamed = demoRenameFrame(owner, frames[0].id, "  Hero baru  ");
    expect(renamed.frames.find((f) => f.id === frames[0].id)?.title).toBe("Hero baru");

    const reordered = demoReorderFrames(renamed, [frames[1].id, frames[0].id]);
    expect(reordered.frames.find((f) => f.id === frames[1].id)?.sort_order).toBe(0);
    expect(reordered.frames.find((f) => f.id === frames[0].id)?.sort_order).toBe(1);

    const switched = demoSwitchVersionStatus(reordered, latest.id, "changes_requested");
    expect(switched.versions.find((v) => v.id === latest.id)?.status).toBe("changes_requested");
  });
});
