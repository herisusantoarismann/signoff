// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import manifest from "@/app/manifest";
import nextConfig from "../../next.config";
import { buildPublicPageMetadata } from "@/lib/seo";
import { metadata as privacyMeta } from "@/app/privasi/page";
import { buildSignOffOgImageResponse } from "@/lib/seo/og-card";
import ReviewOpenGraphImage from "@/app/r/[token]/opengraph-image";

describe("SEO and caching configuration", () => {
  it("web app manifest uses the brand name, colours and icons", () => {
    const m = manifest();
    expect(m.short_name).toBe("SignOff");
    expect(m.lang).toBe("id");
    expect(m.theme_color).toBe("#F3F3EF");
    expect(m.icons?.map((i) => i.src)).toEqual(["/brand/favicon.svg", "/brand/icon-192.png"]);
  });

  it("private pages and endpoints send X-Robots-Tag noindex; public pages do not", async () => {
    const rules = await nextConfig.headers!();
    const noindexSources = rules
      .filter((r) => r.headers.some((h) => h.key === "X-Robots-Tag" && h.value.includes("noindex")))
      .map((r) => r.source);
    expect(noindexSources).toEqual(
      expect.arrayContaining([
        "/r/:path*",
        "/dashboard",
        "/projects/:path*",
        "/settings",
        "/login",
        "/reset-password",
        "/api/:path*",
        "/auth/:path*",
      ])
    );
    for (const publicPath of ["/", "/demo", "/privasi"]) {
      expect(noindexSources).not.toContain(publicPath);
    }
  });

  it("brand and demo assets are cached by the browser and CDN", async () => {
    const rules = await nextConfig.headers!();
    for (const source of ["/brand/:path*", "/demo/:path+"]) {
      const rule = rules.find((r) => r.source === source)!;
      expect(rule.headers.find((h) => h.key === "Cache-Control")?.value).toMatch(/max-age=\d+/);
    }
  });

  it("the /demo page HTML is not covered by the long asset cache (bug fix)", async () => {
    const rules = await nextConfig.headers!();
    expect(rules.map((r) => r.source)).not.toContain("/demo/:path*");
  });

  it("the privacy page is indexable with a canonical URL", () => {
    expect(privacyMeta.alternates?.canonical).toMatch(/\/privasi$/);
    expect(privacyMeta.robots).toMatchObject({ index: true });
    expect(buildPublicPageMetadata({ path: "/x", indexable: false }).robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it("generates 1200x630 SignOff OpenGraph PNG cards for landing and review links", async () => {
    const landingRes = buildSignOffOgImageResponse({
      heading: "Landing KopiKita",
      subtitle: "Review desain",
      footerLeft: "SignOff",
      footerRight: "SIAP REVIEW",
    });
    expect(landingRes.status).toBe(200);
    expect(landingRes.headers.get("content-type")).toContain("image/png");

    const reviewRes = await ReviewOpenGraphImage({
      params: Promise.resolve({ token: "sample-token" }),
    });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.headers.get("content-type")).toContain("image/png");
  });
});
