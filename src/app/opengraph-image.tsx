import { OG_IMAGE_SIZE, buildSignOffOgImageResponse } from "@/lib/seo/og-card";

export const alt = "SignOff — Review Desain & ACC Klien Tanpa Drama";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default function OpenGraphImage() {
  return buildSignOffOgImageResponse({
    heading: "Revisi terarah. ACC jelas. Bebas drama.",
    subtitle:
      "Pin feedback langsung di desain, bandingkan v1 vs v2, dan kunci persetujuan klien lewat satu link WhatsApp tanpa login.",
    footerLeft: "ACC · v2 · Disetujui lewat link review",
    footerRight: "VERSI FINAL TERKUNCI",
  });
}
