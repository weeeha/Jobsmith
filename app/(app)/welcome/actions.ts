"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { fieldErrorsFromZod, type FormState } from "@/lib/forms/state";
import { HEADLINE_MAX, RESUME_MAX } from "@/lib/profile";
import { discardDraft } from "@/lib/onboarding/draft";
import { saveJobTargets, saveOnboarding, skipOnboarding } from "@/lib/onboarding/save";
import { AFTER_SAVE_PATH, AFTER_SKIP_PATH, WELCOME_PATH } from "@/lib/onboarding/welcome";
import { jobTargetsInputSchema, SENIORITY_VALUES } from "@/lib/preferences/schema";
import { WORK_MODES } from "@/lib/pipeline/values";
import { messageFor } from "@/lib/pipeline/messages";
import { z } from "zod";

const formSchema = z.object({
  resumeMd: z.string().max(RESUME_MAX, "Keep the resume under 100,000 characters.").refine((v) => v.trim() !== "", "Add your resume text before saving."),
  headline: z.string().trim().max(HEADLINE_MAX, "Keep the headline under 200 characters."),
  generationId: z.union([z.uuid(), z.literal("")]),
  timezone: z.string().max(80),
});

function strings(formData: FormData, name: string): string[] {
  return formData.getAll(name).filter((v): v is string => typeof v === "string");
}

export async function saveOnboardingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const read = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = formSchema.safeParse({
    resumeMd: read("resumeMd"),
    headline: read("headline"),
    generationId: read("generationId"),
    timezone: read("timezone"),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  const s = scopedFor(user.id);
  // The browser's zone is offered only while the account still has the default.
  const current = await s.profile.get();
  const timezone = (current?.timezone ?? "UTC") === "UTC" && parsed.data.timezone !== "" ? parsed.data.timezone : undefined;
  const lower = (name: string) => strings(formData, name).map((v) => v.trim().toLowerCase());
  const result = await saveOnboarding(
    s,
    {
      resumeMd: parsed.data.resumeMd,
      headline: parsed.data.headline,
      suggestions: {
        titles: strings(formData, "titles"),
        seniority: lower("seniority").filter((v): v is (typeof SENIORITY_VALUES)[number] => (SENIORITY_VALUES as readonly string[]).includes(v)),
        locations: strings(formData, "locations"),
        workModes: lower("workModes").filter((v): v is (typeof WORK_MODES)[number] => (WORK_MODES as readonly string[]).includes(v)),
      },
      generationId: parsed.data.generationId === "" ? null : parsed.data.generationId,
      timezone,
    },
    new Date(),
  );
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  revalidatePath("/", "layout");
  redirect(AFTER_SAVE_PATH);
}

// The step shown when the resume was skipped: which jobs the user is after.
export async function saveJobTargetsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = jobTargetsInputSchema.safeParse({
    titles: strings(formData, "titles"),
    seniority: strings(formData, "seniority"),
    locations: strings(formData, "locations"),
    workModes: strings(formData, "workModes"),
  });
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: messageFor("invalid"), fieldErrors: fieldErrorsFromZod(parsed.error) };
  }
  await saveJobTargets(scopedFor(user.id), parsed.data, new Date());
  revalidatePath("/", "layout");
  redirect(AFTER_SAVE_PATH);
}

export async function skipOnboardingAction(): Promise<void> {
  const user = await requireUser();
  await skipOnboarding(scopedFor(user.id), new Date());
  revalidatePath("/", "layout");
  redirect(AFTER_SKIP_PATH);
}

export async function discardDraftAction(generationId: string): Promise<void> {
  const user = await requireUser();
  if (z.uuid().safeParse(generationId).success) await discardDraft(scopedFor(user.id), generationId);
  redirect(WELCOME_PATH);
}
