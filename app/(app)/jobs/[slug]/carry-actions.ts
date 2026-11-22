"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { carryEditsForward, type CarryInput } from "@/lib/artifacts/carry";
import { KEY_PATTERN } from "@/lib/bridge/wire";
import { kindInfo } from "@/lib/artifacts/kinds";
import { documentHrefForCompany, documentHrefForJob } from "@/lib/compare/links";
import { carryInputSchema } from "@/lib/compare/carry-input";
import { messageFor } from "@/lib/pipeline/messages";
import type { CarryActionResult } from "@/components/compare/carry-types";

function failure(code: "not_found" | "artifact_not_found" | "invalid"): CarryActionResult {
  return { ok: false, code, message: messageFor(code) };
}

export async function carryJobEditsAction(
  slug: string,
  docKey: string,
  scope: "opportunity" | "company",
  input: CarryInput,
): Promise<CarryActionResult> {
  const user = await requireUser();
  if (scope !== "opportunity" && scope !== "company") return failure("invalid");
  if (!KEY_PATTERN.test(docKey)) return failure("artifact_not_found");
  const parsed = carryInputSchema.safeParse(input);
  if (!parsed.success) return failure("invalid");

  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getBySlug(slug);
  if (!opportunity) return failure("not_found");

  const scopeRef = scope === "company" ? { companyId: opportunity.companyId } : { opportunityId: opportunity.id };
  const result = await carryEditsForward(s, scopeRef, docKey, parsed.data as CarryInput);
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath(`/jobs/${opportunity.slug}`);
  if (scope === "company") {
    for (const other of await s.opportunity.listSlugsForCompany(opportunity.companyId)) {
      if (other !== opportunity.slug) revalidatePath(`/jobs/${other}`);
    }
  }

  const latest = await s.artifact.getLatest(scopeRef, docKey);
  const tab = latest ? kindInfo(latest.kind).tab : "documents";
  return {
    ok: true,
    status: result.data.status,
    version: result.data.version,
    href:
      scope === "company"
        ? await documentHrefForCompany(s, opportunity.companyId, docKey)
        : documentHrefForJob(opportunity.slug, { scope, key: docKey }, tab),
  };
}
