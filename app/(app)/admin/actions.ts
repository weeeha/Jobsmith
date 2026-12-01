"use server";

import { revalidatePath } from "next/cache";
import { adminComp, adminSuspend, adminUnsuspend } from "@/lib/admin/runtime";

export type AdminFormState = { ok: true; message: string } | { ok: false; message: string } | undefined;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function compCreditsAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const userId = text(formData, "userId");
  const amountText = text(formData, "amount").trim();
  const result = await adminComp({
    userId,
    amount: /^\d+$/.test(amountText) ? Number(amountText) : Number.NaN,
    reason: text(formData, "reason"),
    note: text(formData, "note").trim() || undefined,
  });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true, message: `Added. The balance is now ${result.data.balance}.` };
}

export async function suspendAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const userId = text(formData, "userId");
  const result = await adminSuspend({ userId, reason: text(formData, "reason") });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true, message: "Suspended." };
}

export async function unsuspendAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const userId = text(formData, "userId");
  const result = await adminUnsuspend({ userId });
  if (!result.ok) return { ok: false, message: result.message };
  revalidatePath(`/admin/users/${userId}`);
  return { ok: true, message: "Unsuspended." };
}
