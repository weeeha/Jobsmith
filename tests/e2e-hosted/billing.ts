import fs from "node:fs";
import path from "node:path";
import { request as playwrightRequest } from "@playwright/test";
import { FAKE_WEBHOOK_SECRET } from "@/lib/billing/config";
import type { BillingEvent } from "@/lib/billing/driver";
import { signFakeEvent } from "@/lib/billing/fake";
import { createFileBillingStore } from "@/lib/billing/fake-store";
import { PLANS } from "@/lib/billing/plans";
import { CRON_SECRET, query } from "./hosted-account";

// The fake provider's files, shared with the server through BILLING_FAKE_DIR.
export const BILLING_DIR = path.resolve(".jobsmith/e2e-billing");
const WEBHOOK_LOG = path.join(BILLING_DIR, "webhook-log.jsonl");

const store = () => createFileBillingStore(BILLING_DIR);
const baseURL = () => process.env.HOSTED_E2E_BASE_URL ?? "http://localhost:3100";
const hex = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

type Row = { user_id: string; customer_id: string | null; subscription_id: string | null };

async function subscriptionOf(email: string): Promise<Row & { plan: string }> {
  const [row] = await query<Row & { plan: string }>(
    `SELECT s.user_id, s.customer_id, s.subscription_id, s.plan FROM subscription s JOIN "user" u ON u.id = s.user_id WHERE u.email = $1`,
    [email],
  );
  if (!row?.customer_id || !row.subscription_id) throw new Error(`${email} has no paid subscription yet`);
  return row;
}

/** Posts one signed event to the webhook the way the provider would, and records it. */
export async function postEvent(event: BillingEvent, now = new Date()): Promise<number> {
  const { body, headers } = signFakeEvent(event, FAKE_WEBHOOK_SECRET, now);
  fs.mkdirSync(BILLING_DIR, { recursive: true });
  fs.appendFileSync(WEBHOOK_LOG, `${body}\n`);
  const context = await playwrightRequest.newContext({ baseURL: baseURL() });
  try {
    const response = await context.post("/api/billing/webhook", { data: body, headers: { ...Object.fromEntries(headers), "content-type": "application/json" }, maxRedirects: 0 });
    return response.status();
  } finally {
    await context.dispose();
  }
}

/** Moves the account's subscription to another plan at the provider, then tells the webhook. */
export async function fakeUpgrade(email: string, plan: "standard" | "plus"): Promise<number> {
  const row = await subscriptionOf(email);
  const state = store().read();
  const sub = state.subscriptions[row.subscription_id!];
  state.subscriptions[sub.id] = { ...sub, plan };
  store().write(state);
  return postEvent({ type: "subscription_changed", eventId: `evt_fake_${hex()}`, createdAt: new Date(), customerId: row.customer_id!, subscriptionId: sub.id });
}

/** The provider fails the next charge: past_due there, invoice_failed to the app. */
export async function fakeFailRenewal(email: string): Promise<number> {
  const row = await subscriptionOf(email);
  const state = store().read();
  state.subscriptions[row.subscription_id!] = { ...state.subscriptions[row.subscription_id!], status: "past_due" };
  store().write(state);
  return postEvent({ type: "invoice_failed", eventId: `evt_fake_${hex()}`, createdAt: new Date(), customerId: row.customer_id!, subscriptionId: row.subscription_id });
}

/** A month passes at the provider and the renewal invoice is paid. */
export async function fakeRenew(email: string): Promise<number> {
  const row = await subscriptionOf(email);
  const state = store().read();
  const sub = state.subscriptions[row.subscription_id!];
  const start = new Date(sub.currentPeriodEnd);
  state.subscriptions[sub.id] = { ...sub, status: "active", currentPeriodStart: start, currentPeriodEnd: new Date(start.getTime() + 30 * 86_400_000) };
  store().write(state);
  return postEvent({ type: "invoice_paid", eventId: `evt_fake_${hex()}`, createdAt: new Date(), customerId: row.customer_id!, subscriptionId: sub.id, invoiceId: `in_fake_${hex()}` });
}

/** Makes the grace period end an hour ago, so the next tick lapses the plan. */
export async function expireGrace(email: string): Promise<void> {
  await query(`UPDATE subscription SET grace_ends_at = now() - interval '1 hour' WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`, [email]);
}

/** Runs the maintenance tick with the suite's secret and returns its step counts. */
export async function runTick(): Promise<Record<string, number>> {
  const context = await playwrightRequest.newContext({ baseURL: baseURL() });
  try {
    const response = await context.post("/api/jobs/tick", { headers: { authorization: `Bearer ${CRON_SECRET}` } });
    return ((await response.json()) as { steps: Record<string, number> }).steps;
  } finally {
    await context.dispose();
  }
}

/** Re-posts every body the fake provider has sent so far, freshly signed. Returns the statuses. */
export async function replayAll(): Promise<number[]> {
  if (!fs.existsSync(WEBHOOK_LOG)) return [];
  const bodies = fs.readFileSync(WEBHOOK_LOG, "utf8").split("\n").filter(Boolean);
  const statuses: number[] = [];
  for (const body of bodies) {
    const wire = JSON.parse(body) as BillingEvent & { createdAt: string };
    const { body: again, headers } = signFakeEvent({ ...wire, createdAt: new Date(wire.createdAt) } as BillingEvent, FAKE_WEBHOOK_SECRET, new Date());
    const context = await playwrightRequest.newContext({ baseURL: baseURL() });
    try {
      const response = await context.post("/api/billing/webhook", { data: again, headers: { ...Object.fromEntries(headers), "content-type": "application/json" }, maxRedirects: 0 });
      statuses.push(response.status());
    } finally {
      await context.dispose();
    }
  }
  return statuses;
}

/** What replay must leave alone: the plan, the balances and the number of ledger rows. */
export async function snapshot(email: string): Promise<{ plan: string; allowance: number; bonus: number; ledger: number; events: number }> {
  const [row] = await query<{ plan: string; allowance: number; bonus: number; ledger: string; events: string }>(
    `SELECT s.plan, a.allowance, a.bonus,
            (SELECT count(*) FROM credit_ledger l WHERE l.user_id = s.user_id) AS ledger,
            (SELECT count(*) FROM billing_event b WHERE b.user_id = s.user_id) AS events
       FROM subscription s JOIN credit_account a ON a.user_id = s.user_id JOIN "user" u ON u.id = s.user_id
      WHERE u.email = $1`,
    [email],
  );
  return { plan: row.plan, allowance: row.allowance, bonus: row.bonus, ledger: Number(row.ledger), events: Number(row.events) };
}

export const PLAN_CREDITS = { standard: PLANS.standard.credits, plus: PLANS.plus.credits };

/** The fake provider's own record, for the deletion check. */
export function fakeProviderState() {
  return store().read();
}
