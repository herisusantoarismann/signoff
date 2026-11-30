import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
