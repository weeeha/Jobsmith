"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/policy";
import { changePasswordForUser, confirmDeleteForUser, startDeleteForUser } from "@/lib/account/runtime";

export type StartDeleteState =
  | { ok: true; needsTyping: boolean }
  | { ok: false; code: string; message: string };

export async function startDeleteAction(password: string): Promise<StartDeleteState> {
  const user = await requireUser();
  const result = await startDeleteForUser(user, password, await headers());
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  return { ok: true, needsTyping: result.data.needsTyping };
}

export type ConfirmDeleteState = { ok: false; code: string; message: string };

export async function confirmDeleteAction(input: {
  token?: string;
  typed?: string;
}): Promise<ConfirmDeleteState> {
  const user = await requireUser();
  const result = await confirmDeleteForUser(user, input, await headers());
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  redirect("/login?deleted=1");
}

export type ChangePasswordState = { ok: true } | { ok: false; message: string } | undefined;

export async function changePasswordAction(
  _state: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  await requireUser();
  const next = String(formData.get("newPassword") ?? "");
  if (next.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, message: `Use at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  const changed = await changePasswordForUser(String(formData.get("currentPassword") ?? ""), next, await headers());
  return changed ? { ok: true } : { ok: false, message: "That password is not right." };
}
