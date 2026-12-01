import { type Result, ok, fail } from "@/lib/result";
import type { Scoped, ArtifactScopeRef } from "@/lib/db/scoped";
import { buildCarryModel, canCarry } from "@/lib/compare/carry-model";
import { applyChoices, type Choices } from "@/lib/compare/choices";
import { saveEditInScope } from "./edit";
import { logCarry } from "./carry-log";

export type CarryInput = { fromVersion: number; ontoVersion: number; fromHash: string; ontoHash: string; choices: Choices };
export type CarryError = "not_found" | "artifact_not_found" | "not_offered" | "stale" | "unresolved" | "invalid";
export type CarryOutcome = { status: "edited" | "versioned" | "unchanged"; version: number; mode: "three_way" | "two_way" };

// Writes the person's edits from version `fromVersion` onto the newer
// `ontoVersion` as one in-app edit of it. A stale or unresolved call writes
// nothing. Lock order is the one every other writer uses: opportunity, then
// company.
export async function carryEditsForward(
  s: Scoped,
  scopeRef: ArtifactScopeRef,
  key: string,
  input: CarryInput,
  now: Date = new Date(),
): Promise<Result<CarryOutcome, CarryError>> {
  return s.transaction(async (tx) => {
    if ("companyId" in scopeRef) {
      const company = await tx.company.lockById(scopeRef.companyId);
      if (!company) return fail("not_found", "This company no longer exists.");
    } else {
      const opportunity = await tx.opportunity.lockById(scopeRef.opportunityId);
      if (!opportunity) return fail("not_found", "This job no longer exists.");
    }

    const versions = await tx.artifact.listVersions(scopeRef, key);
    if (versions.length === 0) return fail("artifact_not_found", "This document no longer exists.");

    const from = await tx.artifact.getVersion(scopeRef, key, input.fromVersion);
    const onto = await tx.artifact.getVersion(scopeRef, key, input.ontoVersion);
    if (!from || !onto) return fail("artifact_not_found", "This document no longer exists.");

    if (from.contentHash !== input.fromHash || onto.contentHash !== input.ontoHash) {
      return fail("stale", "The document changed since you opened this. Reload and try again.");
    }
    const latest = versions[versions.length - 1];
    if (latest.version !== onto.version) {
      return fail("stale", "A newer version exists. Reload and try again.");
    }
    if (!canCarry(versions, input.fromVersion, input.ontoVersion)) {
      return fail("not_offered", "These edits cannot be carried onto that version.");
    }

    const model = buildCarryModel(from, onto);
    const merged = applyChoices(model.chunks, input.choices);
    if (!merged.ok) return fail("unresolved", merged.message);

    const saved = await saveEditInScope(tx, scopeRef, key, merged.data.body, input.ontoVersion, now);
    if (!saved.ok) return fail(saved.code === "invalid" ? "invalid" : "artifact_not_found", saved.message);

    logCarry(globalThis.crypto.randomUUID(), {
      fromId: from.id,
      ontoId: onto.id,
      mode: model.mode,
      chunks: model.chunks.length,
      conflicts: model.open,
      status: saved.data.status,
    });
    return ok({ status: saved.data.status, version: saved.data.version, mode: model.mode });
  });
}
