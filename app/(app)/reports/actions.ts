"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import type { FormState } from "@/lib/forms/state";
import { saveWeeklyGoal, WEEKLY_GOAL_MESSAGE } from "@/lib/preferences/save";
import { saveSearchStartedOn } from "@/lib/profile";

/** Saves the day the search began; an empty value clears it. */
export async function saveSearchStartedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const raw = formData.get("searchStartedOn");
  const value = typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
  const result = await saveSearchStartedOn(scopedFor(user.id), value);
  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message, fieldErrors: { searchStartedOn: result.message } };
  }
  revalidatePath("/reports", "layout");
  // Home reads the same start date for its search line.
  revalidatePath("/");
  return { ok: true };
}

/** Saves the number of applications to send each week; an empty value clears the goal. */
export async function saveWeeklyGoalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const raw = formData.get("weeklyGoal");
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text !== "" && !/^\d+$/.test(text)) {
    return { ok: false, code: "invalid", message: WEEKLY_GOAL_MESSAGE, fieldErrors: { weeklyGoal: WEEKLY_GOAL_MESSAGE } };
  }
  const result = await saveWeeklyGoal(scopedFor(user.id), text === "" ? null : Number(text));
  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message, fieldErrors: { weeklyGoal: result.message } };
  }
  revalidatePath("/reports", "layout");
  return { ok: true };
}
