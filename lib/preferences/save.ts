import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { parsePreferences, toPreferencesDocument, WEEKLY_GOAL_MAX, type Preferences, type PreferencesInput } from "./schema";

export async function getPreferences(s: Scoped): Promise<Preferences> {
  const row = await s.profile.get();
  return parsePreferences(row?.preferences);
}

/** Replaces the document, keeping the weekly goal that Reports owns. Headline, resume and time zone are left as they are. */
export async function savePreferences(s: Scoped, input: PreferencesInput): Promise<Result<Preferences, never>> {
  const current = await getPreferences(s);
  const document = toPreferencesDocument(input, current.weeklyGoal);
  await s.profile.upsert({ preferences: document });
  return ok(document);
}

export const WEEKLY_GOAL_MESSAGE = `Enter a whole number from 1 to ${WEEKLY_GOAL_MAX}.`;

/** Saves or clears (null) the number of applications to send each week. The rest of the document stays as it is. */
export async function saveWeeklyGoal(s: Scoped, value: number | null): Promise<Result<number | null, "invalid">> {
  if (value !== null && (!Number.isInteger(value) || value < 1 || value > WEEKLY_GOAL_MAX)) return fail("invalid", WEEKLY_GOAL_MESSAGE);
  const current = await getPreferences(s);
  await s.profile.upsert({ preferences: { ...current, weeklyGoal: value } });
  return ok(value);
}
