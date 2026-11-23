import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createFakeBillingDriver, signFakeEvent } from "@/lib/billing/fake";
import { createFileBillingStore } from "@/lib/billing/fake-store";
import type { BillingEvent } from "@/lib/billing/driver";
import { memoryBilling, signedEvent, TEST_APP_URL, TEST_WEBHOOK_SECRET } from "../helpers/billing";

const NOW = new Date("2026-11-22T10:00:00Z");
const event: BillingEvent = {
  type: "checkout_completed",
  eventId: "evt_fake_0001",
  createdAt: NOW,
  userId: "user-1",
  customerId: "cus_fake_aaaaaa",
  subscriptionId: "sub_fake_aaaaaa",
};

describe("fake billing driver", () => {
  it("hands out a checkout url under the app and a customer, and reuses a given customer", async () => {
    const { driver } = memoryBilling(() => NOW);
    const first = await driver.createCheckout({ userId: "u1", email: "riley@example.com", plan: "standard", customerId: null, successUrl: "https://x/s", cancelUrl: "https://x/c" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.data.url.startsWith(`${TEST_APP_URL}/dev/billing/checkout?session=cs_fake_`)).toBe(true);
    expect(first.data.customerId).toMatch(/^cus_fake_[0-9a-f]{12}$/);
    const again = await driver.createCheckout({ userId: "u1", email: "riley@example.com", plan: "plus", customerId: first.data.customerId, successUrl: "https://x/s", cancelUrl: "https://x/c" });
    expect(again.ok && again.data.customerId).toBe(first.data.customerId);
    expect((await driver.customerExists(first.data.customerId))).toEqual({ ok: true, data: true });
  });

  describe("verifyWebhook", () => {
    const { driver } = memoryBilling(() => NOW);

    it("accepts a signed body and returns the same event", () => {
      const { body, headers } = signedEvent(event, NOW);
      const result = driver.verifyWebhook(body, headers);
      expect(result).toEqual({ ok: true, data: event });
    });

    it("refuses a changed body, a missing header and a malformed one", () => {
      const { body, headers } = signedEvent(event, NOW);
      expect(driver.verifyWebhook(body.replace("user-1", "user-2"), headers)).toMatchObject({ ok: false, code: "bad_signature" });
      expect(driver.verifyWebhook(body, new Headers())).toMatchObject({ ok: false, code: "bad_signature" });
      expect(driver.verifyWebhook(body, new Headers({ "x-fake-signature": "nonsense" }))).toMatchObject({ ok: false, code: "bad_signature" });
    });

    it("keeps the 300 second tolerance of the real scheme: 299 passes, 301 does not", () => {
      const at = (seconds: number) => signFakeEvent(event, TEST_WEBHOOK_SECRET, new Date(NOW.getTime() - seconds * 1000));
      const fresh = at(299);
      expect(driver.verifyWebhook(fresh.body, fresh.headers).ok).toBe(true);
      const stale = at(301);
      expect(driver.verifyWebhook(stale.body, stale.headers)).toMatchObject({ ok: false, code: "bad_signature" });
    });

    it("refuses a body signed with another secret", () => {
      const { body, headers } = signFakeEvent(event, "another-secret", NOW);
      expect(driver.verifyWebhook(body, headers)).toMatchObject({ ok: false, code: "bad_signature" });
    });

    it("answers unsupported for a signed body of an unknown type", () => {
      const body = JSON.stringify({ type: "charge.succeeded", eventId: "e", createdAt: NOW.toISOString() });
      const t = Math.floor(NOW.getTime() / 1000);
      const v1 = createHmac("sha256", TEST_WEBHOOK_SECRET).update(`${t}.${body}`).digest("hex");
      expect(driver.verifyWebhook(body, new Headers({ "x-fake-signature": `t=${t},v1=${v1}` }))).toMatchObject({ ok: false, code: "unsupported" });
    });
  });

  it("answers a subscription, cancels it and deletes a customer", async () => {
    const { driver, store } = memoryBilling(() => NOW);
    expect(await driver.getSubscription("sub_unknown")).toEqual({ ok: true, data: null });
    const state = store.read();
    state.subscriptions.sub_1 = {
      id: "sub_1",
      customerId: "cus_1",
      plan: "standard",
      status: "active",
      currentPeriodStart: NOW,
      currentPeriodEnd: new Date(NOW.getTime() + 30 * 86_400_000),
      cancelAtPeriodEnd: false,
    };
    state.customers.cus_1 = { email: "a@b.example", userId: "u", deleted: false };
    store.write(state);
    const got = await driver.getSubscription("sub_1");
    expect(got.ok && got.data?.plan).toBe("standard");
    await driver.cancelNow("sub_1");
    const canceled = await driver.getSubscription("sub_1");
    expect(canceled.ok && canceled.data?.status).toBe("canceled");
    expect(await driver.customerExists("cus_1")).toEqual({ ok: true, data: true });
    await driver.deleteCustomer("cus_1");
    expect(await driver.customerExists("cus_1")).toEqual({ ok: true, data: false });
    expect(await driver.customerExists("cus_never")).toEqual({ ok: true, data: false });
  });
});

describe("the file store", () => {
  it("lets two driver instances over one directory see each other's writes, with dates kept", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "billing-store-"));
    try {
      const a = createFakeBillingDriver({ store: createFileBillingStore(dir), config: { webhookSecret: TEST_WEBHOOK_SECRET }, appUrl: TEST_APP_URL });
      const b = createFakeBillingDriver({ store: createFileBillingStore(dir), config: { webhookSecret: TEST_WEBHOOK_SECRET }, appUrl: TEST_APP_URL });
      const made = await a.createCheckout({ userId: "u", email: "a@b.example", plan: "plus", customerId: null, successUrl: "s", cancelUrl: "c" });
      if (!made.ok) throw new Error("checkout failed");
      expect(await b.customerExists(made.data.customerId)).toEqual({ ok: true, data: true });
      const store = createFileBillingStore(dir);
      const state = store.read();
      state.subscriptions.sub_f = { id: "sub_f", customerId: made.data.customerId, plan: "plus", status: "active", currentPeriodStart: new Date("2026-11-01T00:00:00Z"), currentPeriodEnd: new Date("2026-12-01T00:00:00Z"), cancelAtPeriodEnd: false };
      store.write(state);
      const read = await a.getSubscription("sub_f");
      expect(read.ok && read.data?.currentPeriodEnd).toEqual(new Date("2026-12-01T00:00:00Z"));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
