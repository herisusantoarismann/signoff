import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata("Dashboard Proyek — SignOff");

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
