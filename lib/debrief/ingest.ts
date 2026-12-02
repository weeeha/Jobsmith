import type { ArtifactRow, Scoped } from "@/lib/db/scoped";
import type { DebriefVia } from "./values";

export type IngestResult = { suggestions: number };

// Entry point the version hook calls for a debrief document. The reading of a
// debrief into suggestions is filled in by the ingest task; until then a
// written debrief produces nothing.
export async function ingestDebrief(
  tx: Scoped,
  row: ArtifactRow,
  via: DebriefVia,
  now: Date,
): Promise<IngestResult> {
  void [tx, row, via, now];
  return { suggestions: 0 };
}
