import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Portal Klien — SignOff",
  robots: { index: false, follow: false },
};

export default function ClientPortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
