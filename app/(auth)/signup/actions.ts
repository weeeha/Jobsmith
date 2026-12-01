"use server";

import { headers } from "next/headers";
import { features } from "@/lib/hosted/features";
import { signUpFromForm, type SignUpAnswer } from "@/lib/auth/signup-runtime";

export type SignUpState = SignUpAnswer | undefined;

export async function signUpAction(_state: SignUpState, formData: FormData): Promise<SignUpState> {
  if (!features().publicSignup) return { ok: false, code: "closed", message: "Sign-up is closed." };
  return signUpFromForm(formData, await headers());
}
