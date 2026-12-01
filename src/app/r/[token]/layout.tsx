import type { Metadata } from "next";
import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { buildReviewPageMetadata } from "@/lib/seo/review-metadata";
import { fetchSafeReviewPreviewInfo } from "@/lib/seo/review-preview";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  if (!isSupabaseAdminConfigured()) {
    return {
      title: "Ruang Review Klien — SignOff",
      robots: { index: false, follow: false },
    };
  }

  try {
    const { token } = await params;
    const project = await fetchSafeReviewPreviewInfo(token);
    return buildReviewPageMetadata(project);
  } catch {
    return {
      title: "Ruang Review Klien — SignOff",
      robots: { index: false, follow: false },
    };
  }
}

export default function ClientReviewLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
