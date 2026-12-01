import type { Scoped } from "@/lib/db/scoped";
import { applyUpserts } from "@/lib/artifacts/upsert";
import { loadGenerationInputs, type StoredInputs } from "./inputs";
import { logGen, logGenError } from "./log";
import { normalizeGenerated } from "./normalize";
import { taskSpecFor } from "./tasks";
import {
  STALE_RUN_MS,
  type GenWarning,
  type RunErrorCode,
  type WriteTask,
} from "./values";
import type { GenerateDeps } from "./start";

const TASK_LABELS: Record<WriteTask, string> = {
  fit_brief: "fit brief",
  tailored_cv: "CV",
  cover_letter: "cover letter",
  question_bank: "question bank",
};

/** The text of the timeline event, for example "Generated CV, version 3.". */
export function generatedEventBody(task: WriteTask, version: number): string {
  const label = TASK_LABELS[task];
  return `Generated ${label}, version ${version}.`;
}

// Thrown inside the write transaction when the sweep already settled this run,
// so a late finishing run writes nothing.
class SettledElsewhere extends Error {}

type Timing = { startedMs: number };
const elapsed = (t: Timing) => Math.max(0, Date.now() - t.startedMs);

/**
 * Settles a run as failed and gives its credits back, in one transaction. Only
 * the call that actually moves the row out of `running` refunds, so a sweep and
 * a late run cannot refund twice. Never throws.
 */
async function failRun(
  s: Scoped,
  generationId: string,
  code: RunErrorCode,
  deps: GenerateDeps,
  extra: { modelId?: string | null; ms?: number | null } = {},
): Promise<boolean> {
  try {
    const now = deps.now();
    const row = await s.transaction(async (tx) => {
      const settled = await tx.generation.settleIfRunning(generationId, {
        status: "failed",
        errorCode: code,
        modelId: extra.modelId ?? null,
        ms: extra.ms ?? null,
        finishedAt: now,
      });
      if (settled) await deps.meter.refund(tx.db, { userId: s.userId, ref: { generationId }, now });
      return settled;
    });
    if (row) {
      logGen({
        generationId,
        task: row.task,
        outcome: "failed",
        code,
        modelId: extra.modelId ?? null,
        inputTokens: null,
        outputTokens: null,
        ms: extra.ms ?? 0,
      });
    }
    return row !== null;
  } catch (error) {
    logGenError(generationId, error);
    return false;
  }
}

/**
 * Writes one document for a started run. It builds the prompt from the rows as
 * they are now, calls the writing model, and then in one transaction stores the
 * document, adds its timeline event and marks the run done. Any failure marks the
 * run failed and refunds it. It never throws and never leaves a run `running`.
 */
export async function runGeneration(s: Scoped, generationId: string, deps: GenerateDeps): Promise<void> {
  const timing: Timing = { startedMs: Date.now() };
  try {
    const row = await s.generation.getById(generationId);
    if (!row || row.status !== "running" || row.opportunityId === null || row.task === "extract_resume") return;
    const task = row.task as WriteTask;
    const opportunityId = row.opportunityId;
    const stored = row.inputs as Partial<StoredInputs>;

    if (deps.ai === null) {
      await failRun(s, generationId, "ai_error", deps, { ms: elapsed(timing) });
      return;
    }

    const loaded = await loadGenerationInputs(s, task, {
      opportunityId,
      stageId: row.stageId ?? undefined,
      note: stored.note ?? null,
    });
    if (!loaded.ok) {
      // The posting, the resume or the stage went away between start and run.
      await failRun(s, generationId, "ai_error", deps, { ms: elapsed(timing) });
      return;
    }
    const spec = taskSpecFor(task);
    const inputs = loaded.data.inputs as never;

    const written = await deps.ai.writeMarkdown({
      task,
      instructions: spec.instructions,
      prompt: spec.buildPrompt(inputs),
      maxOutputTokens: spec.maxOutputTokens,
      timeoutMs: spec.timeoutMs,
      userId: s.userId,
      model: deps.modelWrite,
    });
    if (!written.ok) {
      await failRun(s, generationId, written.code, deps, { ms: elapsed(timing) });
      return;
    }
    const { modelId, usage } = written.data;
    const text = normalizeGenerated(written.data.text);
    const checked = spec.validate(text, inputs);
    if (checked.error !== null) {
      await failRun(s, generationId, checked.error, deps, { modelId, ms: elapsed(timing) });
      return;
    }

    const warnings: GenWarning[] = checked.warnings;
    const key = spec.artifactKey(inputs);
    let outcome: "done" | "unchanged";
    try {
      outcome = await s.transaction(async (tx) => {
        const opportunity = await tx.opportunity.lockById(opportunityId);
        if (!opportunity) throw new SettledElsewhere();
        const stages = await tx.stage.listForOpportunity(opportunityId);
        const upserted = await applyUpserts(
          tx,
          { opportunity, companyId: opportunity.companyId, stages },
          [
            {
              key,
              kind: spec.artifactKind,
              title: null,
              scope: "opportunity",
              stage: row.stageId ? { id: row.stageId } : null,
              bodyMd: text,
            },
          ],
          { origin: "generated", dryRun: false, now: deps.now() },
        );
        const result = upserted.results[0];
        const document = await tx.artifact.getVersion({ opportunityId }, result.key, result.version);
        if (!document) throw new Error("generated document missing after write");
        const unchanged = result.status === "unchanged";
        if (!unchanged) {
          await tx.event.insert({
            opportunityId,
            kind: "artifact_generated",
            body: generatedEventBody(task, result.version),
            occurredAt: deps.now(),
            meta: { key: result.key, version: result.version, task },
          });
        }
        const settled = await tx.generation.settleIfRunning(generationId, {
          status: "done",
          artifactId: document.id,
          artifactKey: result.key,
          modelId,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          ms: elapsed(timing),
          warnings,
          finishedAt: deps.now(),
        });
        // Already failed and refunded by the sweep: roll the document back too.
        if (!settled) throw new SettledElsewhere();
        return unchanged ? "unchanged" : "done";
      });
    } catch (error) {
      if (error instanceof SettledElsewhere) return;
      throw error;
    }
    logGen({
      generationId,
      task,
      outcome,
      code: null,
      modelId,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      ms: elapsed(timing),
    });
  } catch (error) {
    logGenError(generationId, error);
    await failRun(s, generationId, "ai_error", deps, { ms: elapsed(timing) });
  }
}

/**
 * Settles runs that have sat in `running` longer than a function can live: the
 * instance that held them is gone. They become failed `gen_stalled` and are
 * refunded. Returns how many it settled.
 */
export async function settleStalled(s: Scoped, deps: GenerateDeps, limit = 50): Promise<number> {
  const cutoff = new Date(deps.now().getTime() - STALE_RUN_MS);
  const stalled = await s.generation.listRunningOlderThan(cutoff, limit);
  let settled = 0;
  for (const row of stalled) {
    if (await failRun(s, row.id, "gen_stalled", deps)) settled += 1;
  }
  return settled;
}
