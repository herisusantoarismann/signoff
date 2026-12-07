import type { Metadata } from "next";
import { normalizeLocale, type AppLocale } from "@/lib/i18n/types";
import { SITE_NAME } from "./site";

export interface ReviewMetadataProject {
  title: string;
  studioName?: string | null;
  archived?: boolean;
  locale?: AppLocale;
}

/**
 * Builds non-sensitive OpenGraph/WhatsApp preview metadata for a client review link.
 * Automatically adapts to `project.locale` (`id` | `en`) and intentionally excludes
 * frame URLs, pin content, and passcode presence so gated designs never leak.
 */
export function buildReviewPageMetadata(project: ReviewMetadataProject | null): Metadata {
  const locale = normalizeLocale(project?.locale);
  const isEn = locale === "en";
  const ogLocale = isEn ? "en_US" : "id_ID";

  if (!project || project.archived) {
    const inactiveTitle = isEn
      ? `Review Link Inactive — ${SITE_NAME}`
      : `Link Review Tidak Aktif — ${SITE_NAME}`;
    const inactiveDesc = isEn
      ? "This review link has expired, been replaced, or was archived by the project owner."
      : "Link review ini sudah kedaluwarsa, diganti, atau diarsipkan oleh pemilik proyek.";
    const inactiveOgDesc = isEn
      ? "Ask your designer for the latest review link."
      : "Minta link review terbaru kepada desainer Anda.";

    return {
      title: inactiveTitle,
      description: inactiveDesc,
      robots: { index: false, follow: false },
      openGraph: {
        title: inactiveTitle,
        description: inactiveOgDesc,
        locale: ogLocale,
        type: "website",
        siteName: SITE_NAME,
      },
    };
  }

  const cleanTitle = project.title.trim() || (isEn ? "Design" : "Desain");
  const cleanStudio = project.studioName?.trim();
  const title = isEn
    ? cleanStudio
      ? `Design Review: ${cleanTitle} · ${cleanStudio} — ${SITE_NAME}`
      : `Design Review: ${cleanTitle} — ${SITE_NAME}`
    : cleanStudio
      ? `Review Desain: ${cleanTitle} · ${cleanStudio} — ${SITE_NAME}`
      : `Review Desain: ${cleanTitle} — ${SITE_NAME}`;

  const description = isEn
    ? cleanStudio
      ? `${cleanStudio} invited you to review "${cleanTitle}", drop revision pins, and lock final sign-off without creating an account.`
      : `Open this link to review "${cleanTitle}", drop revision pins, and lock final sign-off without creating an account.`
    : cleanStudio
      ? `${cleanStudio} mengundang Anda untuk meninjau desain "${cleanTitle}", menaruh pin revisi, dan mengunci ACC tanpa perlu daftar akun.`
      : `Buka link ini untuk meninjau desain "${cleanTitle}", menaruh pin revisi, dan mengunci ACC tanpa perlu daftar akun.`;

  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      locale: ogLocale,
      type: "website",
      siteName: SITE_NAME,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}
