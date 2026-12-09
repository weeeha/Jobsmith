import { type Result, ok, fail } from "@/lib/result";
import type { Scoped } from "@/lib/db/scoped";
import type { DebriefVia } from "@/lib/debrief/values";
import { KEY_PATTERN, MAX_ARTIFACT_BYTES } from "@/lib/bridge/wire";
import type { ArtifactKind } from "./kinds";
import { normalizeBody, hashBody, utf8Bytes } from "./normalize";
import { planUpsert } from "./plan";
import { runVersionHooks } from "./hooks";

export type ManualVersionInput = {
  key: string;
  kind: ArtifactKind;
  title: string;
  stageId: string | null;
  bodyMd: string;
  fork?: boolean;
  baseVersion?: number;
  via?: DebriefVia;
};

export type ManualVersionOutcome = {
  status: "created" | "versioned" | "edited" | "unchanged";
  version: number;
  artifactId: string;
};

// Writes a document of this job as a person's own version, then runs the
// version hooks. The caller passes its transaction; the job row is locked here.
export async function writeManualVersion(
  tx: Scoped,
  opportunityId: string,
  input: ManualVersionInput,
  now: Date,
): Promise<Result<ManualVersionOutcome, "not_found" | "invalid">> {
  if (!KEY_PATTERN.test(input.key)) return fail("invalid", `"${input.key}" is not a valid document key.`);
  const bodyMd = normalizeBody(input.bodyMd);
  if (bodyMd.length === 0) return fail("invalid", "The document cannot be empty.");
  if (utf8Bytes(bodyMd) > MAX_ARTIFACT_BYTES) return fail("invalid", "Keep the markdown under 1 MB.");

  const opportunity = await tx.opportunity.lockById(opportunityId);
  if (!opportunity) return fail("not_found", "This job no longer exists.");

  const ref = { opportunityId: opportunity.id };
  const versions = await tx.artifact.listVersions(ref, input.key);
  const latestMeta = versions[versions.length - 1];
  const plan = planUpsert(
    versions,
    {
      origin: "manual",
      kind: input.kind,
      title: input.title,
      stageId: input.stageId,
      bodyMd,
      hash: hashBody(bodyMd),
      baseVersion: input.baseVersion,
      fork: input.fork,
    },
    now,
  );

  switch (plan.status) {
    case "created":
    case "versioned": {
      // The body the version started from, so a later push can still be told
      // apart from the edit and edits can be carried forward.
      const previous = plan.status === "versioned" ? await tx.artifact.getLatest(ref, input.key) : null;
      const row = await tx.artifact.insert({
        opportunityId: opportunity.id,
        companyId: null,
        stageId: plan.insert.stageId,
        key: input.key,
        version: plan.insert.version,
        kind: plan.insert.kind,
        title: plan.insert.title,
        bodyMd: plan.insert.bodyMd,
        ...(previous ? { sourceBodyMd: previous.bodyMd } : {}),
        contentHash: plan.insert.contentHash,
        sourceHash: plan.insert.sourceHash,
        origin: plan.insert.origin,
        editedAt: plan.insert.editedAt,
      });
      await runVersionHooks(tx, { row, status: plan.status, origin: "manual", via: input.via }, now);
      return ok({ status: plan.status, version: row.version, artifactId: row.id });
    }
    case "edited": {
      const previous = await tx.artifact.getLatest(ref, input.key);
      const row = await tx.artifact.update(plan.id, {
        ...plan.patch,
        ...(previous && previous.sourceBodyMd === null ? { sourceBodyMd: previous.bodyMd } : {}),
      });
      if (!row) return fail("not_found", "This document no longer exists.");
      await runVersionHooks(tx, { row, status: "edited", origin: "manual", via: input.via }, now);
      return ok({ status: "edited", version: row.version, artifactId: row.id });
    }
    default:
      // "updated" cannot come from a manual intent, so this is "unchanged".
      return ok({ status: "unchanged", version: latestMeta.version, artifactId: latestMeta.id });
  }
}
