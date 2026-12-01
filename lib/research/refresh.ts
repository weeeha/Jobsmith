import { type Result, ok, fail } from "@/lib/result";
import type { Scoped, ArtifactScopeRef, ArtifactMeta } from "@/lib/db/scoped";
import type { ArtifactScope } from "@/lib/artifacts/values";
import { kindInfo } from "@/lib/artifacts/kinds";
import { REFRESH_KINDS, isRefreshKind, type RefreshKind } from "@/lib/research/kinds";
import { REFRESH_NOTE_MAX, setRefreshRequest, clearRefreshRequest } from "@/lib/artifacts/refresh-columns";
import { startGeneration, type GenerateDeps } from "@/lib/generate/start";
import { START_MESSAGES } from "@/lib/generate/messages";
import type { StartError } from "@/lib/generate/values";

// The only reader of the two refresh columns (through ArtifactMeta). The
// context document, the index, the CLI, Home and components get requests
// from listRefreshRequests and refreshRequestOf, so Bridge part two repoints
// this one module.
export { REFRESH_KINDS, type RefreshKind };

// Kinds Hosted can write in the app; one entry per task added after the beta.
export const REFRESH_TASKS = { fit_brief: "fit_brief" } as const;

export type RefreshRequest = {
  key: string;
  kind: RefreshKind;
  scope: ArtifactScope;
  version: number;
  requestedAt: Date;
  note: string;
};

export function refreshRequestOf(meta: ArtifactMeta): { at: Date; note: string } | null {
  if (!meta.refreshRequestedAt) return null;
  return { at: meta.refreshRequestedAt, note: meta.refreshNote ?? "" };
}

// A job scope locks the opportunity row, a company scope only the company row,
// matching the lock order of every other writer.
async function lockScope(tx: Scoped, scopeRef: ArtifactScopeRef): Promise<boolean> {
  if ("opportunityId" in scopeRef) return (await tx.opportunity.lockById(scopeRef.opportunityId)) !== null;
  return (await tx.company.lockById(scopeRef.companyId)) !== null;
}

async function latestOf(tx: Scoped, scopeRef: ArtifactScopeRef, key: string): Promise<ArtifactMeta | null> {
  const versions = await tx.artifact.listVersions(scopeRef, key);
  return versions.length === 0 ? null : versions[versions.length - 1];
}

export async function requestRefresh(
  s: Scoped,
  scopeRef: ArtifactScopeRef,
  key: string,
  input: { note: string | null; viewedVersion?: number },
  now: Date = new Date(),
): Promise<Result<{ version: number; movedFrom: number | null }, "not_found" | "artifact_not_found" | "not_refreshable" | "invalid">> {
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note !== null && note.length > REFRESH_NOTE_MAX) {
    return fail("invalid", `Keep the note under ${REFRESH_NOTE_MAX} characters.`);
  }

  return s.transaction(async (tx) => {
    if (!(await lockScope(tx, scopeRef))) return fail("not_found", "This job no longer exists.");
    const latest = await latestOf(tx, scopeRef, key);
    if (!latest) return fail("artifact_not_found", "This document no longer exists.");
    if (!isRefreshKind(latest.kind)) {
      return fail("not_refreshable", `${kindInfo(latest.kind).label} documents cannot be refreshed.`);
    }
    await setRefreshRequest(tx, latest.id, now, note);
    const moved = input.viewedVersion !== undefined && input.viewedVersion !== latest.version;
    return ok({ version: latest.version, movedFrom: moved ? input.viewedVersion! : null });
  });
}

export async function cancelRefresh(
  s: Scoped,
  scopeRef: ArtifactScopeRef,
  key: string,
): Promise<Result<null, "not_found" | "artifact_not_found" | "nothing_to_cancel">> {
  return s.transaction(async (tx) => {
    if (!(await lockScope(tx, scopeRef))) return fail("not_found", "This job no longer exists.");
    const latest = await latestOf(tx, scopeRef, key);
    if (!latest) return fail("artifact_not_found", "This document no longer exists.");
    if (!refreshRequestOf(latest)) return fail("nothing_to_cancel", "There is no refresh request to cancel.");
    await clearRefreshRequest(tx, latest.id);
    return ok(null);
  });
}

// Latest versions of the job's and the company's documents that carry a
// request; job first, then company, each by key.
export async function listRefreshRequests(
  s: Scoped,
  scope: { opportunityId: string; companyId: string },
): Promise<RefreshRequest[]> {
  const [job, company] = await Promise.all([
    s.artifact.listLatestForOpportunity(scope.opportunityId),
    s.artifact.listLatestForCompany(scope.companyId),
  ]);
  const collect = (metas: ArtifactMeta[], scopeName: ArtifactScope): RefreshRequest[] =>
    metas
      .flatMap((m) => {
        const req = refreshRequestOf(m);
        return req && isRefreshKind(m.kind)
          ? [{ key: m.key, kind: m.kind, scope: scopeName, version: m.version, requestedAt: req.at, note: req.note }]
          : [];
      })
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return [...collect(job, "opportunity"), ...collect(company, "company")];
}

/**
 * Starts Hosted's fit_brief run for a job: the run, its credits, polling and
 * the generated version are Hosted's. The note a person wrote for a request is
 * not passed, since the run reads the job's own inputs. `reused` is true when
 * the same run was already going, so the caller queues the work once.
 */
export async function startFitBriefRefresh(
  s: Scoped,
  deps: GenerateDeps,
  opportunityId: string,
): Promise<Result<{ runId: string; reused: boolean }, StartError>> {
  const started = await startGeneration(s, { task: REFRESH_TASKS.fit_brief, opportunityId }, deps);
  if (!started.ok) return fail(started.code, START_MESSAGES[started.code]);
  return ok({ runId: started.data.generationId, reused: started.data.reused });
}
