import type { Metadata } from "next";

export function getMetadataBaseUrl(): URL {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
}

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
      title: "Link Review Tidak Aktif — SignOff",
      description:
        "Link review ini sudah kedaluwarsa, diganti, atau diarsipkan oleh pemilik proyek.",
      robots: { index: false, follow: false },
      openGraph: {
        title: "Link Review Tidak Aktif — SignOff",
        description: "Minta link review terbaru kepada desainer Anda.",
        type: "website",
      },
    };
  }

  const cleanTitle = project.title.trim() || "Desain";
  const cleanStudio = project.studioName?.trim();
  const title = cleanStudio
    ? `Review Desain: ${cleanTitle} · ${cleanStudio} — SignOff`
    : `Review Desain: ${cleanTitle} — SignOff`;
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
      siteName: "SignOff",
      images: [
        {
          url: "/brand/icon-192.png",
          width: 192,
          height: 192,
          alt: "SignOff Visual Review",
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
