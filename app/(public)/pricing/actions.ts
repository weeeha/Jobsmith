"use server";

import { requireUser } from "@/lib/auth/session";
import { features } from "@/lib/hosted/features";
import type { UrlResult } from "@/lib/billing/action-result";
import { ALREADY_SUBSCRIBED, BILLING_UNAVAILABLE } from "@/lib/billing/messages";

export async function startCheckoutAction(plan: "standard" | "plus"): Promise<UrlResult> {
  const user = await requireUser();
  if (!features().billing || (plan !== "standard" && plan !== "plus")) return { ok: false, message: BILLING_UNAVAILABLE };
  const { startCheckoutForUser } = await import("@/lib/billing/runtime");
  const result = await startCheckoutForUser(user, plan);
  if (result.ok) return { ok: true, url: result.data.url };
  return { ok: false, message: result.code === "already_subscribed" ? ALREADY_SUBSCRIBED : BILLING_UNAVAILABLE };
}
