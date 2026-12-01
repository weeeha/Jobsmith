"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { features } from "@/lib/hosted/features";

// Development only: plays the payment provider's checkout against the fake
// driver. Every call answers "not found" unless the active driver is the fake
// one and fake drivers are allowed.
async function act(formData: FormData, action: "pay" | "fail"): Promise<void> {
  const user = await requireUser();
  const { fakeCheckoutAct } = await import("@/lib/billing/runtime");
  const session = String(formData.get("session") ?? "");
  if (!features().billing) redirect("/");
  const result = await fakeCheckoutAct(user.id, session, action);
  redirect(result.ok ? result.data.redirect : "/settings/plan");
}

export async function payAction(formData: FormData): Promise<void> {
  await act(formData, "pay");
}

export async function failPaymentAction(formData: FormData): Promise<void> {
  await act(formData, "fail");
}
