import { describe, expect, it } from "vitest";
import { FAKE_WEBHOOK_SECRET, DEFAULT_FAKE_DIR, parseBillingConfig } from "@/lib/billing/config";

const stripe = {
  BILLING_PROVIDER: "stripe",
  STRIPE_SECRET_KEY: "k".repeat(24),
  STRIPE_WEBHOOK_SECRET: "w".repeat(24),
  STRIPE_PRICE_STANDARD: "price_standard_fiction",
  STRIPE_PRICE_PLUS: "price_plus_fiction",
};

describe("parseBillingConfig", () => {
  it("is off when unset or blank", () => {
    expect(parseBillingConfig({}, { strict: true })).toEqual({ ok: true, config: null });
    expect(parseBillingConfig({ BILLING_PROVIDER: "  " }, { strict: false })).toEqual({ ok: true, config: null });
  });

  it("names every missing Stripe variable", () => {
    for (const name of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_STANDARD", "STRIPE_PRICE_PLUS"] as const) {
      const source: Record<string, string | undefined> = { ...stripe, [name]: undefined };
      expect(parseBillingConfig(source, { strict: true })).toEqual({ ok: false, invalid: [name] });
    }
    expect(parseBillingConfig({ BILLING_PROVIDER: "stripe" }, { strict: true })).toMatchObject({ ok: false });
  });

  it("builds a Stripe config", () => {
    expect(parseBillingConfig(stripe, { strict: true })).toEqual({
      ok: true,
      config: {
        provider: "stripe",
        secretKey: stripe.STRIPE_SECRET_KEY,
        webhookSecret: stripe.STRIPE_WEBHOOK_SECRET,
        priceStandard: "price_standard_fiction",
        pricePlus: "price_plus_fiction",
      },
    });
  });

  it("refuses an unknown provider", () => {
    expect(parseBillingConfig({ BILLING_PROVIDER: "other" }, { strict: false })).toEqual({ ok: false, invalid: ["BILLING_PROVIDER"] });
  });

  it("refuses fake when strict and builds it with the defaults when allowed", () => {
    expect(parseBillingConfig({ BILLING_PROVIDER: "fake" }, { strict: true })).toEqual({ ok: false, invalid: ["BILLING_PROVIDER"] });
    expect(parseBillingConfig({ BILLING_PROVIDER: "fake" }, { strict: false })).toEqual({
      ok: true,
      config: { provider: "fake", webhookSecret: FAKE_WEBHOOK_SECRET, dir: DEFAULT_FAKE_DIR },
    });
    expect(parseBillingConfig({ BILLING_PROVIDER: "fake", STRIPE_WEBHOOK_SECRET: "mine", BILLING_FAKE_DIR: "x/y" }, { strict: false })).toMatchObject({
      config: { webhookSecret: "mine", dir: "x/y" },
    });
  });
});
