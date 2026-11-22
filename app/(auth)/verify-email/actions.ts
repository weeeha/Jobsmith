"use server";

import { features } from "@/lib/hosted/features";
import { resendFromForm, type SignUpAnswer } from "@/lib/auth/signup-runtime";

export type ResendState = SignUpAnswer | undefined;

export async function resendVerificationAction(_state: ResendState, formData: FormData): Promise<ResendState> {
  if (!features().emailVerification) return { ok: false, code: "closed", message: "Not available." };
  return resendFromForm(formData);
}
