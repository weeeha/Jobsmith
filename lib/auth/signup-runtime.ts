import { eq } from "drizzle-orm";
import { getIP } from "better-auth/api";
import { auth } from "@/lib/auth";
import { advanced } from "@/lib/auth/build";
import { INVITE_HEADER } from "@/lib/auth/invite";
import { resendVerification } from "@/lib/auth/resend-verification";
import { requestReset, resetPasswordWithToken } from "@/lib/auth/reset-action";
import { signUpWithEmail } from "@/lib/auth/signup-action";
import { getDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { scoped } from "@/lib/db/scoped";
import { appLink, getEmailDriver } from "@/lib/email";
import { TERMS_VERSION } from "@/lib/legal/version";

export type SignUpAnswer =
  | { ok: true; answer: "check_email" }
  | { ok: false; code: string; message: string };

// The server-action side of sign-up: the pieces that need the database client
// and the auth object, kept in lib/ so app/ never imports the client.
export async function signUpFromForm(formData: FormData, incoming: Headers): Promise<SignUpAnswer> {
  const db = getDb();
  const invite = formData.get("invite");
  const result = await signUpWithEmail(
    db,
    {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      invite: typeof invite === "string" ? invite : undefined,
      acceptTerms: formData.get("acceptTerms") === "on",
    },
    {
      signUp: (body, code) =>
        auth.api.signUpEmail({
          body: { ...body, callbackURL: "/board" },
          headers: code ? new Headers({ [INVITE_HEADER]: code }) : undefined,
        }),
      email: getEmailDriver(),
      links: { signInUrl: appLink("/login"), resetUrl: appLink("/reset-password") },
      clientAddress: getIP(new Request("http://local", { headers: incoming }), { advanced }),
      now: () => new Date(),
      acceptTerms: async (email) => {
        const [row] = await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.email, email.toLowerCase()))
          .limit(1);
        if (row) await scoped(db, row.id).profile.acceptTerms(TERMS_VERSION, new Date());
      },
    },
  );
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  return { ok: true, answer: "check_email" };
}

export async function resendFromForm(formData: FormData): Promise<SignUpAnswer> {
  const result = await resendVerification(
    getDb(),
    { email: String(formData.get("email") ?? "") },
    {
      sendVerification: async (email) => {
        await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/board" } });
      },
      now: () => new Date(),
    },
  );
  return result.ok
    ? { ok: true, answer: "check_email" }
    : { ok: false, code: result.code, message: result.message };
}

export async function requestResetFromForm(formData: FormData, incoming: Headers): Promise<{ answer: string }> {
  return requestReset(
    getDb(),
    { email: String(formData.get("email") ?? "") },
    {
      requestPasswordReset: async (email) => {
        await auth.api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" } });
      },
      clientAddress: getIP(new Request("http://local", { headers: incoming }), { advanced }),
      now: () => new Date(),
    },
  );
}

export async function resetPasswordFromForm(
  formData: FormData,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const result = await resetPasswordWithToken(
    { token: String(formData.get("token") ?? ""), password: String(formData.get("password") ?? "") },
    {
      resetPassword: async (token, newPassword) => {
        await auth.api.resetPassword({ body: { token, newPassword } });
      },
    },
  );
  return result.ok ? { ok: true } : { ok: false, code: result.code, message: result.message };
}
