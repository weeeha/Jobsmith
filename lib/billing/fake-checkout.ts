import { fail, ok, type Result } from "@/lib/result";
import { signFakeEvent } from "./fake";
import type { FakeBillingStore } from "./fake-store";
import type { BillingEvent } from "./driver";

// What the development checkout page does. It plays the provider: it records a
// subscription in the fake store and posts signed events to the same webhook
// handler a real provider would call, so the page proves the real path.
export type FakeCheckoutDeps = {
  store: FakeBillingStore;
  webhookSecret: string;
  // Delivers one signed body to the webhook and returns its status.
  post: (body: string, headers: Headers) => Promise<number>;
  now: () => Date;
};

const hex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function deliver(deps: FakeCheckoutDeps, event: BillingEvent): Promise<boolean> {
  const { body, headers } = signFakeEvent(event, deps.webhookSecret, deps.now());
  return (await deps.post(body, headers)) === 200;
}

export function fakeSession(deps: Pick<FakeCheckoutDeps, "store">, sessionId: string, userId: string) {
  const session = deps.store.read().sessions[sessionId];
  return session && session.userId === userId ? session : null;
}

/** "Pay": a subscription appears at the provider, then checkout_completed and invoice_paid arrive. */
export async function payFakeCheckout(
  deps: FakeCheckoutDeps,
  sessionId: string,
  userId: string,
): Promise<Result<{ redirect: string }, "not_found" | "webhook_failed">> {
  const session = fakeSession(deps, sessionId, userId);
  if (!session) return fail("not_found", "No such checkout.");
  const now = deps.now();
  const subscriptionId = `sub_fake_${hex(6)}`;
  const state = deps.store.read();
  state.subscriptions[subscriptionId] = {
    id: subscriptionId,
    customerId: session.customerId,
    plan: session.plan,
    status: "active",
    currentPeriodStart: now,
    currentPeriodEnd: new Date(now.getTime() + 30 * 86_400_000),
    cancelAtPeriodEnd: false,
  };
  deps.store.write(state);
  const base = { createdAt: now, customerId: session.customerId, subscriptionId };
  const completed = await deliver(deps, { type: "checkout_completed", eventId: `evt_fake_${hex(6)}`, userId, ...base });
  const paid = completed && (await deliver(deps, { type: "invoice_paid", eventId: `evt_fake_${hex(6)}`, invoiceId: `in_fake_${hex(6)}`, ...base }));
  return paid ? ok({ redirect: session.successUrl }) : fail("webhook_failed", "The webhook did not accept the event.");
}

/** "Fail payment": the customer's subscription goes past_due and invoice_failed arrives. */
export async function failFakePayment(
  deps: FakeCheckoutDeps,
  sessionId: string,
  userId: string,
): Promise<Result<{ redirect: string }, "not_found" | "webhook_failed">> {
  const session = fakeSession(deps, sessionId, userId);
  if (!session) return fail("not_found", "No such checkout.");
  const state = deps.store.read();
  const sub = Object.values(state.subscriptions).find((s) => s.customerId === session.customerId) ?? null;
  if (sub) {
    state.subscriptions[sub.id] = { ...sub, status: "past_due" };
    deps.store.write(state);
  }
  const sent = await deliver(deps, {
    type: "invoice_failed",
    eventId: `evt_fake_${hex(6)}`,
    createdAt: deps.now(),
    customerId: session.customerId,
    subscriptionId: sub?.id ?? null,
  });
  return sent ? ok({ redirect: session.cancelUrl }) : fail("webhook_failed", "The webhook did not accept the event.");
}
