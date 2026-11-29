import type { Scoped } from "@/lib/db/scoped";

// The only code that writes artifact.refresh_requested_at and refresh_note.
// Bridge part two moves open requests into work_request and drops both
// columns, so reads live in lib/research/refresh.ts and writes live here.
export const REFRESH_NOTE_MAX = 500;

export async function setRefreshRequest(tx: Scoped, artifactId: string, at: Date, note: string | null): Promise<void> {
  await tx.artifact.update(artifactId, { refreshRequestedAt: at, refreshNote: note });
}

export async function clearRefreshRequest(tx: Scoped, artifactId: string): Promise<void> {
  await tx.artifact.update(artifactId, { refreshRequestedAt: null, refreshNote: null });
}
