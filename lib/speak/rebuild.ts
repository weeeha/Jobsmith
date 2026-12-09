import type { ArtifactRow, Scoped, SpeakItemFields } from "@/lib/db/scoped";
import { parseSpeakingSheet } from "./parse";

// Rebuilds one document's speak items from its body, on the caller's `tx`, so
// the items commit or roll back with the artifact write. Any other kind
// replaces with none, so a document whose kind changed leaves no items behind.
// Checks are never touched: they key on item_key, not on these rows.
export async function rebuildSpeakForArtifact(tx: Scoped, artifact: ArtifactRow): Promise<number> {
  const opportunityId = artifact.opportunityId;
  if (opportunityId === null) return 0;
  if (artifact.kind !== "speaking_sheet") {
    return tx.speakItem.replaceForArtifactKey(opportunityId, artifact.key, []);
  }
  const started = Date.now();
  const parsed = parseSpeakingSheet(artifact.bodyMd);
  const fields: SpeakItemFields[] = parsed.items.map((item) => ({
    opportunityId,
    artifactId: artifact.id,
    artifactKey: artifact.key,
    artifactVersion: artifact.version,
    kind: item.kind,
    groupName: item.group,
    position: item.position,
    text: item.text,
    detail: item.detail,
    note: item.note,
    itemKey: item.itemKey,
  }));
  const rows = await tx.speakItem.replaceForArtifactKey(opportunityId, artifact.key, fields);
  // Counts and ids only: a sheet is the owner's own practice text.
  console.info("[speak]", { opportunityId, key: artifact.key, rows, warnings: parsed.warnings.length, ms: Date.now() - started });
  return rows;
}
