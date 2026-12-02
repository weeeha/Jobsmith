import { type Result, ok, fail } from "@/lib/result";
import type { Scoped } from "@/lib/db/scoped";

// Removes every version of one debrief document. Its debrief rows, suggestions
// and speak items hang off the artifact rows and go with them. The caller
// passes its transaction; the job row is locked here.
export async function deleteDebriefDocument(
  tx: Scoped,
  opportunityId: string,
  key: string,
): Promise<Result<{ versions: number }, "not_found" | "not_debrief">> {
  const opportunity = await tx.opportunity.lockById(opportunityId);
  if (!opportunity) return fail("not_found", "This job no longer exists.");
  const ref = { opportunityId };
  const existing = await tx.artifact.listVersions(ref, key);
  if (existing.length === 0) return fail("not_found", "That document no longer exists.");
  if (existing.some((v) => v.kind !== "debrief")) return fail("not_debrief", "Only a debrief can be deleted here.");
  const versions = await tx.artifact.deleteVersions(ref, key);
  return ok({ versions });
}
