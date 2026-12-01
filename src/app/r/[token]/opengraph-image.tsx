import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { OG_IMAGE_SIZE, buildSignOffOgImageResponse } from "@/lib/seo/og-card";
import type { ReviewMetadataProject } from "@/lib/seo/review-metadata";
import { fetchSafeReviewPreviewInfo } from "@/lib/seo/review-preview";

export const alt = "Undangan Review Desain — SignOff";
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

  if (project.archived) {
    return buildSignOffOgImageResponse({
      heading: "Link Review Tidak Aktif",
      subtitle:
        "Proyek ini sedang diarsipkan atau link telah diganti. Hubungi desainer Anda untuk link terbaru.",
      footerLeft: "SignOff · Visual Review",
      footerRight: "LINK NONAKTIF",
      dotColor: "#F43F5E",
    });
  }

  const studio = project.studioName?.trim();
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
