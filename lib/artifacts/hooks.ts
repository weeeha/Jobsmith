import type { ArtifactRow, Scoped } from "@/lib/db/scoped";
import { rebuildForArtifact } from "@/lib/prep/rebuild";
import { logIngestFailed } from "@/lib/debrief/log";
import type { DebriefVia } from "@/lib/debrief/values";
import type { ArtifactOrigin, UpsertStatus } from "./values";

export type WrittenVersion = {
  row: ArtifactRow;
  status: UpsertStatus | "edited";
  origin: ArtifactOrigin;
  via?: DebriefVia;
};

const VIA_BY_ORIGIN: Record<ArtifactOrigin, DebriefVia> = {
  pushed: "push",
  pasted: "paste",
  generated: "transcript",
  manual: "edit",
};

const WRITING_STATUSES: readonly string[] = ["created", "versioned", "edited", "updated"];

// Everything that follows a written artifact version, on the caller's
// transaction. The Prep rebuild runs first and its errors propagate; a
// debrief's ingest runs after it inside a savepoint, so a failing ingest rolls
// back only its own rows and never undoes the write or the rebuild.
export async function runVersionHooks(tx: Scoped, written: WrittenVersion, now: Date): Promise<void> {
  await rebuildForArtifact(tx, written.row);

  if (written.row.kind !== "debrief" || !WRITING_STATUSES.includes(written.status)) return;

  // Lazy: ingest reaches Prep, which reaches the artifact writers again.
  const { ingestDebrief } = await import("@/lib/debrief/ingest");
  const via = written.via ?? VIA_BY_ORIGIN[written.origin];
  try {
    await tx.transaction((sp) => ingestDebrief(sp, written.row, via, now));
  } catch (error) {
    logIngestFailed(written.row.id, error);
  }
}
