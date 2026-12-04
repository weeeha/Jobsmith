import { z } from "zod";
import { parseAiConfig, type AiConfig } from "@/lib/ai/config";
import { parseFeedConfig, type FeedConfig } from "@/lib/feed/config";
import { parseNotifyConfig, type NotifyConfig } from "@/lib/notify/config";
import { parseTtsConfig, type TtsConfig } from "@/lib/tts/config";
import { parseStorageConfig, type StorageConfig } from "@/lib/storage/config";
import { parseEmailConfig, type EmailConfig } from "@/lib/email/config";
import { parseBillingConfig, type BillingConfig } from "@/lib/billing/config";
import {
  fakeDriversAllowed,
  missingForHostedBoot,
  parseBillingProvider,
  parseHostedConfig,
  type BillingProviderName,
  type HostedConfig,
} from "@/lib/hosted/config";

const rawEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  ALLOW_SIGNUP: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  // Turns on "Try the demo" on the login page: each click creates a throwaway
  // account filled with fictional jobs (lib/demo). For a public showcase
  // instance only, never one that holds a real job search.
  DEMO_MODE: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  // Gates account creation until the first account exists (see
  // lib/auth/setup-token.ts). Optional, but at least 16 characters when set,
  // so a trivially short value can't be brute-forced.
  SETUP_TOKEN: z.string().min(16).optional(),
  // Where this running copy's source can be read (AGPL-3.0 section 13, shown as
  // "Source code" on the sign-in page and in Settings). An operator who changes
  // the code points it at their own source; see lib/source-url.ts for the default.
  SOURCE_URL: z
    .string()
    .optional()
    .refine((value) => value === undefined || (/^https?:\/\//.test(value) && z.url().safeParse(value).success)),
});

export type IllustrateConfig = { driver: "local" | "fake"; command: string | null; dailyCap: number };

function parseIllustrateConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: IllustrateConfig | null } | { ok: false; invalid: string[]; message?: string } {
  const driver = source.ILLUSTRATE_DRIVER;
  if (!driver) return { ok: true, config: null };
  if (driver !== "local" && driver !== "fake") return { ok: false, invalid: ["ILLUSTRATE_DRIVER"] };
  const invalid: string[] = [];
  let dailyCap = 20;
  if (source.ILLUSTRATE_DAILY_CAP) {
    if (/^\d+$/.test(source.ILLUSTRATE_DAILY_CAP)) dailyCap = Number(source.ILLUSTRATE_DAILY_CAP);
    else invalid.push("ILLUSTRATE_DAILY_CAP");
  }
  if (driver === "local") {
    if (source.VERCEL) {
      return { ok: false, invalid: ["ILLUSTRATE_DRIVER"], message: "ILLUSTRATE_DRIVER=local only runs on your own machine" };
    }
    if (!source.ILLUSTRATE_COMMAND) invalid.push("ILLUSTRATE_COMMAND");
  }
  if (invalid.length > 0) return { ok: false, invalid };
  return { ok: true, config: { driver, command: driver === "local" ? source.ILLUSTRATE_COMMAND! : null, dailyCap } };
}
// Every operator variable this module reads, checked against .env.example and
// docs/self-hosting.md by tests/unit/env-inventory.test.ts.
// DATABASE_URL_UNPOOLED is read by scripts/migrate.ts and listed here so the
// migration variable has an owner. Platform variables (VERCEL_*) are not
// operator settings and stay out.
export const ENV_NAMES = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "BETTER_AUTH_SECRET",
  "APP_URL",
  "SETUP_TOKEN",
  "ALLOW_SIGNUP",
  "DEMO_MODE",
  "CRON_SECRET",
  "ILLUSTRATE_DRIVER",
  "ILLUSTRATE_COMMAND",
  "ILLUSTRATE_DAILY_CAP",
] as const;

export type Env = {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  APP_URL: string;
  ALLOW_SIGNUP: boolean;
  DEMO_MODE: boolean;
  SETUP_TOKEN: string | undefined;
  SOURCE_URL: string | undefined;
  TRUSTED_ORIGINS: string[];
  AI: AiConfig | null;
  STORAGE: StorageConfig;
  TTS: TtsConfig | null;
  // null unless HOSTED=true (lib/hosted/config.ts).
  HOSTED: HostedConfig | null;
  CRON_SECRET: string | undefined;
  EMAIL: EmailConfig | null;
  BILLING: BillingProviderName | null;
  // The provider's full settings, or null when billing is off (lib/billing/config.ts).
  BILLING_CONFIG: BillingConfig | null;
  FEED: FeedConfig;
  NOTIFY: NotifyConfig;
  ILLUSTRATE: IllustrateConfig | null;
};

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

