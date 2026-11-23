import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createStripeDriver, mapStripeEvent, type StripeEventLike, type StripeLike } from "@/lib/billing/stripe";

const dir = path.join(process.cwd(), "tests/fixtures/stripe");
const fixture = <T = Record<string, unknown>>(name: string): T => JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8")) as T;

// Built at run time so no key-like literal sits in the repo.
const SECRET = "k".repeat(24);
const config = { provider: "stripe" as const, secretKey: SECRET, webhookSecret: `whsec_${SECRET}`, priceStandard: "price_standard_test", pricePlus: "price_plus_test" };

function client(overrides: Partial<StripeLike> = {}): StripeLike {
  return {
    customers: {
      create: vi.fn(async () => ({ id: "cus_NwTraders01" })),
      retrieve: vi.fn(async (id: string) => ({ id })),
      del: vi.fn(async () => ({})),
    },
    checkout: { sessions: { create: vi.fn(async () => ({ url: "https://checkout.example/c/pay" })) } },
    billingPortal: { sessions: { create: vi.fn(async () => ({ url: "https://billing.example/p/session" })) } },
    subscriptions: { retrieve: vi.fn(async () => fixture("subscription.standard") as never), cancel: vi.fn(async () => ({})) },
    webhooks: { constructEvent: vi.fn() },
    ...overrides,
  };
}

describe("event mapping", () => {
  it("maps each of the six payloads to the app's event", () => {
    const cases: [string, Record<string, unknown>][] = [
      ["checkout.session.completed", { type: "checkout_completed", userId: "user_northwind_1", customerId: "cus_NwTraders01", subscriptionId: "sub_NwTraders01" }],
      ["customer.subscription.created", { type: "subscription_changed", customerId: "cus_NwTraders01", subscriptionId: "sub_NwTraders01" }],
      ["customer.subscription.updated", { type: "subscription_changed", customerId: "cus_NwTraders01", subscriptionId: "sub_NwTraders01" }],
      ["customer.subscription.deleted", { type: "subscription_ended", customerId: "cus_NwTraders01", subscriptionId: "sub_NwTraders01" }],
      ["invoice.paid", { type: "invoice_paid", invoiceId: "in_NwTraders01", subscriptionId: "sub_NwTraders01" }],
      ["invoice.payment_failed", { type: "invoice_failed", subscriptionId: "sub_NwTraders01" }],
    ];
    for (const [name, expected] of cases) {
      const payload = fixture<StripeEventLike>(name);
      const mapped = mapStripeEvent(payload);
      expect(mapped, name).toMatchObject({ ...expected, eventId: payload.id });
      expect(mapped!.createdAt).toEqual(new Date(payload.created * 1000));
    }
  });

  it("takes the user id from the metadata when client_reference_id is empty", () => {
    expect(mapStripeEvent(fixture<StripeEventLike>("checkout.session.completed-metadata"))).toMatchObject({ userId: "user_northwind_2" });
  });

  it("returns null for a type the app does not handle", () => {
    expect(mapStripeEvent(fixture<StripeEventLike>("charge.succeeded"))).toBeNull();
  });
});

describe("verifyWebhook", () => {
  it("passes the raw body, header, secret and the 300-second tolerance to the SDK", () => {
    const constructEvent = vi.fn(() => fixture<StripeEventLike>("invoice.paid"));
    const driver = createStripeDriver({ client: client({ webhooks: { constructEvent } }), config });
    const result = driver.verifyWebhook("RAW", new Headers({ "stripe-signature": "t=1,v1=abc" }));
    expect(result.ok && result.data.type).toBe("invoice_paid");
    expect(constructEvent).toHaveBeenCalledWith("RAW", "t=1,v1=abc", config.webhookSecret, 300);
  });

  it("answers bad_signature when the SDK throws or the header is missing", () => {
    const constructEvent = vi.fn(() => {
      throw new Error("No signatures found matching the expected signature");
    });
    const driver = createStripeDriver({ client: client({ webhooks: { constructEvent } }), config });
    const bad = driver.verifyWebhook("RAW", new Headers({ "stripe-signature": "t=1,v1=abc" }));
    expect(!bad.ok && bad.code).toBe("bad_signature");
    const none = driver.verifyWebhook("RAW", new Headers());
    expect(!none.ok && none.code).toBe("bad_signature");
    expect(constructEvent).toHaveBeenCalledTimes(1);
  });

  it("answers unsupported for an event type it does not map", () => {
    const constructEvent = vi.fn(() => fixture<StripeEventLike>("charge.succeeded"));
    const driver = createStripeDriver({ client: client({ webhooks: { constructEvent } }), config });
    const result = driver.verifyWebhook("RAW", new Headers({ "stripe-signature": "x" }));
    expect(!result.ok && result.code).toBe("unsupported");
  });
});

