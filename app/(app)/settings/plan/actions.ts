"use server";

import { requireUser } from "@/lib/auth/session";
import { features } from "@/lib/hosted/features";
import type { PlanReading, UrlResult } from "@/lib/billing/action-result";
import { ALREADY_SUBSCRIBED, BILLING_UNAVAILABLE, NO_CUSTOMER } from "@/lib/billing/messages";

export async function startCheckoutAction(plan: "standard" | "plus"): Promise<UrlResult> {
  const user = await requireUser();
  if (!features().billing || (plan !== "standard" && plan !== "plus")) return { ok: false, message: BILLING_UNAVAILABLE };
  const { startCheckoutForUser } = await import("@/lib/billing/runtime");
  const result = await startCheckoutForUser(user, plan);
  if (result.ok) return { ok: true, url: result.data.url };
  return { ok: false, message: result.code === "already_subscribed" ? ALREADY_SUBSCRIBED : BILLING_UNAVAILABLE };
}

export async function openPortalAction(): Promise<UrlResult> {
  const user = await requireUser();
  if (!features().billing) return { ok: false, message: BILLING_UNAVAILABLE };
  const { openPortalForUser } = await import("@/lib/billing/runtime");
  const result = await openPortalForUser(user);
  if (result.ok) return { ok: true, url: result.data.url };
  return { ok: false, message: result.code === "no_customer" ? NO_CUSTOMER : BILLING_UNAVAILABLE };
}

export async function readPlanAction(): Promise<PlanReading> {
  const user = await requireUser();
  if (!features().billing) return { plan: "free", status: "none" };
  const { readPlanForUser } = await import("@/lib/billing/runtime");
  return readPlanForUser(user.id);
}
