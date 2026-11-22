import { env, type Env } from "@/lib/env";

export type Features = {
  hosted: boolean;
  publicSignup: boolean;
  emailVerification: boolean;
  passwordReset: boolean;
  credits: boolean;
  billing: boolean;
  legal: boolean;
  admin: boolean;
  storageQuota: boolean;
};

// One place that says what the switch turns on. Pages, actions and lib entry
// points read this and never HOSTED itself.
export function features(source: Env = env()): Features {
  const hosted = Boolean(source.HOSTED);
  return {
    hosted,
    publicSignup: hosted,
    emailVerification: hosted,
    passwordReset: hosted || Boolean(source.EMAIL),
    credits: hosted,
    billing: hosted && Boolean(source.BILLING),
    legal: hosted,
    admin: hosted,
    storageQuota: hosted,
  };
}
