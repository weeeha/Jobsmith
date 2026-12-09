import { type Result, ok, fail } from "@/lib/result";
import type { Scoped } from "@/lib/db/scoped";
import { deleteDebriefDocument } from "@/lib/artifacts/delete-debrief";

// Seam for the recording milestone: it removes the stored audio of these
// debriefs. Nothing is stored yet, so nothing to remove.
export async function removeAudioForDocument(_tx: Scoped, _debriefIds: string[]): Promise<void> {
  void _tx;
  void _debriefIds;
}

// Deletes every version of one debrief document with its debrief rows and
// suggestions, in one transaction. Questions recorded as asked stay, with
// their debrief links cleared by the foreign keys.
export async function deleteDebrief(
  s: Scoped,
  opportunityId: string,
  debriefId: string,
): Promise<Result<{ versions: number }, "not_found">> {
  return s.transaction(async (tx) => {
    const debrief = await tx.debrief.getById(debriefId);
    if (!debrief || debrief.opportunityId !== opportunityId) return fail("not_found", "That debrief no longer exists.");
    const rows = await tx.debrief.listForDocument(opportunityId, debrief.artifactKey);
    const ids = rows.map((r) => r.id);

    // The artifact rows are written by the artifacts module only. A document
    // already gone (a debrief that never got its text) still has rows to remove.
    const document = await deleteDebriefDocument(tx, opportunityId, debrief.artifactKey);
    if (!document.ok && document.code !== "not_found") return fail("not_found", "That debrief no longer exists.");
    const versions = document.ok ? document.data.versions : 0;

    await removeAudioForDocument(tx, ids);
    // Already gone with the artifact rows in the usual case; this covers rows that had none.
    for (const id of ids) await tx.debrief.remove(id);
    return ok({ versions });
  });
}
