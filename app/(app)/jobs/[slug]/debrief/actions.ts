"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { saveDebriefDocument, setDebriefStage } from "@/lib/debrief/save";
import { decideGroup, decideSuggestion, editSuggestion, markReviewed, setOccurredAt } from "@/lib/debrief/review";
import { applyDebrief } from "@/lib/debrief/apply";
import { deleteDebrief } from "@/lib/debrief/delete";
import { debriefMessageFor } from "@/lib/debrief/messages";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { quickFormSchema } from "@/lib/debrief/render";
import { SUGGESTION_KINDS, type ApplyCounts, type ApplyError, type SuggestionKind } from "@/lib/debrief/values";

type ActionResult<T> = Result<T, string>;

const idSchema = z.uuid();
const decisionSchema = z.enum(["accept", "reject", "reset"]);
const kindSchema = z.enum(SUGGESTION_KINDS);

const failWith = (code: string): Result<never, string> => fail(code, debriefMessageFor(code));
const notFound = () => failWith("not_found");

// Home lists debriefs to review, so every write that changes what is
// waiting there refreshes it along with the job and the review page.
function refresh(slug: string, debriefId: string | null) {
  revalidatePath(`/jobs/${slug}`);
  if (debriefId) revalidatePath(`/jobs/${slug}/debrief/${debriefId}`);
  revalidatePath("/");
}

// The opportunity and its slug come from the debrief row, never from the
// client, so a tampered id can only reach this user's own rows.
async function resolveDebrief(s: Scoped, debriefId: string) {
  if (!idSchema.safeParse(debriefId).success) return null;
  const debrief = await s.debrief.getById(debriefId);
  if (!debrief) return null;
  const opportunity = await s.opportunity.getById(debrief.opportunityId);
  return opportunity ? { debrief, opportunityId: opportunity.id, slug: opportunity.slug } : null;
}

// A suggestion may sit on any version row of the debrief's document, since
// the review shows them together.
async function suggestionBelongs(s: Scoped, debriefId: string, suggestionId: string): Promise<boolean> {
  if (!idSchema.safeParse(suggestionId).success) return false;
  const debrief = await s.debrief.getById(debriefId);
  if (!debrief) return false;
  const rows = await s.debrief.listForDocument(debrief.opportunityId, debrief.artifactKey);
  const row = await s.debriefSuggestion.getById(suggestionId);
  return row !== null && rows.some((r) => r.id === row.debriefId);
}

function textField(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

export async function saveDebriefAction(
  opportunityId: string,
  _prev: unknown,
  formData: FormData,
): Promise<ActionResult<{ debriefId: string; slug: string }>> {
  const user = await requireUser();
  if (!idSchema.safeParse(opportunityId).success) return notFound();
  const s = scopedFor(user.id);

  let form = null;
  const rawForm = textField(formData, "form").trim();
  if (rawForm !== "") {
    let json: unknown;
    try {
      json = JSON.parse(rawForm);
    } catch {
      return failWith("invalid");
    }
    const parsed = quickFormSchema.safeParse(json);
    if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? debriefMessageFor("invalid"));
    form = parsed.data;
  }
  const stageId = textField(formData, "stageId");
  const formAbove = ["true", "on", "1"].includes(textField(formData, "formAbove"));

  const saved = await saveDebriefDocument(s, opportunityId, {
    stageId: stageId === "" ? null : stageId,
    form,
    text: textField(formData, "text"),
    formAbove,
  });
  if (!saved.ok) return failWith(saved.code);
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity) return notFound();
  refresh(opportunity.slug, saved.data.debriefId);
  return ok({ debriefId: saved.data.debriefId, slug: opportunity.slug });
}

export async function decideSuggestionAction(
  debriefId: string,
  suggestionId: string,
  decision: "accept" | "reject" | "reset",
): Promise<ActionResult<null>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const parsed = decisionSchema.safeParse(decision);
  if (!parsed.success) return failWith("invalid");
  if (!(await suggestionBelongs(s, debriefId, suggestionId))) return failWith("suggestion_gone");
  const result = await decideSuggestion(s, suggestionId, parsed.data);
  if (!result.ok) return failWith(result.code === "not_found" ? "suggestion_gone" : result.code);
  refresh(found.slug, debriefId);
  return ok(null);
}

export async function acceptGroupAction(debriefId: string, kind: SuggestionKind): Promise<ActionResult<{ accepted: number }>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const parsed = kindSchema.safeParse(kind);
  if (!parsed.success) return failWith("invalid");
  const result = await decideGroup(s, debriefId, parsed.data);
  if (!result.ok) return failWith(result.code);
  refresh(found.slug, debriefId);
  return ok(result.data);
}

export async function editSuggestionAction(
  debriefId: string,
  suggestionId: string,
  payload: unknown,
): Promise<ActionResult<null>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  if (!(await suggestionBelongs(s, debriefId, suggestionId))) return failWith("suggestion_gone");
  const result = await editSuggestion(s, suggestionId, payload);
  // A payload that fails its schema says which field, so its message goes back as is.
  if (!result.ok && result.code === "invalid") return fail("invalid", result.message);
  if (!result.ok) return failWith(result.code === "not_found" ? "suggestion_gone" : result.code);
  refresh(found.slug, debriefId);
  return ok(null);
}

export type AppliedDebrief = {
  counts: ApplyCounts;
  skipped: { suggestionId: string; code: ApplyError; reason: string }[];
  nextActionSet: boolean;
  added: { bankKey: string; number: number; questionKey: string }[];
  slug: string;
};

export async function applyDebriefAction(debriefId: string): Promise<ActionResult<AppliedDebrief>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const result = await applyDebrief(s, debriefId);
  if (!result.ok) return failWith(result.code);
  refresh(found.slug, debriefId);
  const skipped = result.data.skipped.map((row) => ({ ...row, reason: DEBRIEF_COPY.review.skipReasons[row.code] }));
  return ok({ ...result.data, skipped, slug: found.slug });
}

export async function markReviewedAction(debriefId: string): Promise<ActionResult<null>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const result = await markReviewed(s, debriefId);
  if (!result.ok) return failWith(result.code);
  refresh(found.slug, debriefId);
  return ok(null);
}

export async function deleteDebriefAction(debriefId: string): Promise<ActionResult<{ slug: string }>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const result = await deleteDebrief(s, found.opportunityId, debriefId);
  if (!result.ok) return failWith(result.code);
  // The page the debrief lived on is gone, so only the job and Home refresh.
  refresh(found.slug, null);
  return ok({ slug: found.slug });
}

export async function setDebriefStageAction(debriefId: string, stageId: string): Promise<ActionResult<null>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  if (!idSchema.safeParse(stageId).success) return failWith("stage_not_found");
  const result = await setDebriefStage(s, found.opportunityId, debriefId, stageId);
  if (!result.ok) return failWith(result.code);
  refresh(found.slug, debriefId);
  return ok(null);
}

export async function setOccurredAtAction(debriefId: string, iso: string): Promise<ActionResult<null>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const found = await resolveDebrief(s, debriefId);
  if (!found) return notFound();
  const at = new Date(iso);
  if (typeof iso !== "string" || Number.isNaN(at.getTime())) return failWith("invalid");
  const result = await setOccurredAt(s, debriefId, at);
  if (!result.ok) return failWith(result.code);
  refresh(found.slug, debriefId);
  return ok(null);
}
