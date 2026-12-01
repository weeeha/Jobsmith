import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, makeTestDb } from "../helpers/db";
import { memoryBilling, signedEvent, TEST_WEBHOOK_SECRET } from "../helpers/billing";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db/client";
import type { BillingEvent, ProviderSubscription } from "@/lib/billing/driver";
import { handleWebhook, type ApplyEvent } from "@/lib/billing/webhook";

const NOW = new Date("2026-11-22T10:00:00Z");
const PERIOD = { currentPeriodStart: new Date("2026-11-22T00:00:00Z"), currentPeriodEnd: new Date("2026-12-22T00:00:00Z"), cancelAtPeriodEnd: false };
const sub = (status: ProviderSubscription["status"]): ProviderSubscription => ({ id: "sub_fake_1", customerId: "cus_fake_1", plan: "standard", status, ...PERIOD });

const changed = (eventId: string): BillingEvent => ({ type: "subscription_changed", eventId, createdAt: NOW, customerId: "cus_fake_1", subscriptionId: "sub_fake_1" });
const ended = (eventId: string): BillingEvent => ({ type: "subscription_ended", eventId, createdAt: NOW, customerId: "cus_fake_1", subscriptionId: "sub_fake_1" });

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeEach(async () => {
  ctx = await makeTestDb();
});
afterEach(async () => {
  await ctx.close();
});

const rows = (db: Db) => db.select().from(schema.billingEvent);
const noop: ApplyEvent = async () => ({ outcome: "applied", userId: null });

function setup(apply: ApplyEvent = noop) {
  const billing = memoryBilling(() => NOW);
  const state = billing.store.read();
  state.subscriptions["sub_fake_1"] = sub("active");
  billing.store.write(state);
  const post = (event: BillingEvent, now = NOW) => {
    const { body, headers } = signedEvent(event, now);
    return handleWebhook(ctx.db, billing.driver, { rawBody: body, headers }, { now: () => NOW, apply });
  };
  return { ...billing, post };
}

describe("handleWebhook", () => {
  it("answers 401 and writes no row for no signature, a bad one and a stale one", async () => {
    const apply = vi.fn(noop);
    const { driver, post } = setup(apply);
    const event = changed("evt_1");
    const signed = signedEvent(event, NOW);
    const none = await handleWebhook(ctx.db, driver, { rawBody: signed.body, headers: new Headers() }, { now: () => NOW, apply });
    const bad = await handleWebhook(ctx.db, driver, { rawBody: `${signed.body} `, headers: signed.headers }, { now: () => NOW, apply });
    const stale = await post(event, new Date(NOW.getTime() - 301_000));
    expect([none.status, bad.status, stale.status]).toEqual([401, 401, 401]);
    expect(await rows(ctx.db)).toHaveLength(0);
    expect(apply).not.toHaveBeenCalled();
  });

  it("applies the same signed event once and answers 200 to the replay", async () => {
    const apply = vi.fn(noop);
    const { post } = setup(apply);
    expect((await post(changed("evt_1"))).status).toBe(200);
    expect((await post(changed("evt_1"))).status).toBe(200);
    expect(apply).toHaveBeenCalledTimes(1);
    const stored = await rows(ctx.db);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ provider: "fake", eventId: "evt_1", type: "subscription_changed", outcome: "applied" });
  });

  it("hands the provider's current state to apply, so an older event cannot undo a newer one", async () => {
    let mirrored: string | null = null;
    const apply: ApplyEvent = async (_tx, _event, provider) => {
      mirrored = provider?.status ?? "canceled";
      return { outcome: "applied", userId: null };
    };
    const { post } = setup(apply);
    await post(ended("evt_2"));
    await post(changed("evt_1"));
    expect(mirrored).toBe("active");
  });

  it("stores unknown_customer, answers 200 and writes nothing else", async () => {
    const apply: ApplyEvent = async () => ({ outcome: "unknown_customer", userId: null });
    const { post } = setup(apply);
    expect((await post(changed("evt_9"))).status).toBe(200);
    const stored = await rows(ctx.db);
    expect(stored).toHaveLength(1);
    expect(stored[0].outcome).toBe("unknown_customer");
  });

  it("answers 500 and keeps no row when apply throws, and a retry succeeds", async () => {
    let fail = true;
    const apply: ApplyEvent = async () => {
      if (fail) throw new Error("boom");
      return { outcome: "applied", userId: null };
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { post } = setup(apply);
    expect((await post(changed("evt_3"))).status).toBe(500);
    expect(await rows(ctx.db)).toHaveLength(0);
    // The log line names the type and the error class, nothing from the payload.
    expect(spy.mock.calls.flat().join(" ")).toContain("[billing] webhook_failed");
    spy.mockRestore();
    fail = false;
    expect((await post(changed("evt_3"))).status).toBe(200);
    expect(await rows(ctx.db)).toHaveLength(1);
  });

  it("answers 200 with no row for a signed body of an unsupported type", async () => {
    const apply = vi.fn(noop);
    const billing = memoryBilling(() => NOW);
    const body = JSON.stringify({ type: "charge.succeeded", eventId: "evt_x", createdAt: NOW.toISOString() });
    const t = Math.floor(NOW.getTime() / 1000);
    const v1 = createHmac("sha256", TEST_WEBHOOK_SECRET).update(`${t}.${body}`).digest("hex");
    const result = await handleWebhook(ctx.db, billing.driver, { rawBody: body, headers: new Headers({ "x-fake-signature": `t=${t},v1=${v1}` }) }, { now: () => NOW, apply });
    expect(result.status).toBe(200);
    expect(await rows(ctx.db)).toHaveLength(0);
    expect(apply).not.toHaveBeenCalled();
  });

  it("answers 413 before verification for a body over 1,000,000 bytes", async () => {
    const billing = memoryBilling(() => NOW);
    const verify = vi.spyOn(billing.driver, "verifyWebhook");
    const result = await handleWebhook(ctx.db, billing.driver, { rawBody: "x".repeat(1_000_001), headers: new Headers() }, { now: () => NOW, apply: noop });
    expect(result.status).toBe(413);
    expect(verify).not.toHaveBeenCalled();
  });

  it("records the user id the apply names and removes the row with the account", async () => {
    const user = await createTestUser(ctx.db, "riley@northwind.example");
    const { post } = setup(async () => ({ outcome: "applied", userId: user.id }));
    await post(changed("evt_7"));
    expect((await rows(ctx.db))[0].userId).toBe(user.id);
    await ctx.db.delete(schema.user).where(eq(schema.user.id, user.id));
    expect(await rows(ctx.db)).toHaveLength(0);
  });
});
