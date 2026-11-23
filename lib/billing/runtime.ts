import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import { fakeDriversAllowed } from "@/lib/hosted/config";
import { appLink } from "@/lib/email/links";
import { fail, type Result } from "@/lib/result";
import { openPortal, startCheckout } from "./checkout";
import { failFakePayment, fakeSession, payFakeCheckout, type FakeCheckoutDeps } from "./fake-checkout";
import { createFileBillingStore } from "./fake-store";
import { getBillingDriver } from "./index";
import { effectivePlan, type PlanName } from "./plans";
import { runWebhook } from "./webhook-run";

// The billing of this running copy: its database and its driver. Pages and
// actions call these, so app/ never imports the database client.
type User = { id: string; email: string };

export async function startCheckoutForUser(user: User, plan: "standard" | "plus") {
  const driver = getBillingDriver();
  if (!driver) return fail("billing_unavailable", "Billing is off.");
  return startCheckout(getDb(), { userId: user.id, email: user.email, plan }, { driver, now: () => new Date() });
}

export async function openPortalForUser(user: User) {
  const driver = getBillingDriver();
  if (!driver) return fail("billing_unavailable", "Billing is off.");
  return openPortal(getDb(), { userId: user.id }, { driver, now: () => new Date() });
}

/** The plan and status the subscription row holds now, which the return page polls. */
export async function readPlanForUser(userId: string): Promise<{ plan: PlanName; status: string }> {
  const sub = await scoped(getDb(), userId).subscription.get();
  return { plan: effectivePlan(sub, new Date()), status: sub?.status ?? "none" };
}

export const WEBHOOK_LOG = "webhook-log.jsonl";

// The development checkout exists only on the fake driver and only where fake
// drivers are allowed (never a production deployment).
export function fakeCheckoutDeps(): FakeCheckoutDeps | null {
  const config = env().BILLING_CONFIG;
  if (!config || config.provider !== "fake" || !fakeDriversAllowed(process.env)) return null;
  return {
    store: createFileBillingStore(config.dir),
    webhookSecret: config.webhookSecret,
    now: () => new Date(),
    // In process, through the same handler the route calls.
    post: async (body, headers) => {
      // The fake provider keeps what it sent, so a test can replay every delivery.
      fs.mkdirSync(config.dir, { recursive: true });
      fs.appendFileSync(path.join(config.dir, WEBHOOK_LOG), `${body}\n`);
      return (await runWebhook(new Request(appLink("/api/billing/webhook"), { method: "POST", body, headers }))).status;
    },
  };
}

export async function fakeCheckoutSession(userId: string, sessionId: string) {
  const deps = fakeCheckoutDeps();
  return deps ? fakeSession(deps, sessionId, userId) : null;
}

export async function fakeCheckoutAct(userId: string, sessionId: string, action: "pay" | "fail"): Promise<Result<{ redirect: string }, "not_found" | "webhook_failed">> {
  const deps = fakeCheckoutDeps();
  if (!deps) return fail("not_found", "No such checkout.");
  return action === "pay" ? payFakeCheckout(deps, sessionId, userId) : failFakePayment(deps, sessionId, userId);
}
