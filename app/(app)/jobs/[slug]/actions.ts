"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import type { Scoped } from "@/lib/db/scoped";
import { addStage, renameStage, reorderStages, skipStage, unskipStage, removeStage } from "@/lib/pipeline/stages";
import { scheduleStage, setStageOutcome } from "@/lib/pipeline/schedule";
import { setNextAction, setNextActionSchema, completeNextAction } from "@/lib/pipeline/next-action";
import { updateOpportunityDetails, updateOpportunityDetailsSchema, markOpportunityReviewed } from "@/lib/pipeline/details";
import { updateCompany, updateCompanySchema } from "@/lib/companies/edit";
import { addPersonToOpportunity, updateLinkedPerson, unlinkPerson, personInputSchema } from "@/lib/people";
import { addNote, addNoteSchema } from "@/lib/pipeline/notes";
import { opportunityIdSchema, stageIdSchema } from "@/lib/pipeline/action-schemas";
import { renameStageFormSchema, addStageFormSchema, stageDetailFormSchema } from "@/lib/pipeline/stage-forms";
import { messageFor } from "@/lib/pipeline/messages";
import { fieldErrorsFromZod, type FormState } from "@/lib/forms/state";
import type { StageFormat } from "@/lib/pipeline/values";
import { fail, ok, type Result } from "@/lib/result";
import { markResearched } from "@/lib/pipeline/research";
import { fitDeps } from "@/lib/fit/deps";
import { queueFitScoring, scoreSafely, type FitRun } from "@/lib/fit/score-opportunity";
import { illustrateDeps, type IllustrateDeps } from "@/lib/illustrate/deps";
import { illustrateSafely, queueIllustration, startOfUtcDay } from "@/lib/illustrate/run";
import { ILLUSTRATION_STYLES, isStalePending, type IllustrationStatus, type IllustrationStyle } from "@/lib/illustrate/values";
import { getPreferences, saveIllustrationStyle } from "@/lib/preferences/save";

// A blank optional field on the Edit details form means "clear this
// column" - it is sent as `null`, not swallowed into `undefined` ("leave
// unchanged"), so a wrong posting link or pay figure can actually be
// removed, not just replaced. See lib/pipeline/details.ts for the matching
// schema change; roleTitle has no clearing gesture, so it is read as a
// plain (possibly blank, and then rejected) string instead.
function blankToNull(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  return value;
}

// A blank value means "clear this field" (null, same as blankToNull above).
// A non-blank value that fails to parse is passed through as NaN rather than
// folded into that same null - null already means "clear it" to the schema
// below, so treating unparseable text the same way would silently wipe the
// field instead of rejecting the bad input. updateOpportunityDetailsSchema's
// compMin/compMax reject NaN on their own (a plain z.number() check), so this
// still reaches the user as a normal field error.
function numberBlankToNull(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  return Number(value);
}

async function revalidateJob(s: Scoped, opportunityId: string) {
  const opportunity = await s.opportunity.getById(opportunityId);
  revalidatePath("/board");
  if (opportunity) revalidatePath(`/jobs/${opportunity.slug}`);
}

const opportunityAndStageIdSchema = z.object({ opportunityId: opportunityIdSchema, stageId: stageIdSchema });

