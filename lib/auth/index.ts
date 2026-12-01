import { getDb } from "@/lib/db/client";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { getEmailDriver } from "@/lib/email";
import { buildAuth } from "./build";

const config = env();
const on = features(config);

export const auth = buildAuth({
  db: getDb(),
  appUrl: config.APP_URL,
  trustedOrigins: config.TRUSTED_ORIGINS,
  secret: config.BETTER_AUTH_SECRET,
  allowSignup: config.ALLOW_SIGNUP,
  demoMode: config.DEMO_MODE,
  setupToken: config.SETUP_TOKEN,
  production: process.env.NODE_ENV === "production",
  hosted: on.emailVerification,
  inviteCode: config.HOSTED?.inviteCode ?? null,
  passwordReset: on.passwordReset,
  email: getEmailDriver(),
  rateLimitEnabled: process.env.NODE_ENV !== "test",
  nextCookies: true,
});
