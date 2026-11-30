import type { DesignVersionRecord, ReviewBundle } from "@/lib/domain/types";

/** The highest-numbered version in a bundle, or null when there is none. */
export function latestVersionOf(
  bundle: Pick<ReviewBundle, "versions"> | null | undefined
): DesignVersionRecord | null {
  if (!bundle || bundle.versions.length === 0) return null;
  return bundle.versions.reduce((a, b) => (b.version_number > a.version_number ? b : a));
}
