import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Explicitly scope output file tracing to this app folder so parent lockfiles don't trigger root-inference warnings.
  outputFileTracingRoot: path.resolve(
    typeof __dirname !== "undefined" ? __dirname : process.cwd()
  ),
  // A verification build can target its own folder (NEXT_DIST_DIR=.next-verify next build)
  // so it never overwrites the .next folder a running `next dev` is using.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    unoptimized: true,
  },
  async headers() {
    const assetCache = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ];
    return [
      { source: "/brand/:path*", headers: assetCache },
      { source: "/demo/:path*", headers: assetCache },
    ];
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      "",
  },
};

export default nextConfig;
