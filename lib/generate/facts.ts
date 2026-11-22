import type { Scoped } from "@/lib/db/scoped";
import { ARTIFACT_KEYS } from "./values";

// What the Write dialogs show before anything is sent: read once on the server so
// opening a dialog makes no request.
export type WriteFacts = {
  hasResume: boolean;
  postingCapturedAt: string | null;
  fitBriefVersion: number | null;
  // Newest version number of each target document, by key.
  versions: Record<string, number | null>;
};

export async function loadWriteFacts(s: Scoped, opportunityId: string, keys: string[]): Promise<WriteFacts> {
  const opportunity = await s.opportunity.getById(opportunityId);
  const profile = await s.profile.get();
  const brief = await s.artifact.getLatest({ opportunityId }, ARTIFACT_KEYS.fit_brief);
  const versions: Record<string, number | null> = {};
  for (const key of keys) {
    versions[key] = (await s.artifact.getLatest({ opportunityId }, key))?.version ?? null;
  }
  return {
    hasResume: Boolean(profile?.resumeMd && profile.resumeMd.trim() !== ""),
    postingCapturedAt: opportunity?.postingCapturedAt?.toISOString() ?? null,
    fitBriefVersion: brief?.version ?? null,
    versions,
  };
}
