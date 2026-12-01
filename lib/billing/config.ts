import { fakeDriversAllowed } from "@/lib/hosted/config";

// Operator variables this module reads (see tests/unit/env-inventory.test.ts).
// BILLING_FAKE_DIR is a test switch and stays out.
export const ENV_NAMES = [
  "BILLING_PROVIDER",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PLUS",
] as const;

export const FAKE_WEBHOOK_SECRET = "fake-billing-webhook-secret";
export const DEFAULT_FAKE_DIR = ".jobsmith/billing";

export type BillingConfig =
  | { provider: "stripe"; secretKey: string; webhookSecret: string; priceStandard: string; pricePlus: string }
  | { provider: "fake"; webhookSecret: string; dir: string };

type Source = Record<string, string | undefined>;

const value = (source: Source, name: string): string | null => source[name]?.trim() || null;

/**
 * Off when BILLING_PROVIDER is unset or blank. `stripe` needs its four
 * variables; `fake` is refused when the boot is strict (a production
 * deployment), because it writes to disk and skips the real signature scheme.
 * Names only in the error list, never values.
 */
export function parseBillingConfig(
  source: Source,
  options: { strict: boolean },
): { ok: true; config: BillingConfig | null } | { ok: false; invalid: string[] } {
  const provider = value(source, "BILLING_PROVIDER");
  if (!provider) return { ok: true, config: null };
  if (provider === "stripe") {
    const secretKey = value(source, "STRIPE_SECRET_KEY");
    const webhookSecret = value(source, "STRIPE_WEBHOOK_SECRET");
    const priceStandard = value(source, "STRIPE_PRICE_STANDARD");
    const pricePlus = value(source, "STRIPE_PRICE_PLUS");
    const invalid = [
      !secretKey && "STRIPE_SECRET_KEY",
      !webhookSecret && "STRIPE_WEBHOOK_SECRET",
      !priceStandard && "STRIPE_PRICE_STANDARD",
      !pricePlus && "STRIPE_PRICE_PLUS",
    ].filter((name): name is string => typeof name === "string");
    if (invalid.length > 0) return { ok: false, invalid };
    return { ok: true, config: { provider: "stripe", secretKey: secretKey!, webhookSecret: webhookSecret!, priceStandard: priceStandard!, pricePlus: pricePlus! } };
  }
  if (provider === "fake") {
    if (options.strict) return { ok: false, invalid: ["BILLING_PROVIDER"] };
    return {
      ok: true,
      config: {
        provider: "fake",
        webhookSecret: value(source, "STRIPE_WEBHOOK_SECRET") ?? FAKE_WEBHOOK_SECRET,
        dir: value(source, "BILLING_FAKE_DIR") ?? DEFAULT_FAKE_DIR,
      },
    };
  }
  return { ok: false, invalid: ["BILLING_PROVIDER"] };
}

// Strict follows the hosted rule: a production deployment never loads a fake driver.
export function billingStrict(source: Source): boolean {
  return !fakeDriversAllowed(source);
}
