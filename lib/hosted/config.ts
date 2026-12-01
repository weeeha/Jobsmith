// Operator variables this module reads (see tests/unit/env-inventory.test.ts).
// EMAIL_FAKE_DIR and JOBSMITH_ALLOW_FAKE_DRIVERS are test switches, not
// operator settings, and stay out.
export const ENV_NAMES = [
  "HOSTED",
  "BILLING_PROVIDER",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PLUS",
  "ADMIN_EMAILS",
  "CRON_SECRET",
  "SIGNUP_INVITE_CODE",
  "LEGAL_OPERATOR",
  "LEGAL_CONTACT_EMAIL",
  "LEGAL_HOSTING",
  "CREDITS_GLOBAL_DAILY_CAP",
] as const;

export const DEFAULT_GLOBAL_DAILY_CAP = 20_000;
export const CRON_SECRET_MIN_LENGTH = 32;

// The storage names are checked at hosted boot because lib/storage exists in
// this tree. A tree without it sets this to false.
export const STORAGE_REQUIRED_WHEN_HOSTED = true;

export const BILLING_PROVIDERS = ["stripe", "fake"] as const;
export type BillingProviderName = (typeof BILLING_PROVIDERS)[number];

export type HostedConfig = {
  adminEmails: string[];
  cronSecret: string | null;
  inviteCode: string | null;
  operator: string | null;
  contactEmail: string | null;
  hosting: string | null;
  globalDailyCap: number;
  allowFakeDrivers: boolean;
  strict: boolean;
};

type Source = Record<string, string | undefined>;

// Fake drivers write to disk or skip real checks, so a production deployment
// must never load them. A production build run by the end-to-end suite opts in
// with JOBSMITH_ALLOW_FAKE_DRIVERS, and VERCEL_ENV=production ignores that.
export function fakeDriversAllowed(source: Source): boolean {
  return (
    source.VERCEL_ENV !== "production" &&
    (source.NODE_ENV !== "production" || source.JOBSMITH_ALLOW_FAKE_DRIVERS === "true")
  );
}

function blankToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function parseHostedConfig(
  source: Source,
): { ok: true; config: HostedConfig | null } | { ok: false; invalid: string[] } {
  const raw = source.HOSTED?.trim();
  if (!raw) return { ok: true, config: null };
  if (raw !== "true") return { ok: false, invalid: ["HOSTED"] };

  const invalid: string[] = [];
  // Demo accounts use an address that skips verification, so on a hosted
  // instance they would reach metered calls paid by the operator.
  if (source.DEMO_MODE === "true") invalid.push("DEMO_MODE");

  let globalDailyCap = DEFAULT_GLOBAL_DAILY_CAP;
  const capRaw = source.CREDITS_GLOBAL_DAILY_CAP?.trim();
  if (capRaw) {
    if (/^[0-9]+$/.test(capRaw) && Number(capRaw) >= 1) globalDailyCap = Number(capRaw);
    else invalid.push("CREDITS_GLOBAL_DAILY_CAP");
  }

  if (invalid.length > 0) return { ok: false, invalid };

  const allow = fakeDriversAllowed(source);
  return {
    ok: true,
    config: {
      adminEmails: (source.ADMIN_EMAILS ?? "")
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => entry.length > 0),
      cronSecret: blankToNull(source.CRON_SECRET),
      inviteCode: blankToNull(source.SIGNUP_INVITE_CODE),
      operator: blankToNull(source.LEGAL_OPERATOR),
      contactEmail: blankToNull(source.LEGAL_CONTACT_EMAIL),
      hosting: blankToNull(source.LEGAL_HOSTING),
      globalDailyCap,
      allowFakeDrivers: allow,
      strict: !allow,
    },
  };
}

export function parseBillingProvider(
  source: Source,
): { ok: true; provider: BillingProviderName | null } | { ok: false; invalid: string[] } {
  const raw = source.BILLING_PROVIDER?.trim();
  if (!raw) return { ok: true, provider: null };
  if (!(BILLING_PROVIDERS as readonly string[]).includes(raw)) {
    return { ok: false, invalid: ["BILLING_PROVIDER"] };
  }
  return { ok: true, provider: raw as BillingProviderName };
}

// Names only, never values. Empty unless the boot is strict.
export function missingForHostedBoot(source: Source, config: HostedConfig): string[] {
  if (!config.strict) return [];
  const missing: string[] = [];
  const has = (name: string): boolean => Boolean(source[name]?.trim());

  const email = source.EMAIL_PROVIDER?.trim();
  if (email !== "smtp" && email !== "resend") missing.push("EMAIL_PROVIDER");
  if (!has("EMAIL_FROM")) missing.push("EMAIL_FROM");

  if (source.BILLING_PROVIDER?.trim() !== "stripe") missing.push("BILLING_PROVIDER");
  for (const name of [
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PRICE_STANDARD",
    "STRIPE_PRICE_PLUS",
  ]) {
    if (!has(name)) missing.push(name);
  }

  const ai = source.AI_PROVIDER?.trim();
  if (ai !== "gateway" && ai !== "anthropic") missing.push("AI_PROVIDER");

  if (STORAGE_REQUIRED_WHEN_HOSTED) {
    const storage = source.STORAGE_PROVIDER?.trim();
    if (storage !== "s3" && storage !== "vercel_blob") missing.push("STORAGE_PROVIDER");
  }

  if (config.adminEmails.length === 0) missing.push("ADMIN_EMAILS");
  if (!config.cronSecret || config.cronSecret.length < CRON_SECRET_MIN_LENGTH) {
    missing.push("CRON_SECRET");
  }
  if (!config.operator) missing.push("LEGAL_OPERATOR");
  if (!config.contactEmail) missing.push("LEGAL_CONTACT_EMAIL");
  if (!config.hosting) missing.push("LEGAL_HOSTING");
  return missing;
}
