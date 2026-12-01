import type { Scoped } from "@/lib/db/scoped";
import { messageFor } from "@/lib/pipeline/messages";
import { fail, ok, type Result } from "@/lib/result";
import type { IllustrateDeps } from "./deps";
import { logIllustration, logIllustrationError, type IllustrationLogLine } from "./log";
import { buildScenePrompt } from "./prompt";
import { describeScene, type Scene } from "./scene";
import { STYLE_FAMILY, type IllustrationStyle } from "./values";
import { toWebp } from "./webp";

export const IMAGE_TIMEOUT_MS = 300_000;

export type QueueOutcome = "queued" | "exists" | "off" | "capped" | "not_found";

export function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Claims the (job, style) row as `pending` and says whether a run should
 * follow. Runs inside the request, so the page the user lands on already shows
 * the drawing as in progress. The unique key decides who runs, not a lock.
 */
export async function queueIllustration(
  s: Scoped,
  opportunityId: string,
  style: IllustrationStyle,
  deps: IllustrateDeps,
): Promise<QueueOutcome> {
  if (deps.ai === null || deps.image === null) return "off";
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity || opportunity.status === "closed") return "not_found";
  if ((await s.illustration.runsSince(startOfUtcDay(deps.now()))) >= deps.dailyCap) return "capped";
  const scene = await s.illustration.anyScene(opportunityId);
  const claim = await s.illustration.claimPending(opportunityId, style, scene, deps.now());
  return claim.claimed ? "queued" : "exists";
}

/**
 * Describes the scene when the row has none, draws it, converts it and
 * settles the row. Every write carries the row's `startedAt`, so a run that
 * ends after a newer reclaim writes nothing and the newer result stays.
 * Returns without writing for a job that is gone or closed.
 */
export async function illustrateOpportunity(
  s: Scoped,
  opportunityId: string,
  style: IllustrationStyle,
  deps: IllustrateDeps,
): Promise<Result<"done" | "failed", "not_found">> {
  const began = deps.now().getTime();
  const elapsed = () => deps.now().getTime() - began;
  const log = (line: Pick<IllustrationLogLine, "outcome" | "reason" | "modelId">) =>
    logIllustration({ opportunityId, style, ms: elapsed(), ...line });

  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity) return fail("not_found", messageFor("not_found"));
  const row = await s.illustration.get(opportunityId, style);
  if (!row) return fail("not_found", messageFor("not_found"));
  if (row.status !== "pending") return ok(row.status);
  const { id, startedAt } = row;

  const settleFailed = async (reason: NonNullable<IllustrationLogLine["reason"]>) => {
    const written = await s.illustration.settle(id, startedAt, { status: "failed", error: reason });
    log({ outcome: written ? "failed" : "late", reason, modelId: null });
    return ok("failed" as const);
  };

  if (opportunity.status === "closed") return settleFailed("job_closed");

  let scene = row.scene as Scene | null;
  if (scene === null) {
    // Another style of the job may have written its scene since this run was
    // queued: one job keeps one scene.
    const shared = (await s.illustration.anyScene(opportunityId)) as Scene | null;
    if (shared) {
      scene = shared;
      if (!(await s.illustration.setScene(id, startedAt, scene))) {
        log({ outcome: "late", reason: null, modelId: null });
        return ok("failed");
      }
    } else {
      if (deps.ai === null) return settleFailed("ai_off");
      const company = await s.company.getById(opportunity.companyId);
      const described = await describeScene(
        deps.ai,
        {
          companyName: company?.name ?? "Unknown company",
          industry: company?.industry ?? null,
          size: company?.size ?? null,
          hq: company?.hq ?? null,
          roleTitle: opportunity.roleTitle,
          workMode: opportunity.workMode,
          postingMd: opportunity.postingMd,
        },
        s.userId,
      );
      if (!described.ok) return settleFailed(described.code);
      scene = described.data.scene;
      if (!(await s.illustration.setScene(id, startedAt, scene))) {
        log({ outcome: "late", reason: null, modelId: described.data.modelId });
        return ok("failed");
      }
    }
  }

  if (deps.image === null) return settleFailed("image_off");
  const sheet = await s.illustration.character.get(STYLE_FAMILY[style]);
  const sheetImage = sheet && sheet.status === "done" && sheet.accepted && sheet.image ? sheet.image : null;
  const generated = await deps.image.generate({
    prompt: buildScenePrompt(scene, style, sheetImage !== null),
    refs: sheetImage ? [sheetImage] : [],
    timeoutMs: IMAGE_TIMEOUT_MS,
  });
  if (!generated.ok) return settleFailed(generated.code);

  const webp = await toWebp(generated.data.png);
  const written = await s.illustration.settle(id, startedAt, {
    status: "done",
    image: webp,
    modelId: generated.data.modelId,
  });
  if (!written) {
    // Either a newer run owns the row or the job was deleted mid-run.
    log({ outcome: "late", reason: null, modelId: generated.data.modelId });
    if (!(await s.opportunity.getById(opportunityId))) return fail("not_found", messageFor("not_found"));
    return ok("done");
  }
  log({ outcome: "done", reason: null, modelId: generated.data.modelId });
  return ok("done");
}

/**
 * The only thing ever handed to `after()`. It never throws and never leaves
 * the row `pending`: the error is logged by name only and the row is settled
 * `failed`, still guarded by `startedAt`.
 */
export async function illustrateSafely(
  s: Scoped,
  opportunityId: string,
  style: IllustrationStyle,
  deps: IllustrateDeps,
): Promise<void> {
  // This run's own claim, captured before anything can throw, so a late
  // failure never settles a newer run's row.
  let claim: { id: string; startedAt: Date } | null = null;
  try {
    const row = await s.illustration.get(opportunityId, style);
    if (row && row.status === "pending") claim = { id: row.id, startedAt: row.startedAt };
    await illustrateOpportunity(s, opportunityId, style, deps);
  } catch (error) {
    logIllustrationError(opportunityId, style, error);
    try {
      if (claim) await s.illustration.settle(claim.id, claim.startedAt, { status: "failed", error: "run_error" });
    } catch (secondError) {
      logIllustrationError(opportunityId, style, secondError);
    }
  }
}
