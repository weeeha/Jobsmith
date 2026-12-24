"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { feedDeps, searchKeyFor } from "@/lib/feed/deps";
import { logFeedError } from "@/lib/feed/log";
import { deleteSource, setSourceEnabled, setSourceInterval, type AddSourceInput } from "@/lib/feed/sources";
import { runAddSource, runCheckNow } from "@/lib/feed/track";
import type { FormStateWith } from "@/lib/forms/state";

export type SourceActionState = FormStateWith<{ message: string }>;
const FAILED = { ok: false as const, code: "server_error", message: "Something went wrong. Nothing was changed." };

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
};

async function context() {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const profile = await s.profile.get();
  return { s, email: user.email, timeZone: profile?.timezone ?? "UTC", now: new Date() };
}

function refresh() {
  revalidatePath("/feed");
  revalidatePath("/feed/sources");
}

export async function addSourceAction(_prev: SourceActionState, formData: FormData): Promise<SourceActionState> {
  const { s, email, timeZone, now } = await context();
  const kind = text(formData, "kind");
  if (kind !== "rss" && kind !== "remotive" && kind !== "remoteok" && kind !== "jsearch") {
    return { ok: false, code: "invalid", message: "Pick a kind of source." };
  }
  const input: AddSourceInput = {
    kind,
    url: text(formData, "url") || undefined,
    label: text(formData, "label") || undefined,
    params: {
      category: text(formData, "category") || undefined,
      tag: text(formData, "tag") || undefined,
      query: text(formData, "query") || undefined,
      country: text(formData, "country") || undefined,
      remote: text(formData, "remote") === "on",
    },
  };
  try {
    const result = await runAddSource(s, input, { ...feedDeps(), jsearchKey: searchKeyFor(email) }, { now, timeZone });
    if (!result.ok) {
      const onLink = result.code === "invalid" || result.code === "not_a_feed" || result.code === "login_walled" || result.code === "fetch_failed";
      return { ok: false, code: result.code, message: result.message, fieldErrors: onLink && kind === "rss" ? { url: result.message } : undefined };
    }
    refresh();
    return { ok: true, data: { message: result.data.message } };
  } catch (error) {
    logFeedError(null, error);
    return FAILED;
  }
}

export async function setSourceEnabledAction(sourceId: string, enabled: boolean): Promise<SourceActionState> {
  const { s, now } = await context();
  try {
    const result = await setSourceEnabled(s, sourceId, enabled, now);
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    refresh();
    revalidatePath("/companies");
    return { ok: true, data: { message: enabled ? "Source resumed." : "Source paused." } };
  } catch (error) {
    logFeedError(sourceId, error);
    return FAILED;
  }
}

export async function setSourceIntervalAction(sourceId: string, hours: number): Promise<SourceActionState> {
  const { s } = await context();
  try {
    const result = await setSourceInterval(s, sourceId, hours);
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    refresh();
    return { ok: true, data: { message: `Checks every ${hours} hours.` } };
  } catch (error) {
    logFeedError(sourceId, error);
    return FAILED;
  }
}

export async function checkNowSourceAction(sourceId: string): Promise<SourceActionState> {
  const { s, timeZone, now } = await context();
  try {
    const result = await runCheckNow(s, sourceId, feedDeps(), { now, timeZone });
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    refresh();
    return { ok: true, data: { message: result.data.message.replace(/^Tracking started\. /, "") } };
  } catch (error) {
    logFeedError(sourceId, error);
    return FAILED;
  }
}

export async function deleteSourceAction(sourceId: string): Promise<SourceActionState> {
  const { s } = await context();
  try {
    const result = await deleteSource(s, sourceId);
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    refresh();
    revalidatePath("/companies");
    return { ok: true, data: { message: "Source deleted." } };
  } catch (error) {
    logFeedError(sourceId, error);
    return FAILED;
  }
}
