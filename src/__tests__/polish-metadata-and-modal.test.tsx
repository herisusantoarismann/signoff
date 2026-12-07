import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  buildLandingJsonLd,
  buildNoIndexMetadata,
  buildPublicPageMetadata,
  buildReviewPageMetadata,
  buildRobotsRules,
  buildSitemapEntries,
  canonicalUrl,
  getMetadataBaseUrl,
} from "@/lib/seo";
import { sanitizeNextPath } from "@/lib/security/redirect";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { VersionUploadModal } from "@/components/molecules/VersionUploadModal";

describe("SEO Builders, Review Link Metadata, Redirect & VersionUploadModal Polish", () => {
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

    const activeEn = buildReviewPageMetadata({
      title: "Landing KopiKita",
      studioName: "Studio Merdeka",
      archived: false,
      locale: "en",
    });
    expect(activeEn.title).toBe("Design Review: Landing KopiKita · Studio Merdeka — SignOff");
    expect(activeEn.openGraph?.locale).toBe("en_US");
    expect(String(activeEn.description)).toContain("invited you to review");

    const archivedEn = buildReviewPageMetadata({
      title: "Secret Project",
      archived: true,
      locale: "en",
    });
    expect(archivedEn.title).toBe("Review Link Inactive — SignOff");
    expect(String(archivedEn.description)).not.toContain("Secret Project");
  });

  it("resolves metadataBase & canonicalUrl cleanly without throwing on malformed env values", () => {
    const origApp = process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_APP_URL = "not a url";
    expect(getMetadataBaseUrl().toString()).toBe("http://localhost:3000/");

    process.env.NEXT_PUBLIC_APP_URL = "https://signoff.id/";
    expect(getMetadataBaseUrl().toString()).toBe("https://signoff.id/");
    expect(canonicalUrl("/")).toBe("https://signoff.id/");
    expect(canonicalUrl("/demo/")).toBe("https://signoff.id/demo");

    const pubMeta = buildPublicPageMetadata({ path: "/demo" });
    expect(pubMeta.alternates?.canonical).toBe("https://signoff.id/demo");
    expect(pubMeta.alternates?.languages).toEqual({
      id: "https://signoff.id/demo",
      en: "https://signoff.id/demo?lang=en",
      "x-default": "https://signoff.id/demo",
    });
    expect(pubMeta.openGraph?.alternateLocale).toEqual(["en_US"]);
    expect(pubMeta.robots).toMatchObject({ index: true, follow: true });

    const noIdx = buildNoIndexMetadata("Private");
    expect(noIdx.robots).toEqual({ index: false, follow: false });

    const jsonLd = buildLandingJsonLd();
    expect(jsonLd["@graph"]).toHaveLength(2);
    expect(jsonLd["@graph"][0]).toMatchObject({
      "@type": "WebSite",
      inLanguage: ["id", "en"],
    });
    expect(jsonLd["@graph"][1]).toMatchObject({
      "@type": "SoftwareApplication",
      url: "https://signoff.id/",
      inLanguage: ["id", "en"],
    });
    expect(buildSitemapEntries()[0].alternates?.languages).toEqual({
      id: "https://signoff.id/",
      en: "https://signoff.id/?lang=en",
    });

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

    const textarea = screen.getByPlaceholderText(
      "Apa yang berubah di versi ini..."
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Ringkasan v2");

    const pasteAddCountBeforeTyping = addSpy.mock.calls.filter(([evt]) => evt === "paste").length;
    expect(pasteAddCountBeforeTyping).toBe(1);

    fireEvent.change(textarea, { target: { value: "Ringkasan v2 — update header" } });
    fireEvent.change(textarea, { target: { value: "Ringkasan v2 — update footer" } });

    const pasteAddCountAfterTyping = addSpy.mock.calls.filter(([evt]) => evt === "paste").length;
    expect(pasteAddCountAfterTyping).toBe(1);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sanitizes post-auth redirect paths and blocks open-redirect patterns", () => {
    expect(sanitizeNextPath(undefined)).toBe("/dashboard");
    expect(sanitizeNextPath("https://evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeNextPath("/projects/123?tab=pins#p1")).toBe("/projects/123?tab=pins#p1");
  });

  it("configures robots.ts and sitemap.ts with canonical discovery URLs and private disallows", () => {
    const origApp = process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_APP_URL = "https://signoff.id";

    const config = robots();
    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rule.allow).toEqual(["/"]);
    // Private pages must stay crawlable so their noindex is seen; only endpoints are blocked.
    expect(rule.disallow).toEqual(["/api/", "/auth/"]);
    expect(config.sitemap).toBe("https://signoff.id/sitemap.xml");
    expect(buildRobotsRules().sitemap).toBe("https://signoff.id/sitemap.xml");

    const entries = sitemap();
    expect(entries).toEqual(buildSitemapEntries());
    expect(entries.map((e) => e.url)).toEqual([
      "https://signoff.id/",
      "https://signoff.id/demo",
      "https://signoff.id/privasi",
    ]);

    if (origApp === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = origApp;
  });
});
