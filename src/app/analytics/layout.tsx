import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata("Analitik Studio — SignOff");

export default function AnalyticsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
