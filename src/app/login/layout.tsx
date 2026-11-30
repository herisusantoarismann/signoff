import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Masuk atau Buat Akun — SignOff",
  "Masuk ke workspace desainer SignOff untuk mengunggah revisi dan membagikan link review."
);

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
