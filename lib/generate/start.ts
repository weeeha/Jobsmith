import type { AiDriver } from "@/lib/ai/driver";
import type { Meter } from "@/lib/credits/meter";
import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { checkStorageQuota } from "@/lib/quota/storage";
import { inputHash } from "./hash";
import { loadGenerationInputs, type StoredInputs } from "./inputs";
import { taskSpecFor } from "./tasks";
import {
  MAX_RUNNING_PER_USER,
  NOTE_MAX,
  WRITE_TASK_VALUES,
  type StartError,
  type WriteTask,
} from "./values";

export type GenerateDeps = {
  ai: AiDriver | null;
  meter: Meter;
  now: () => Date;
  // The model that writes the documents; the driver's own write model when unset.
  modelWrite: string | undefined;
  gate: (s: Scoped) => Promise<{ ok: true } | { ok: false; code: "terms_required" | "suspended" }>;
};

export type StartInput = {
  task: WriteTask;
  opportunityId: string;
  stageId?: string;
  note?: string;
  retryOf?: string;
};

// Thrown inside the transaction to roll the new row back, then turned into a
// plain failure by the caller.
class Refusal extends Error {
  constructor(readonly code: StartError) {
    super(code);
  }
}

type Started = { generationId: string; reused: boolean; credits: number };

/**
 * Checks that a run can start, and starts it: one `running` row and the credit
 * reservation in a single transaction, so a refusal leaves nothing behind. The
 * same request twice returns the run that is already going. Nothing here
 * writes a document; `runGeneration` does that after the response.
 */
export async function startGeneration(
  s: Scoped,
  input: StartInput,
  deps: GenerateDeps,
): Promise<Result<Started, StartError>> {
  // Order is the fit card's: AI first, then the posting, then the resume.
  if (deps.ai === null) return fail("ai_off", "AI is not set up on this copy.");
  if (!(WRITE_TASK_VALUES as readonly string[]).includes(input.task)) return fail("invalid", "Unknown document.");
  if (input.note !== undefined && input.note.length > NOTE_MAX) return fail("invalid", "Keep the note under 500 characters.");

  // Before any lock or reservation: a full account writes nothing and pays nothing.
  const quota = await checkStorageQuota(s, { addBytes: null, now: deps.now() });
  if (!quota.ok) return fail("quota_storage", quota.message);

  const loaded = await loadGenerationInputs(s, input.task, input);
  if (!loaded.ok) return fail(loaded.code, loaded.message);
  const { inputs, refs, stage } = loaded.data;

  const gate = await deps.gate(s);
  if (!gate.ok) return fail(gate.code, "This account cannot write documents yet.");

  const note = input.note?.trim() ? input.note.trim() : null;
  const stored: StoredInputs = { ...refs, note };
  const hash = inputHash({
    task: input.task,
    opportunityId: input.opportunityId,
    stageId: stage?.id ?? null,
    inputs: refs,
  });
  const spec = taskSpecFor(input.task);
  const now = deps.now();
  // A retry points at the failed run, but only when that run is the caller's own.
  const retryOf = input.retryOf ? ((await s.generation.getById(input.retryOf))?.id ?? null) : null;

  try {
    return await s.transaction(async (tx) => {
      // The job row is the lock that serializes two clicks on the same job.
      await tx.opportunity.lockById(input.opportunityId);
      const running = await tx.generation.findRunningByHash(hash);
      if (running) return ok<Started>({ generationId: running.id, reused: true, credits: running.credits });
      if ((await tx.generation.countRunning()) >= MAX_RUNNING_PER_USER) throw new Refusal("busy");

      const row = await tx.generation.insert({
        task: input.task,
        runner: "app",
        opportunityId: input.opportunityId,
        stageId: stage?.id ?? null,
        status: "running",
        inputHash: hash,
        inputs: stored,
        artifactKey: spec.artifactKey(inputs as never),
        retryOf,
        startedAt: now,
      });
      const reserved = await deps.meter.reserve(tx.db, {
        userId: s.userId,
        task: input.task,
        generationId: row.id,
        now,
      });
      if (!reserved.ok) throw new Refusal(reserved.code);
      if (reserved.data.credits !== 0) await tx.generation.update(row.id, { credits: reserved.data.credits });
      return ok<Started>({ generationId: row.id, reused: false, credits: reserved.data.credits });
    });
  } catch (error) {
    if (error instanceof Refusal) return fail(error.code, "The run could not start.");
    throw error;
  }
}
