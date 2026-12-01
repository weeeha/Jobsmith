import { z } from "zod";
import { parseAiConfig, type AiConfig } from "@/lib/ai/config";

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

export type Env = {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  APP_URL: string;
  ALLOW_SIGNUP: boolean;
  DEMO_MODE: boolean;
  SETUP_TOKEN: string | undefined;
  TRUSTED_ORIGINS: string[];
  AI: AiConfig | null;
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
  const illustrateResult = parseIllustrateConfig(source);

  if (!illustrateResult.ok && illustrateResult.message) throw new EnvError(illustrateResult.message);

  if (!result.success || !urlResult?.success || !aiResult.ok || !illustrateResult.ok) {
    const names = new Set<string>();
    if (!result.success) {
      for (const issue of result.error.issues) names.add(issue.path.join("."));
    }
    if (!urlResult?.success) names.add("APP_URL");
    if (!aiResult.ok) {
      for (const name of aiResult.invalid) names.add(name);
    }
    if (!illustrateResult.ok) {
      for (const name of illustrateResult.invalid) names.add(name);
    }
    throw new EnvError(`Invalid environment variables: ${[...names].join(", ")}`);
  }

  return {
    DATABASE_URL: result.data.DATABASE_URL,
    BETTER_AUTH_SECRET: result.data.BETTER_AUTH_SECRET,
    APP_URL: urlResult.data,
    ALLOW_SIGNUP: result.data.ALLOW_SIGNUP,
    DEMO_MODE: result.data.DEMO_MODE,
    SETUP_TOKEN: result.data.SETUP_TOKEN,
    TRUSTED_ORIGINS: resolveTrustedOrigins(source, urlResult.data),
    AI: aiResult.config,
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
