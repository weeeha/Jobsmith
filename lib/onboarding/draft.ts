import type { Scoped } from "@/lib/db/scoped";
import type { ResumeDraft } from "./draft-types";

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Stores a reviewable draft as the output of a finished extract_resume run. The
 * row holds the text for at most a day, and it is cleared on save and discard.
 */
export async function createDraft(
  s: Scoped,
  draft: ResumeDraft,
  meta: {
    modelId: string | null;
    inputTokens: number | null;
    outputTokens: number | null;
    ms: number;
    resumeHash: string;
    // Credits the model call cost; 0 when none was spent.
    credits?: number;
  },
  now: Date,
): Promise<string> {
  // Drafts past their day are cleared on the way in, so an account does not
  // pile up resume text it never came back for.
  await clearExpiredDrafts(s, now);
  const row = await s.generation.insert({
    task: "extract_resume",
    status: "done",
    inputHash: meta.resumeHash,
    modelId: meta.modelId,
    inputTokens: meta.inputTokens,
    outputTokens: meta.outputTokens,
    ms: meta.ms,
    credits: meta.credits ?? 0,
    output: draft,
    startedAt: now,
    finishedAt: now,
  });
  return row.id;
}

export async function getDraft(s: Scoped, id: string, now: Date): Promise<ResumeDraft | null> {
  const row = await s.generation.getById(id);
  if (!row || row.task !== "extract_resume" || row.output === null) return null;
  const age = now.getTime() - row.startedAt.getTime();
  if (age >= DRAFT_TTL_MS) return null;
  return row.output as ResumeDraft;
}

export async function discardDraft(s: Scoped, id: string): Promise<boolean> {
  const row = await s.generation.getById(id);
  if (!row || row.task !== "extract_resume") return false;
  return s.generation.clearOutput(id);
}

export async function clearExpiredDrafts(s: Scoped, now: Date): Promise<number> {
  return s.generation.clearOutputsBefore("extract_resume", new Date(now.getTime() - DRAFT_TTL_MS));
}
