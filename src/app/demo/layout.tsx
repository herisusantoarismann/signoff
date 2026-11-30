import { buildPublicPageMetadata } from "@/lib/seo";

export const metadata = buildPublicPageMetadata({
  path: "/demo",
  title: "Demo Interaktif Tanpa Daftar — SignOff",
  description:
    "Coba langsung cara kerja SignOff: taruh pin revisi di desain KopiKita, bandingkan v1 vs v2 dengan slider, dan kunci ACC sebagai klien maupun desainer tanpa login.",
});

export default function DemoLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
