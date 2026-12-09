"use server";

import { redirect } from "next/navigation";
import { isFirstRun } from "@/lib/auth/first-run";
import { auth } from "@/lib/auth";
import { scopedFor } from "@/lib/db/scoped";
import { checkSetupToken } from "@/lib/auth/setup-token";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { TERMS_VERSION } from "@/lib/legal/version";
import { choosePack } from "@/lib/packs/choose";
import { DEFAULT_PACK_ID, getRegistry } from "@/lib/packs/registry";
import { TOUR_PATH } from "@/lib/onboarding/tour";

export type SetupState = { error: string } | undefined;

export async function setupAction(
  _state: SetupState,
  formData: FormData,
): Promise<SetupState> {
  if (!(await isFirstRun())) {
    redirect("/login");
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const setupTokenValue = formData.get("setupToken");
  const setupToken = typeof setupTokenValue === "string" ? setupTokenValue : undefined;

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  // Skipping the select keeps product design. A chosen id is checked before any account exists.
  const packValue = formData.get("packId");
  const packId = typeof packValue === "string" && packValue !== "" ? packValue : DEFAULT_PACK_ID;
  if (!getRegistry().get(packId)) {
    return { error: "Pick one of the listed role packs." };
  }

  // Checked here, before calling signUpEmail, so a wrong token gets its own
  // message instead of falling into the generic catch below. The sign-up
  // hook (lib/auth/index.ts) re-checks the same token and is the real gate:
  // it also covers a direct HTTP call to the endpoint, which never runs this
  // action at all.
  const tokenCheck = checkSetupToken({
    configured: env().SETUP_TOKEN,
    provided: setupToken,
    production: process.env.NODE_ENV === "production",
  });
  if (tokenCheck === "mismatch") {
    return { error: "That setup token is not right." };
  }

  let userId: string;
  try {
    const result = await auth.api.signUpEmail({
      body: { email, password, name: email },
      headers: setupToken ? { "x-setup-token": setupToken } : undefined,
    });
    userId = result.user.id;
    // A hosted copy requires a verified address before it opens a session, so
    // sign-up alone leaves the browser signed out. The first account is
    // verified at creation (the setup token is its proof); sign it in here.
    if (features().hosted) {
      await auth.api.signInEmail({ body: { email, password } });
    }
  } catch (error) {
    console.error("setup failed", error);
    return { error: "Could not create the account. Check the password length and try again." };
  }

  const s = scopedFor(userId);
  await s.profile.upsert({});
  // The operator wrote the terms; the account made at setup accepts them.
  if (features().legal) await s.profile.acceptTerms(TERMS_VERSION, new Date());
  await choosePack(s, packId);

  redirect(TOUR_PATH);
}
