import { describe, expect, it } from "vitest";
import { createStripeClient, createStripeDriver } from "@/lib/billing/stripe";
import { parseBillingConfig } from "@/lib/billing/config";

// Needs a Stripe account in test mode: set JOBSMITH_LIVE_STRIPE=1 with
// BILLING_PROVIDER=stripe, the four STRIPE_* variables (test keys only) and
// APP_URL. Skipped everywhere else, including CI.
const live = process.env.JOBSMITH_LIVE_STRIPE === "1";

describe.skipIf(!live)("live stripe test mode", () => {
  it("creates a checkout session and a portal session, then removes the customer", async () => {
    const parsed = parseBillingConfig(process.env, { strict: true });
    if (!parsed.ok || parsed.config?.provider !== "stripe") throw new Error("set BILLING_PROVIDER=stripe and its variables");
    expect(parsed.config.secretKey.startsWith("sk_test_")).toBe(true);
    const driver = createStripeDriver({ client: createStripeClient(parsed.config.secretKey), config: parsed.config });
    const checkout = await driver.createCheckout({
      userId: "live-check-user",
      email: "live-check@example.com",
      plan: "standard",
      customerId: null,
      successUrl: "https://example.com/settings/plan?checkout=done",
      cancelUrl: "https://example.com/pricing",
    });
    expect(checkout.ok).toBe(true);
    if (!checkout.ok) return;
    expect(checkout.data.url.startsWith("https://checkout.stripe.com/")).toBe(true);
    const portal = await driver.createPortal({ customerId: checkout.data.customerId, returnUrl: "https://example.com/settings/plan" });
    expect(portal.ok).toBe(true);
    expect((await driver.deleteCustomer(checkout.data.customerId)).ok).toBe(true);
    expect(await driver.customerExists(checkout.data.customerId)).toEqual({ ok: true, data: false });
  });
});
