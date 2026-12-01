"use server";

import { headers } from "next/headers";
import { features } from "@/lib/hosted/features";
import { requestResetFromForm, resetPasswordFromForm } from "@/lib/auth/signup-runtime";

export type RequestResetState = { answer: string } | undefined;
export type ResetState = { ok: true } | { ok: false; code: string; message: string } | undefined;

export async function requestResetAction(_state: RequestResetState, formData: FormData): Promise<RequestResetState> {
  if (!features().passwordReset) return undefined;
  return requestResetFromForm(formData, await headers());
}

export async function resetPasswordAction(_state: ResetState, formData: FormData): Promise<ResetState> {
  if (!features().passwordReset) return { ok: false, code: "closed", message: "Not available." };
  return resetPasswordFromForm(formData);
}
