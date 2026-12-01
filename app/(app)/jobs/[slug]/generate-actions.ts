"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { generateDeps } from "@/lib/generate/deps";
import { START_MESSAGES } from "@/lib/generate/messages";
import { runGeneration } from "@/lib/generate/run";
import { startGeneration } from "@/lib/generate/start";
import { loadGenerations, type GenerationView } from "@/lib/generate/status";
import { NOTE_MAX, WRITE_TASK_VALUES, type StartError } from "@/lib/generate/values";
import { fail, type Result } from "@/lib/result";

const startSchema = z.object({
  task: z.enum(WRITE_TASK_VALUES),
  opportunityId: z.uuid(),
  stageId: z.uuid().optional(),
  note: z.string().max(NOTE_MAX).optional(),
});

type Started = { generationId: string; reused: boolean; credits: number };

async function begin(
  userId: string,
  input: z.infer<typeof startSchema> & { retryOf?: string },
): Promise<Result<Started, StartError>> {
  const s = scopedFor(userId);
  const deps = generateDeps();
  const result = await startGeneration(s, input, deps);
  if (!result.ok) return fail(result.code, START_MESSAGES[result.code]);
  // The run continues after the response. A second click on the same request is
  // `reused`, and the first run is already going, so nothing is queued twice.
  // The job page sets maxDuration, which bounds after() as well.
  if (!result.data.reused) {
    const generationId = result.data.generationId;
    after(() => runGeneration(scopedFor(userId), generationId, deps));
  }
  const opportunity = await s.opportunity.getById(input.opportunityId);
  if (opportunity) revalidatePath(`/jobs/${opportunity.slug}`);
  return result;
}

export async function startGenerationAction(input: unknown): Promise<Result<Started, StartError>> {
  const user = await requireUser();
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", START_MESSAGES.invalid);
  return begin(user.id, parsed.data);
}

export async function retryGenerationAction(generationId: string): Promise<Result<Started, StartError>> {
  const user = await requireUser();
  if (!z.uuid().safeParse(generationId).success) return fail("not_found", START_MESSAGES.not_found);
  const row = await scopedFor(user.id).generation.getById(generationId);
  if (!row || row.opportunityId === null) return fail("not_found", START_MESSAGES.not_found);
  if (row.status !== "failed" || row.task === "extract_resume") return fail("invalid", START_MESSAGES.invalid);
  const note = (row.inputs as { note?: string | null } | null)?.note ?? undefined;
  return begin(user.id, {
    task: row.task,
    opportunityId: row.opportunityId,
    stageId: row.stageId ?? undefined,
    note: note ?? undefined,
    retryOf: row.id,
  });
}

export async function listGenerationsAction(opportunityId: string): Promise<GenerationView[]> {
  const user = await requireUser();
  if (!z.uuid().safeParse(opportunityId).success) return [];
  return loadGenerations(scopedFor(user.id), opportunityId, generateDeps(), new Date());
}
