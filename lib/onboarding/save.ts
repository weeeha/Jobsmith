import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { isTimeZone } from "@/lib/time/zone";
import { HEADLINE_MAX, RESUME_MAX } from "@/lib/profile";
import { normalizeList, parsePreferences, type JobTargetsInput } from "@/lib/preferences/schema";
import type { ResumeSuggestions } from "./draft-types";

export type FilledList = "titles" | "seniority" | "locations" | "workModes";

const LISTS: FilledList[] = ["titles", "seniority", "locations", "workModes"];

/**
 * Saves a reviewed draft. Resume and headline are written as the user left them
 * in the editor; suggested preferences fill only lists that are still empty, so
 * a choice the user already made is never replaced. One transaction: the
 * profile write, `onboarded_at` and the draft clear land together or not at all.
 */
export async function saveOnboarding(
  s: Scoped,
  input: {
    resumeMd: string;
    headline: string;
    suggestions: ResumeSuggestions;
    generationId: string | null;
    timezone?: string;
  },
  now: Date,
): Promise<Result<{ filled: FilledList[] }, "invalid">> {
  const resumeMd = input.resumeMd;
  const headline = input.headline.trim();
  if (resumeMd.trim() === "") return fail("invalid", "Add your resume text before saving.");
  if (resumeMd.length > RESUME_MAX) return fail("invalid", "Keep the resume under 100,000 characters.");
  if (headline.length > HEADLINE_MAX) return fail("invalid", "Keep the headline under 200 characters.");

  return s.transaction(async (tx) => {
    const current = await tx.profile.get();
    const prefs = parsePreferences(current?.preferences);
    const filled: FilledList[] = [];
    const merged = { ...prefs };
    for (const list of LISTS) {
      const suggested = normalizeList(input.suggestions[list] as string[]);
      if (prefs[list].length === 0 && suggested.length > 0) {
        (merged as Record<FilledList, unknown>)[list] = suggested;
        filled.push(list);
      }
    }
    await tx.profile.upsert({
      resumeMd,
      headline: headline === "" ? null : headline,
      preferences: merged,
      onboardedAt: now,
      ...(input.timezone !== undefined && isTimeZone(input.timezone) ? { timezone: input.timezone } : {}),
    });
    if (input.generationId !== null) await tx.generation.clearOutput(input.generationId);
    return ok({ filled });
  });
}

/**
 * Saves the "What jobs are you after" step, shown when the resume was skipped.
 * The four lists are what the user just chose on screen, so they replace the
 * stored ones; every other preference is left as it is. The lists and
 * `onboarded_at` land in one write.
 */
export async function saveJobTargets(s: Scoped, input: JobTargetsInput, now: Date): Promise<void> {
  const current = await s.profile.get();
  const prefs = parsePreferences(current?.preferences);
  await s.profile.upsert({
    preferences: { ...prefs, titles: input.titles, seniority: input.seniority, locations: input.locations, workModes: input.workModes },
    onboardedAt: now,
  });
}

/** Marks the welcome page done and changes nothing else. */
export async function skipOnboarding(s: Scoped, now: Date): Promise<void> {
  await s.profile.upsert({ onboardedAt: now });
}
