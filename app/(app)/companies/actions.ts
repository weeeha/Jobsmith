"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import { feedDeps } from "@/lib/feed/deps";
import { logFeedError } from "@/lib/feed/log";
import { runCheckNow, runEditLink, runStopTracking, runTrackCompany } from "@/lib/feed/track";
import type { FormStateWith } from "@/lib/forms/state";

export type TrackActionState = FormStateWith<{ message: string }>;

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

async function context() {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const profile = await s.profile.get();
  return { s, timeZone: profile?.timezone ?? "UTC", now: new Date() };
}

export async function trackCompanyAction(_prev: TrackActionState, formData: FormData): Promise<TrackActionState> {
  const { s, timeZone, now } = await context();
  try {
    const result = await runTrackCompany(
      s,
      { companyId: text(formData, "companyId") || undefined, name: text(formData, "name") || undefined, link: text(formData, "link") || undefined },
      feedDeps(),
      { now, maxCompanies: env().FEED.maxCompanies, timeZone },
    );
    if (!result.ok) {
      return { ok: false, code: result.code, message: result.message, fieldErrors: result.code === "login_walled" || result.code === "invalid" || result.code === "no_link" ? { link: result.message } : undefined };
    }
    revalidatePath("/companies");
    return { ok: true, data: { message: result.data.message } };
  } catch (error) {
    logFeedError(null, error);
    return { ok: false, code: "server_error", message: "Something went wrong. Nothing was changed." };
  }
}

export async function editLinkAction(_prev: TrackActionState, formData: FormData): Promise<TrackActionState> {
  const { s, timeZone, now } = await context();
  try {
    const result = await runEditLink(s, text(formData, "companyId"), text(formData, "link"), feedDeps(), { now, timeZone });
    if (!result.ok) return { ok: false, code: result.code, message: result.message, fieldErrors: { link: result.message } };
    revalidatePath("/companies");
    return { ok: true, data: { message: result.data.message } };
  } catch (error) {
    logFeedError(null, error);
    return { ok: false, code: "server_error", message: "Something went wrong. Nothing was changed." };
  }
}

export async function checkNowAction(sourceId: string): Promise<TrackActionState> {
  const { s, timeZone, now } = await context();
  try {
    const result = await runCheckNow(s, sourceId, feedDeps(), { now, timeZone });
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    revalidatePath("/companies");
    return { ok: true, data: { message: result.data.message } };
  } catch (error) {
    logFeedError(sourceId, error);
    return { ok: false, code: "server_error", message: "Something went wrong. Nothing was changed." };
  }
}

export async function stopTrackingAction(companyId: string): Promise<TrackActionState> {
  const { s } = await context();
  try {
    const result = await runStopTracking(s, companyId);
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    revalidatePath("/companies");
    return { ok: true, data: result.data };
  } catch (error) {
    logFeedError(null, error);
    return { ok: false, code: "server_error", message: "Something went wrong. Nothing was changed." };
  }
}
