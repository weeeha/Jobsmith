import type { Result } from "@/lib/result";

export const EMAIL_PROVIDERS = ["fake", "smtp", "resend"] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

export type EmailTemplateName =
  | "verify_email"
  | "reset_password"
  | "signup_existing"
  | "delete_confirm"
  | "account_deleted"
  | "trial_ending"
  | "payment_failed"
  | "global_cap_alert";

export type EmailData = {
  verify_email: { name: string; url: string };
  reset_password: { url: string };
  signup_existing: { signInUrl: string; resetUrl: string };
  delete_confirm: { url: string };
  account_deleted: Record<string, never>;
  trial_ending: { endsOn: string; pricingUrl: string };
  payment_failed: { portalUrl: string; graceEndsOn: string };
  global_cap_alert: { used: number; cap: number };
};

export type EmailMessage = {
  [T in EmailTemplateName]: { to: string; template: T; data: EmailData[T] };
}[EmailTemplateName];

export type EmailErrorCode = "email_rejected" | "email_rate_limited" | "email_error";

export interface EmailDriver {
  readonly name: EmailProvider;
  send(message: EmailMessage): Promise<Result<{ messageId: string }, EmailErrorCode>>;
}

// Link lifetimes, in seconds, passed to Better Auth and quoted in the copy.
export const VERIFY_LINK_SECONDS = 24 * 60 * 60;
export const RESET_LINK_SECONDS = 60 * 60;
export const DELETE_LINK_SECONDS = 60 * 60;