function resolveAppUrl(source: Record<string, string | undefined>): string | undefined {
  if (source.APP_URL) return source.APP_URL;
  if (source.VERCEL_ENV === "production" && source.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${source.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (source.VERCEL_BRANCH_URL) return `https://${source.VERCEL_BRANCH_URL}`;
  if (source.VERCEL_URL) return `https://${source.VERCEL_URL}`;
  return undefined;
}

function resolveTrustedOrigins(
  source: Record<string, string | undefined>,
  appUrl: string | undefined,
): string[] {
  const origins = new Set<string>();
  if (appUrl) origins.add(appUrl);
  for (const key of ["VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"] as const) {
    const value = source[key];
    if (value) origins.add(`https://${value}`);
  }
  return [...origins];
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = rawEnvSchema.safeParse(source);

  const appUrl = resolveAppUrl(source);
  const urlResult = appUrl ? z.url().safeParse(appUrl) : undefined;

  const aiResult = parseAiConfig(source);
  const storageResult = parseStorageConfig(source);
  const ttsResult = parseTtsConfig(source);
  const hostedResult = parseHostedConfig(source);
  const billingResult = parseBillingProvider(source);
  const billingConfigResult = parseBillingConfig(source, { strict: !fakeDriversAllowed(source) });
  const emailResult = parseEmailConfig(source);
  const feedResult = parseFeedConfig(source);
  const notifyResult = parseNotifyConfig(source);
  const illustrateResult = parseIllustrateConfig(source);

  if (!illustrateResult.ok && illustrateResult.message) throw new EnvError(illustrateResult.message);

  if (
    !result.success ||
    !urlResult?.success ||
    !aiResult.ok ||
    !storageResult.ok ||
    !ttsResult.ok ||
    !hostedResult.ok ||
    !billingResult.ok ||
    !billingConfigResult.ok ||
    !emailResult.ok ||
    !feedResult.ok ||
    !notifyResult.ok ||
    !illustrateResult.ok
  ) {
    const names = new Set<string>();
    if (!result.success) {
      for (const issue of result.error.issues) names.add(issue.path.join("."));
    }
    if (!urlResult?.success) names.add("APP_URL");
    if (!aiResult.ok) {
      for (const name of aiResult.invalid) names.add(name);
    }
    if (!storageResult.ok) {
      for (const name of storageResult.invalid) names.add(name);
    }
    if (!ttsResult.ok) {
      for (const name of ttsResult.invalid) names.add(name);
    }
    if (!hostedResult.ok) {
      for (const name of hostedResult.invalid) names.add(name);
    }
    if (!billingResult.ok) {
      for (const name of billingResult.invalid) names.add(name);
    }
    if (!billingConfigResult.ok) {
      for (const name of billingConfigResult.invalid) names.add(name);
    }
    if (!emailResult.ok) {
      for (const name of emailResult.invalid) names.add(name);
    }
    if (!feedResult.ok) {
      for (const name of feedResult.invalid) names.add(name);
    }
    if (!notifyResult.ok) {
      for (const name of notifyResult.invalid) names.add(name);
    }
    if (!illustrateResult.ok) {
      for (const name of illustrateResult.invalid) names.add(name);
    }
    throw new EnvError(`Invalid environment variables: ${[...names].join(", ")}`);
  }

  if (hostedResult.config) {
    // A hosted boot names every missing variable at once.
    const missing = missingForHostedBoot(source, hostedResult.config);
    if (missing.length > 0) {
      throw new EnvError(`Invalid environment variables: ${missing.join(", ")}`);
    }
  }

  return {
    DATABASE_URL: result.data.DATABASE_URL,
    BETTER_AUTH_SECRET: result.data.BETTER_AUTH_SECRET,
    APP_URL: urlResult.data,
    ALLOW_SIGNUP: result.data.ALLOW_SIGNUP,
    DEMO_MODE: result.data.DEMO_MODE,
    SETUP_TOKEN: result.data.SETUP_TOKEN,
    SOURCE_URL: result.data.SOURCE_URL,
    TRUSTED_ORIGINS: resolveTrustedOrigins(source, urlResult.data),
    AI: aiResult.config,
    STORAGE: storageResult.config,
    TTS: ttsResult.config,
    HOSTED: hostedResult.config,
    CRON_SECRET: hostedResult.config?.cronSecret ?? (source.CRON_SECRET?.trim() || undefined),
    EMAIL: emailResult.config,
    BILLING: billingResult.provider,
    BILLING_CONFIG: billingConfigResult.ok ? billingConfigResult.config : null,
    FEED: feedResult.config,
    NOTIFY: notifyResult.config,
    ILLUSTRATE: illustrateResult.config,
  };
}

let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    cached = parseEnv(process.env);
  }
  return cached;
}
