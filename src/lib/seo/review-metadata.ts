import type { Metadata } from "next";
import { SITE_NAME } from "./site";

export interface ReviewMetadataProject {
  title: string;
  studioName?: string | null;
  archived?: boolean;
}

/**
 * Builds non-sensitive OpenGraph/WhatsApp preview metadata for a client review link.
 * Intentionally excludes frame URLs, pin content, and passcode presence so gated designs never leak.
 */
export function buildReviewPageMetadata(project: ReviewMetadataProject | null): Metadata {
  if (!project || project.archived) {
    return {
      title: `Link Review Tidak Aktif — ${SITE_NAME}`,
      description:
        "Link review ini sudah kedaluwarsa, diganti, atau diarsipkan oleh pemilik proyek.",
      robots: { index: false, follow: false },
      openGraph: {
        title: `Link Review Tidak Aktif — ${SITE_NAME}`,
        description: "Minta link review terbaru kepada desainer Anda.",
        type: "website",
        siteName: SITE_NAME,
      },
    };
  }

  const cleanTitle = project.title.trim() || "Desain";
  const cleanStudio = project.studioName?.trim();
  const title = cleanStudio
    ? `Review Desain: ${cleanTitle} · ${cleanStudio} — ${SITE_NAME}`
    : `Review Desain: ${cleanTitle} — ${SITE_NAME}`;
  const description = cleanStudio
    ? `${cleanStudio} mengundang Anda untuk meninjau desain "${cleanTitle}", menaruh pin revisi, dan mengunci ACC tanpa perlu daftar akun.`
    : `Buka link ini untuk meninjau desain "${cleanTitle}", menaruh pin revisi, dan mengunci ACC tanpa perlu daftar akun.`;

  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      siteName: SITE_NAME,
      images: [
        {
          url: "/brand/icon-192.png",
          width: 192,
          height: 192,
          alt: `${SITE_NAME} Visual Review`,
        },
      ],
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}
