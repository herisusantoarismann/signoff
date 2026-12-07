import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { normalizeLocale } from "@/lib/i18n/types";
import { OG_IMAGE_SIZE, buildSignOffOgImageResponse } from "@/lib/seo/og-card";
import type { ReviewMetadataProject } from "@/lib/seo/review-metadata";
import { fetchSafeReviewPreviewInfo } from "@/lib/seo/review-preview";

export const alt = "Design Review Invitation — SignOff";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default async function ReviewOpenGraphImage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  let project: ReviewMetadataProject | null = null;
  if (isSupabaseAdminConfigured()) {
    try {
      const { token } = await params;
      project = await fetchSafeReviewPreviewInfo(token);
    } catch {
      project = null;
    }
  }

  if (!project) {
    return buildSignOffOgImageResponse({
      heading: "Ruang Review Desain",
      subtitle:
        "Buka link untuk meninjau desain, memberi catatan pin langsung di gambar, dan mengunci ACC tanpa perlu daftar akun.",
      footerLeft: "SignOff · Visual Review & Client Sign-Off",
      footerRight: "TANPA DAFTAR AKUN",
    });
  }

  const isEn = normalizeLocale(project.locale) === "en";

  if (project.archived) {
    return buildSignOffOgImageResponse({
      heading: isEn ? "Review Link Inactive" : "Link Review Tidak Aktif",
      subtitle: isEn
        ? "This project is archived or the link has changed. Contact your designer for the latest review link."
        : "Proyek ini sedang diarsipkan atau link telah diganti. Hubungi desainer Anda untuk link terbaru.",
      footerLeft: "SignOff · Visual Review",
      footerRight: isEn ? "LINK INACTIVE" : "LINK NONAKTIF",
      dotColor: "#F43F5E",
    });
  }

  const studio = project.studioName?.trim();
  if (isEn) {
    return buildSignOffOgImageResponse({
      heading: project.title.trim() || "Design Review",
      subtitle: studio
        ? `${studio} invited you to review the design, drop feedback pins directly on the artwork, and lock sign-off.`
        : "Tap this link to review the design, drop feedback pins directly on the artwork, and lock sign-off.",
      badgeText: studio ? `From ${studio}` : "Review Invitation",
      footerLeft: "SignOff · Open directly in your mobile or desktop browser",
      footerRight: "NO SIGN-UP",
    });
  }

  return buildSignOffOgImageResponse({
    heading: project.title.trim() || "Review Desain",
    subtitle: studio
      ? `${studio} mengundang Anda meninjau desain, menaruh pin revisi langsung di gambar, dan mengunci ACC.`
      : "Ketuk link ini untuk meninjau desain, menaruh pin revisi langsung di gambar, dan mengunci ACC.",
    badgeText: studio ? `Dari ${studio}` : "Undangan Review",
    footerLeft: "SignOff · Buka langsung di browser HP / laptop",
    footerRight: "TANPA LOGIN",
  });
}
