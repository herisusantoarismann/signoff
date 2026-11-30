import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildReviewPageMetadata, getMetadataBaseUrl } from "@/lib/seo/review-metadata";
import { sanitizeNextPath } from "@/lib/security/redirect";
import robots from "@/app/robots";
import { VersionUploadModal } from "@/components/molecules/VersionUploadModal";

describe("Review Link Metadata & VersionUploadModal Polish", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("builds safe WhatsApp/OpenGraph metadata with noindex for active and inactive links", () => {
    const active = buildReviewPageMetadata({
      title: "Landing KopiKita",
      studioName: "Studio Merdeka",
      archived: false,
    });
    expect(active.title).toBe("Review Desain: Landing KopiKita · Studio Merdeka — SignOff");
    expect(active.robots).toEqual({ index: false, follow: false });
    expect(active.openGraph?.title).toBe(active.title);

    const archived = buildReviewPageMetadata({
      title: "Proyek Rahasia",
      studioName: "Studio Merdeka",
      archived: true,
    });
    expect(archived.title).toBe("Link Review Tidak Aktif — SignOff");
    expect(String(archived.description)).not.toContain("Proyek Rahasia");
    expect(archived.robots).toEqual({ index: false, follow: false });

    const missing = buildReviewPageMetadata(null);
    expect(missing.title).toBe("Link Review Tidak Aktif — SignOff");
    expect(missing.robots).toEqual({ index: false, follow: false });
  });

  it("resolves metadataBase cleanly without throwing on malformed env values", () => {
    const origApp = process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_APP_URL = "not a url";
    expect(getMetadataBaseUrl().toString()).toBe("http://localhost:3000/");
    process.env.NEXT_PUBLIC_APP_URL = "https://signoff.id";
    expect(getMetadataBaseUrl().toString()).toBe("https://signoff.id/");
    if (origApp === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = origApp;
  });

  it("syncs initialNotes, closes on Escape, and does not re-attach paste listener per keystroke", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const onClose = vi.fn();

    render(
      <VersionUploadModal
        open={true}
        nextVersionNumber={2}
        initialNotes="Ringkasan v2"
        onSubmitUpload={vi.fn(async () => {})}
        onClose={onClose}
      />
    );

    const textarea = screen.getByPlaceholderText("Apa yang berubah di versi ini...") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Ringkasan v2");

    const pasteAddCountBeforeTyping = addSpy.mock.calls.filter(([evt]) => evt === "paste").length;
    expect(pasteAddCountBeforeTyping).toBe(1);

    fireEvent.change(textarea, { target: { value: "Ringkasan v2 — update header" } });
    fireEvent.change(textarea, { target: { value: "Ringkasan v2 — update footer" } });

    const pasteAddCountAfterTyping = addSpy.mock.calls.filter(([evt]) => evt === "paste").length;
    expect(pasteAddCountAfterTyping).toBe(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sanitizes post-auth redirect paths and blocks open-redirect patterns", () => {
    expect(sanitizeNextPath(undefined)).toBe("/dashboard");
    expect(sanitizeNextPath("https://evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/projects/123?tab=pins#p1")).toBe("/projects/123?tab=pins#p1");
  });

  it("configures robots.ts to allow landing/demo and disallow private & review routes", () => {
    const config = robots();
    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rule.allow).toEqual(["/", "/demo"]);
    expect(rule.disallow).toContain("/r/");
    expect(rule.disallow).toContain("/api/");
    expect(rule.disallow).toContain("/dashboard");
  });
});
