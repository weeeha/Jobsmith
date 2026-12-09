import { type Result, ok, fail } from "@/lib/result";
import type { Scoped, ArtifactScopeRef } from "@/lib/db/scoped";
import type { DocRef } from "./tabs";
import { normalizeBody, hashBody, utf8Bytes } from "./normalize";
import { planUpsert } from "./plan";
import { MAX_ARTIFACT_BYTES } from "@/lib/bridge/wire";
import { runVersionHooks } from "./hooks";

export type EditOutcome = { status: "edited" | "versioned" | "unchanged"; version: number; title: string };
export type EditError = "artifact_not_found" | "invalid";

// The caller already holds every lock it needs (a job edit: the opportunity
// row, and the company row for a company document; a company-only edit: the
// company row) and passes its transaction handle.
export async function saveEditInScope(
  tx: Scoped,
  scopeRef: ArtifactScopeRef,
  key: string,
  bodyMd: string,
  baseVersion: number,
  now: Date,
): Promise<Result<EditOutcome, EditError>> {
  const versions = await tx.artifact.listVersions(scopeRef, key);
  if (versions.length === 0) {
    return fail("artifact_not_found", "This document no longer exists.");
  }
  const latest = versions[versions.length - 1];

  const normalized = normalizeBody(bodyMd);
  if (normalized.length === 0) {
    return fail("invalid", "The document cannot be empty.");
  }
  if (utf8Bytes(normalized) > MAX_ARTIFACT_BYTES) {
    return fail("invalid", "Keep the markdown under 1 MB.");
  }
  const hash = hashBody(normalized);

  const plan = planUpsert(
    versions,
    { origin: "manual", kind: latest.kind, title: latest.title, stageId: latest.stageId, bodyMd: normalized, hash, baseVersion },
    now,
  );

  // The pre-edit body is the merge base for carrying edits forward. It is
  // read inside the transaction, after the locks, so a concurrent save
  // cannot change it between the read and the write.
  const loaded = (await tx.artifact.getVersion(scopeRef, key, latest.version))!;

  if (plan.status === "edited") {
    const edited = await tx.artifact.update(plan.id, {
      ...plan.patch,
      ...(loaded.sourceBodyMd === null ? { sourceBodyMd: loaded.bodyMd } : {}),
    });
    if (edited) await runVersionHooks(tx, { row: edited, status: "edited", origin: "manual" }, now);
    return ok({ status: "edited", version: latest.version, title: latest.title });
  }
  if (plan.status === "versioned") {
    const inserted = await tx.artifact.insert({
      opportunityId: "opportunityId" in scopeRef ? scopeRef.opportunityId : null,
      companyId: "companyId" in scopeRef ? scopeRef.companyId : null,
      stageId: plan.insert.stageId,
      key: key,
      version: plan.insert.version,
      kind: plan.insert.kind,
      title: plan.insert.title,
      bodyMd: plan.insert.bodyMd,
      sourceBodyMd: loaded.bodyMd,
      contentHash: plan.insert.contentHash,
      sourceHash: plan.insert.sourceHash,
      origin: plan.insert.origin,
      editedAt: plan.insert.editedAt,
    });
    await runVersionHooks(tx, { row: inserted, status: "versioned", origin: "manual" }, now);
    return ok({ status: "versioned", version: plan.insert.version, title: plan.insert.title });
  }
  // "unchanged": manual origin never reaches "created" (versions is
  // non-empty, checked above) or "updated" (manual short-circuits before
  // the metadata-patch rule), so this is the only remaining case.
  return ok({ status: "unchanged", version: latest.version, title: latest.title });
}

export async function saveArtifactEdit(
  s: Scoped,
  opportunityId: string,
  ref: DocRef,
  bodyMd: string,
  baseVersion: number,
  now?: Date,
): Promise<Result<EditOutcome, "not_found" | EditError>> {
  const resolvedNow = now ?? new Date();

  return s.transaction(async (tx) => {
    const opportunity = await tx.opportunity.lockById(opportunityId);
    if (!opportunity) {
      return fail("not_found", "This job no longer exists.");
    }

    if (ref.scope === "company") {
      await tx.company.lockById(opportunity.companyId);
    }

    const scopeRef = ref.scope === "opportunity" ? { opportunityId: opportunity.id } : { companyId: opportunity.companyId };
    return saveEditInScope(tx, scopeRef, ref.key, bodyMd, baseVersion, resolvedNow);
  });
}