describe("createCheckout", () => {
  const input = { userId: "user_northwind_1", email: "riley@northwind.example", plan: "plus" as const, customerId: null, successUrl: "https://app.example/settings/plan?checkout=done", cancelUrl: "https://app.example/pricing" };

  it("creates a customer first, then a subscription session with the plan's price", async () => {
    const c = client();
    const result = await createStripeDriver({ client: c, config }).createCheckout(input);
    expect(result).toEqual({ ok: true, data: { url: "https://checkout.example/c/pay", customerId: "cus_NwTraders01" } });
    expect(c.customers.create).toHaveBeenCalledWith({ email: input.email, metadata: { userId: input.userId } });
    expect(c.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: "cus_NwTraders01",
        client_reference_id: input.userId,
        line_items: [{ price: "price_plus_test", quantity: 1 }],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      }),
    );
  });

  it("creates no customer when one is given", async () => {
    const c = client();
    await createStripeDriver({ client: c, config }).createCheckout({ ...input, plan: "standard", customerId: "cus_existing" });
    expect(c.customers.create).not.toHaveBeenCalled();
    expect(c.checkout.sessions.create).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_existing", line_items: [{ price: "price_standard_test", quantity: 1 }] }));
  });

  it("answers billing_error when the client throws", async () => {
    const c = client({ checkout: { sessions: { create: vi.fn(async () => { throw Object.assign(new Error("boom"), { code: "api_error" }); }) } } });
    const result = await createStripeDriver({ client: c, config }).createCheckout(input);
    expect(!result.ok && result.code).toBe("billing_error");
  });
});

describe("portal, cancel and customers", () => {
  it("passes customer and return_url to the portal", async () => {
    const c = client();
    const result = await createStripeDriver({ client: c, config }).createPortal({ customerId: "cus_1", returnUrl: "https://app.example/settings/plan" });
    expect(result).toEqual({ ok: true, data: { url: "https://billing.example/p/session" } });
    expect(c.billingPortal.sessions.create).toHaveBeenCalledWith({ customer: "cus_1", return_url: "https://app.example/settings/plan" });
  });

  it("cancels at once and deletes the customer", async () => {
    const c = client();
    const driver = createStripeDriver({ client: c, config });
    expect((await driver.cancelNow("sub_1")).ok).toBe(true);
    expect(c.subscriptions.cancel).toHaveBeenCalledWith("sub_1");
    expect((await driver.deleteCustomer("cus_1")).ok).toBe(true);
    expect(c.customers.del).toHaveBeenCalledWith("cus_1");
  });

  it("customerExists is false for a deleted customer and for resource_missing, true for a live one", async () => {
    const deleted = client({ customers: { ...client().customers, retrieve: vi.fn(async (id: string) => ({ id, deleted: true })) } });
    expect(await createStripeDriver({ client: deleted, config }).customerExists("cus_1")).toEqual({ ok: true, data: false });
    const missing = client({ customers: { ...client().customers, retrieve: vi.fn(async () => { throw Object.assign(new Error("none"), { code: "resource_missing" }); }) } });
    expect(await createStripeDriver({ client: missing, config }).customerExists("cus_1")).toEqual({ ok: true, data: false });
    expect(await createStripeDriver({ client: client(), config }).customerExists("cus_1")).toEqual({ ok: true, data: true });
    const broken = client({ customers: { ...client().customers, retrieve: vi.fn(async () => { throw new Error("network"); }) } });
    const result = await createStripeDriver({ client: broken, config }).customerExists("cus_1");
    expect(!result.ok && result.code).toBe("billing_error");
  });
});

describe("getSubscription", () => {
  const withSub = (patch: Record<string, unknown>, priceId = "price_standard_test") =>
    client({
      subscriptions: {
        retrieve: vi.fn(async () => {
          const base = fixture<{ items: { data: Record<string, unknown>[] } }>("subscription.standard");
          return { ...base, ...patch, items: { data: [{ ...base.items.data[0], price: { id: priceId } }] } } as never;
        }),
        cancel: vi.fn(),
      },
    });

  it("maps the price id to the plan and carries dates and the cancel flag", async () => {
    const standard = await createStripeDriver({ client: withSub({}), config }).getSubscription("sub_1");
    expect(standard.ok && standard.data).toMatchObject({ plan: "standard", status: "active", cancelAtPeriodEnd: false, customerId: "cus_NwTraders01" });
    if (standard.ok && standard.data) {
      expect(standard.data.currentPeriodStart).toEqual(new Date(1795341600 * 1000));
      expect(standard.data.currentPeriodEnd).toEqual(new Date(1797933600 * 1000));
    }
    const plus = await createStripeDriver({ client: withSub({ cancel_at_period_end: true }, "price_plus_test"), config }).getSubscription("sub_1");
    expect(plus.ok && plus.data).toMatchObject({ plan: "plus", cancelAtPeriodEnd: true });
  });

  it("maps statuses, treating incomplete and unpaid as past_due", async () => {
    for (const [stripe, app] of [["trialing", "trialing"], ["active", "active"], ["past_due", "past_due"], ["canceled", "canceled"], ["incomplete", "past_due"], ["unpaid", "past_due"]] as const) {
      const result = await createStripeDriver({ client: withSub({ status: stripe }), config }).getSubscription("sub_1");
      expect(result.ok && result.data?.status, stripe).toBe(app);
    }
  });

  it("returns null for an unknown price", async () => {
    const result = await createStripeDriver({ client: withSub({}, "price_other"), config }).getSubscription("sub_1");
    expect(result).toEqual({ ok: true, data: null });
  });
});

describe("fixtures", () => {
  it("hold no key-like literal or card data", () => {
    for (const name of fs.readdirSync(dir)) {
      const text = fs.readFileSync(path.join(dir, name), "utf8");
      expect(text, name).not.toMatch(/(sk|pk|rk|whsec)_(live|test)_[A-Za-z0-9]{8,}/);
      expect(text, name).not.toMatch(/\b\d{13,19}\b/);
    }
  });
});
