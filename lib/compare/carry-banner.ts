import type { ArtifactMeta } from "@/lib/db/scoped";

export type CarryBannerState = { latestVersion: number; baseVersion: number; origin: "pushed" | "generated" };

// The banner above a document's latest version on the Documents tab. It shows
// only for the latest version, only when that version was pushed or generated
// right after a version the person edited, and never for a pasted version
// (the compare page still offers the carry for one, the banner is for the two
// notices). Same rule as Milestone 21's `editedBaseOf`, which replaces the
// body of this function when that milestone merges.
export function carryBannerFor(
  versions: Pick<ArtifactMeta, "version" | "origin" | "editedAt">[],
  viewed: number,
): CarryBannerState | null {
  const latest = versions.reduce<number>((max, v) => Math.max(max, v.version), 0);
  if (viewed !== latest) return null;
  const entry = versions.find((v) => v.version === viewed);
  if (!entry || (entry.origin !== "pushed" && entry.origin !== "generated")) return null;
  const previous = versions.find((v) => v.version === viewed - 1);
  if (!previous || previous.editedAt === null) return null;
  return { latestVersion: viewed, baseVersion: previous.version, origin: entry.origin };
}
