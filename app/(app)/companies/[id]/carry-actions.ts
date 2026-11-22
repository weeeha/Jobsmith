"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { carryEditsForward, type CarryInput } from "@/lib/artifacts/carry";
import { KEY_PATTERN } from "@/lib/bridge/wire";
import { documentHrefForCompany } from "@/lib/compare/links";
import { carryInputSchema } from "@/lib/compare/carry-input";
import { messageFor } from "@/lib/pipeline/messages";
import type { CarryActionResult } from "@/components/compare/carry-types";

function failure(code: "not_found" | "artifact_not_found" | "invalid"): CarryActionResult {
  return { ok: false, code, message: messageFor(code) };
}

export async function carryCompanyEditsAction(
  companyId: string,
  docKey: string,
  input: CarryInput,
): Promise<CarryActionResult> {
  const user = await requireUser();
  if (!z.uuid().safeParse(companyId).success) return failure("not_found");
  if (!KEY_PATTERN.test(docKey)) return failure("artifact_not_found");
  const parsed = carryInputSchema.safeParse(input);
  if (!parsed.success) return failure("invalid");

  const s = scopedFor(user.id);
  const company = await s.company.getById(companyId);
  if (!company) return failure("not_found");

  const result = await carryEditsForward(s, { companyId }, docKey, parsed.data as CarryInput);
  if (!result.ok) return { ok: false, code: result.code, message: result.message };

  revalidatePath(`/companies/${companyId}`);
  for (const slug of await s.opportunity.listSlugsForCompany(companyId)) revalidatePath(`/jobs/${slug}`);

  return {
    ok: true,
    status: result.data.status,
    version: result.data.version,
    href: await documentHrefForCompany(s, companyId, docKey),
  };
}
