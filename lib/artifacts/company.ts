import { type Result, ok, fail } from "@/lib/result";
import type { Scoped } from "@/lib/db/scoped";
import { uniqueSlug } from "@/lib/pipeline/slug";
import { keyFromTitle, normalizeBody, utf8Bytes } from "@/lib/artifacts/normalize";
import { applyUpserts, type UpsertResult } from "@/lib/artifacts/upsert";
import { saveEditInScope, type EditOutcome } from "@/lib/artifacts/edit";
import { KEY_PATTERN, MAX_ARTIFACT_BYTES } from "@/lib/bridge/wire";
import { checkStorageQuota } from "@/lib/quota/storage";
import { assertNotSuspended } from "@/lib/credits/suspension";

// Company-only entry points for the company page: the same planUpsert and
// edit path as a job's documents, with only the company row locked and only
// the three company-wide kinds.
export const COMPANY_KINDS = ["research", "fit_brief", "people_notes"] as const;
export type CompanyKind = (typeof COMPANY_KINDS)[number];

const COMPANY_KINDS_MESSAGE = "Only research, fit briefs and people notes can live on a company.";

function isCompanyKind(kind: string): kind is CompanyKind {
  return (COMPANY_KINDS as readonly string[]).includes(kind);
}

export async function saveCompanyArtifactEdit(
  s: Scoped,
  companyId: string,
  key: string,
  bodyMd: string,
  baseVersion: number,
  now?: Date,
): Promise<Result<EditOutcome, "not_found" | "artifact_not_found" | "invalid">> {
  const resolvedNow = now ?? new Date();
  return s.transaction(async (tx) => {
    const company = await tx.company.lockById(companyId);
    if (!company) return fail("not_found", "This company no longer exists.");
    return saveEditInScope(tx, { companyId: company.id }, key, bodyMd, baseVersion, resolvedNow);
  });
}

export type CompanyPasteInput = {
  target: { mode: "new" } | { mode: "version"; key: string };
  title: string;
  kind: string;
  bodyMd: string;
};

export async function pasteCompanyArtifact(
  s: Scoped,
  companyId: string,
  input: CompanyPasteInput,
  now?: Date,
): Promise<Result<UpsertResult & { title: string }, "not_found" | "artifact_not_found" | "invalid" | "quota_storage" | "suspended">> {
  const resolvedNow = now ?? new Date();
  if (!isCompanyKind(input.kind)) return fail("invalid", COMPANY_KINDS_MESSAGE);
  if (normalizeBody(input.bodyMd).length === 0) return fail("invalid", "Paste some markdown.");
  if (utf8Bytes(input.bodyMd) > MAX_ARTIFACT_BYTES) return fail("invalid", "Keep the markdown under 1 MB.");

  const suspended = await assertNotSuspended(s);
  if (!suspended.ok) return fail(suspended.code, suspended.message);
  const quota = await checkStorageQuota(s, { addBytes: utf8Bytes(input.bodyMd), now: resolvedNow });
  if (!quota.ok) return fail(quota.code, quota.message);

  return s.transaction(async (tx) => {
    const company = await tx.company.lockById(companyId);
    if (!company) return fail("not_found", "This company no longer exists.");

    let key: string;
    if (input.target.mode === "new") {
      const derived = keyFromTitle(input.title);
      key = uniqueSlug(KEY_PATTERN.test(derived) ? derived : "document", await tx.artifact.listKeys({ companyId: company.id }));
    } else {
      key = input.target.key;
      if (!(await tx.artifact.getLatest({ companyId: company.id }, key))) {
        return fail("artifact_not_found", "This document no longer exists.");
      }
    }

    const outcome = await applyUpserts(
      tx,
      { opportunity: null, companyId: company.id, stages: [] },
      [{ key, kind: input.kind, title: input.title, scope: "company", stage: null, bodyMd: input.bodyMd }],
      { origin: "pasted", dryRun: false, now: resolvedNow },
    );
    return ok({ ...outcome.results[0], title: input.title });
  });
}
