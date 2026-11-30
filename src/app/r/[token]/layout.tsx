import type { Metadata } from "next";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { buildReviewPageMetadata } from "@/lib/seo/review-metadata";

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
    const admin = createAdminSupabaseClient();
    const { data: project } = await admin
      .from("projects")
      .select("title, owner_id, archived_at")
      .eq("share_token", token)
      .maybeSingle();

    if (!project) {
      return buildReviewPageMetadata(null);
    }

    if (project.archived_at) {
      return buildReviewPageMetadata({
        title: project.title,
        archived: true,
      });
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("studio_name")
      .eq("id", project.owner_id)
      .maybeSingle();

    return buildReviewPageMetadata({
      title: project.title,
      studioName: profile?.studio_name ?? null,
      archived: false,
    });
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