export async function skipStageAction(opportunityId: string, stageId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = opportunityAndStageIdSchema.safeParse({ opportunityId, stageId });
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await skipStage(s, opportunityId, stageId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

export async function unskipStageAction(opportunityId: string, stageId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = opportunityAndStageIdSchema.safeParse({ opportunityId, stageId });
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await unskipStage(s, opportunityId, stageId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

export async function removeStageAction(opportunityId: string, stageId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = opportunityAndStageIdSchema.safeParse({ opportunityId, stageId });
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await removeStage(s, opportunityId, stageId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

const reorderIdsSchema = z.object({ opportunityId: opportunityIdSchema, orderedIds: z.array(stageIdSchema).min(1) });

export async function reorderStagesAction(opportunityId: string, orderedIds: string[]): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = reorderIdsSchema.safeParse({ opportunityId, orderedIds });
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await reorderStages(s, opportunityId, orderedIds);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

export async function completeNextActionAction(opportunityId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = opportunityIdSchema.safeParse(opportunityId);
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await completeNextAction(s, opportunityId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

export async function renameStageAction(
  opportunityId: string,
  stageId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const idsParsed = opportunityAndStageIdSchema.safeParse({ opportunityId, stageId });
  if (!idsParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = renameStageFormSchema.safeParse({ label: formData.get("label") });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await renameStage(s, opportunityId, stageId, parsed.data.label);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function addStageAction(opportunityId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = addStageFormSchema.safeParse({ kind: formData.get("kind"), label: formData.get("label") });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await addStage(s, opportunityId, parsed.data.kind, parsed.data.label);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function saveStageDetailAction(
  opportunityId: string,
  stageId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const idsParsed = opportunityAndStageIdSchema.safeParse({ opportunityId, stageId });
  if (!idsParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = stageDetailFormSchema.safeParse({
    scheduledAt: formData.get("scheduledAt") ?? "",
    format: formData.get("format") ?? "",
    outcomeMd: formData.get("outcomeMd") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  let scheduledAt: Date | null = null;
  if (parsed.data.scheduledAt !== "") {
    scheduledAt = new Date(parsed.data.scheduledAt);
    if (Number.isNaN(scheduledAt.getTime())) {
      return {
        ok: false,
        code: "invalid",
        message: messageFor("invalid"),
        fieldErrors: { scheduledAt: "Enter a real date and time." },
      };
    }
  }
  const format: StageFormat | null = parsed.data.format === "" ? null : parsed.data.format;
  const s = scopedFor(user.id);
  const scheduleResult = await scheduleStage(s, opportunityId, stageId, { scheduledAt, format });
  if (!scheduleResult.ok) return { ok: false, code: scheduleResult.code, message: messageFor(scheduleResult.code) };
  const outcomeResult = await setStageOutcome(s, opportunityId, stageId, parsed.data.outcomeMd);
  if (!outcomeResult.ok) return { ok: false, code: outcomeResult.code, message: messageFor(outcomeResult.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function setNextActionAction(
  opportunityId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const atRaw = String(formData.get("at") ?? "");
  const at = atRaw === "" ? null : new Date(atRaw);
  if (at !== null && Number.isNaN(at.getTime())) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: { at: "Enter a real date and time." } };
  }
  const parsed = setNextActionSchema.safeParse({ text: formData.get("text"), at });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await setNextAction(s, opportunityId, parsed.data);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function updateOpportunityDetailsAction(
  opportunityId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const raw = {
    // roleTitle has no clearing gesture in the UI (unlike every field
    // below): a blank submission must fail updateOpportunityDetailsSchema's
    // `.min(1)`, not silently become "leave unchanged" or "clear it" - the
    // column is NOT NULL.
    roleTitle: String(formData.get("roleTitle") ?? ""),
    location: blankToNull(formData.get("location")),
    workMode: blankToNull(formData.get("workMode")),
    sourceUrl: blankToNull(formData.get("sourceUrl")),
    compMin: numberBlankToNull(formData.get("compMin")),
    compMax: numberBlankToNull(formData.get("compMax")),
    compCurrency: blankToNull(formData.get("compCurrency")),
    compNote: blankToNull(formData.get("compNote")),
    myAsk: blankToNull(formData.get("myAsk")),
  };
  const parsed = updateOpportunityDetailsSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await updateOpportunityDetails(s, opportunityId, parsed.data);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

const opportunityAndCompanyIdSchema = z.object({ opportunityId: opportunityIdSchema, companyId: z.uuid() });

// The Edit company dialog has no separate "clear" control either, same as
// Edit details above - every field is blankToNull, not `|| undefined`, so a
// blanked field actually clears the column (lib/companies/edit.ts's
// updateCompanySchema accepts null for exactly that reason).
export async function updateCompanyAction(
  companyId: string,
  opportunityId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  // companyId flows straight into s.company.getById's raw uuid comparison -
  // unvalidated, a malformed id throws a Postgres error instead of
  // returning a Result, the same class of gap unlinkPersonAction's own
  // combined id check already closes for linkId.
  const idsParsed = opportunityAndCompanyIdSchema.safeParse({ opportunityId, companyId });
  if (!idsParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const raw = {
    domain: blankToNull(formData.get("domain")),
    careersUrl: blankToNull(formData.get("careersUrl")),
    size: blankToNull(formData.get("size")),
    industry: blankToNull(formData.get("industry")),
    hq: blankToNull(formData.get("hq")),
    notesMd: blankToNull(formData.get("notesMd")),
  };
  const parsed = updateCompanySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await updateCompany(s, companyId, parsed.data);
  if (!result.ok) {
    // link_locked (a tracked company's link) and name_taken carry their own sentence.
    const message = result.code === "link_locked" || result.code === "name_taken" ? result.message : messageFor(result.code);
    return { ok: false, code: result.code, message };
  }
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

// Same reasoning as updateCompanyAction above - title, linkedinUrl,
// email and notesMd are blankToNull, not `|| undefined`, so
// editing a person can actually clear a previously-set field. name and role
// are read as plain strings (no clearing gesture, both required); stageId's
// own "" -> null mapping was already correct (an empty Select value already
// meant "no stage", never "leave unchanged" - there is no separate stageId
// on the person dialog's own defaultValue for "leave unchanged" to apply to).
function personInputFromFormData(formData: FormData) {
  const stageId = formData.get("stageId");
  return {
    name: formData.get("name"),
    title: blankToNull(formData.get("title")),
    linkedinUrl: blankToNull(formData.get("linkedinUrl")),
    email: blankToNull(formData.get("email")),
    notesMd: blankToNull(formData.get("notesMd")),
    role: formData.get("role"),
    stageId: stageId === "" || stageId === null ? null : stageId,
  };
}

export async function addPersonAction(opportunityId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = personInputSchema.safeParse(personInputFromFormData(formData));
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await addPersonToOpportunity(s, opportunityId, parsed.data);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function updatePersonAction(
  opportunityId: string,
  linkId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = personInputSchema.safeParse(personInputFromFormData(formData));
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await updateLinkedPerson(s, opportunityId, linkId, parsed.data);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function unlinkPersonAction(opportunityId: string, linkId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = z.object({ opportunityId: opportunityIdSchema, linkId: z.uuid() }).safeParse({ opportunityId, linkId });
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await unlinkPerson(s, opportunityId, linkId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

export async function addNoteAction(opportunityId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return { ok: false, code: "not_found", message: messageFor("not_found") };
  const parsed = addNoteSchema.safeParse({ body: formData.get("body") });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  const result = await addNote(s, opportunityId, parsed.data.body);
  if (!result.ok) return { ok: false, code: result.code, message: messageFor(result.code) };
  await revalidateJob(s, opportunityId);
  return { ok: true };
}

export async function markReviewedAction(opportunityId: string): Promise<Result<null, "not_found">> {
  const user = await requireUser();
  const parsed = opportunityIdSchema.safeParse(opportunityId);
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await markOpportunityReviewed(s, opportunityId);
  if (result.ok) await revalidateJob(s, opportunityId);
  return result;
}

// Awaited, not queued with after(): the button shows the result. The job
// page that hosts this action sets maxDuration to cover the model's timeout.
export async function scoreFitAction(opportunityId: string): Promise<Result<FitRun, "not_found" | "not_ready">> {
  const user = await requireUser();
  const parsed = opportunityIdSchema.safeParse(opportunityId);
  if (!parsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const deps = fitDeps();
  const readiness = await queueFitScoring(s, parsed.data, deps);
  if (readiness === "not_found") return fail("not_found", messageFor("not_found"));
  if (readiness !== "ready") return fail("not_ready", messageFor("not_ready"));
  const run = await scoreSafely(s, parsed.data, deps);
  if (run === null) return fail("not_found", messageFor("not_found"));
  await revalidateJob(s, parsed.data);
  return ok(run);
}

/** "Mark as researched": offered to everyone, on the Research tab and on Home. */
export async function markResearchedAction(opportunityId: string): Promise<Result<null, string>> {
  const user = await requireUser();
  if (!opportunityIdSchema.safeParse(opportunityId).success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const result = await markResearched(s, opportunityId, new Date());
  if (!result.ok) return fail(result.code, messageFor(result.code));
  revalidatePath("/");
  const job = await s.opportunity.getById(opportunityId);
  if (job) revalidatePath(`/jobs/${job.slug}`);
  return ok(null);
}

// ---------- illustrations ----------

export type IllustrationActionStatus = IllustrationStatus | "off" | "capped";

const illustrationStyleSchema = z.enum(ILLUSTRATION_STYLES);
const INVALID_STYLE = "That style does not exist.";

/**
 * Whether a drawing can be started now: "off" without drivers, "capped" at
 * the day's limit. Checked before a redraw clears the image it replaces.
 */
async function illustrationBlock(s: Scoped, deps: IllustrateDeps): Promise<"off" | "capped" | null> {
  if (deps.ai === null || deps.image === null) return "off";
  if ((await s.illustration.runsSince(startOfUtcDay(deps.now()))) >= deps.dailyCap) return "capped";
  return null;
}

/** Claims the row again with the given scene and queues the run when this call won it. */
async function redraw(
  s: Scoped,
  userId: string,
  opportunityId: string,
  style: IllustrationStyle,
  scene: null | "keep",
  deps: IllustrateDeps,
): Promise<IllustrationActionStatus> {
  const claim = await s.illustration.reclaim(opportunityId, style, scene, deps.now());
  if (claim.claimed) {
    after(() => illustrateSafely(scopedFor(userId), opportunityId, style, deps));
    return "pending";
  }
  return (await s.illustration.get(opportunityId, style))?.status ?? "pending";
}

export async function setIllustrationStyleAction(
  opportunityId: string,
  style: IllustrationStyle,
): Promise<Result<{ status: IllustrationActionStatus }, "not_found" | "invalid">> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return fail("not_found", messageFor("not_found"));
  const styleParsed = illustrationStyleSchema.safeParse(style);
  if (!styleParsed.success) return fail("invalid", INVALID_STYLE);
  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity || opportunity.status === "closed") return fail("not_found", messageFor("not_found"));

  // The style is saved first, so the choice sticks even when nothing can be
  // drawn right now (off, capped). The unique key makes a second call for the
  // same style find the first call's row.
  await s.opportunity.setIllustrationStyle(opportunityId, styleParsed.data);
  const deps = illustrateDeps();
  const queued = await queueIllustration(s, opportunityId, styleParsed.data, deps);
  if (queued === "not_found") return fail("not_found", messageFor("not_found"));
  await revalidateJob(s, opportunityId);
  if (queued === "off" || queued === "capped") return ok({ status: queued });
  if (queued === "queued") {
    after(() => illustrateSafely(scopedFor(user.id), opportunityId, styleParsed.data, deps));
    return ok({ status: "pending" });
  }
  const row = await s.illustration.get(opportunityId, styleParsed.data);
  return ok({ status: row?.status ?? "pending" });
}

export async function makeDefaultStyleAction(style: IllustrationStyle): Promise<Result<null, "invalid">> {
  const user = await requireUser();
  const parsed = illustrationStyleSchema.safeParse(style);
  if (!parsed.success) return fail("invalid", INVALID_STYLE);
  await saveIllustrationStyle(scopedFor(user.id), parsed.data);
  revalidatePath("/settings");
  return ok(null);
}

export async function redrawIllustrationAction(
  opportunityId: string,
  style: IllustrationStyle,
): Promise<Result<{ status: IllustrationActionStatus }, "not_found" | "invalid">> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return fail("not_found", messageFor("not_found"));
  const styleParsed = illustrationStyleSchema.safeParse(style);
  if (!styleParsed.success) return fail("invalid", INVALID_STYLE);
  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity || opportunity.status === "closed") return fail("not_found", messageFor("not_found"));
  const row = await s.illustration.get(opportunityId, styleParsed.data);
  const deps = illustrateDeps();
  if (!row) {
    // Nothing was ever drawn for this style (off, capped or an older job): Redraw starts the first drawing.
    const queued = await queueIllustration(s, opportunityId, styleParsed.data, deps);
    if (queued === "not_found") return fail("not_found", messageFor("not_found"));
    await revalidateJob(s, opportunityId);
    if (queued === "off" || queued === "capped") return ok({ status: queued });
    if (queued === "queued") {
      after(() => illustrateSafely(scopedFor(user.id), opportunityId, styleParsed.data, deps));
    }
    return ok({ status: "pending" });
  }
  // A fresh pending row is somebody's run in flight: nothing to do but report
  // it. One pending for more than 10 minutes is a dead run and is taken over.
  if (row.status === "pending" && !isStalePending(row.startedAt, deps.now())) return ok({ status: "pending" });
  const blocked = await illustrationBlock(s, deps);
  if (blocked) return ok({ status: blocked });
  const status = await redraw(s, user.id, opportunityId, styleParsed.data, "keep", deps);
  await revalidateJob(s, opportunityId);
  return ok({ status });
}

export async function newSceneAction(
  opportunityId: string,
): Promise<Result<{ status: IllustrationActionStatus }, "not_found">> {
  const user = await requireUser();
  const idParsed = opportunityIdSchema.safeParse(opportunityId);
  if (!idParsed.success) return fail("not_found", messageFor("not_found"));
  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity || opportunity.status === "closed") return fail("not_found", messageFor("not_found"));
  const parsedStyle = illustrationStyleSchema.safeParse(opportunity.illustrationStyle);
  const style = parsedStyle.success ? parsedStyle.data : (await getPreferences(s)).illustrationStyle;
  const row = await s.illustration.get(opportunityId, style);
  const deps = illustrateDeps();
  if (row?.status === "pending" && !isStalePending(row.startedAt, deps.now())) return ok({ status: "pending" });
  const blocked = await illustrationBlock(s, deps);
  if (blocked) return ok({ status: blocked });

  // One scene belongs to all styles of a job, so a new scene drops the other
  // styles' drawings and the current style is drawn again from no scene.
  await s.illustration.deleteOtherStyles(opportunityId, style);
  let status: IllustrationActionStatus;
  if (row) {
    status = await redraw(s, user.id, opportunityId, style, null, deps);
  } else {
    const queued = await queueIllustration(s, opportunityId, style, deps);
    if (queued === "queued") {
      after(() => illustrateSafely(scopedFor(user.id), opportunityId, style, deps));
      status = "pending";
    } else {
      status = queued === "off" || queued === "capped" ? queued : "pending";
    }
  }
  await revalidateJob(s, opportunityId);
  return ok({ status });
}
