import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata("Pengaturan Akun — SignOff");

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
