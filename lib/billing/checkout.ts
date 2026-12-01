import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { appLink, linkOn } from "@/lib/email/links";
import { fail, ok, type Result } from "@/lib/result";
import type { BillingDriver } from "./driver";
import { effectivePlan } from "./plans";
import { storeCustomerId } from "./state";

export type CheckoutDeps = { driver: BillingDriver; now: () => Date; appUrl?: string };

const link = (deps: CheckoutDeps, path: string, query?: Record<string, string>) =>
  deps.appUrl ? linkOn(deps.appUrl, path, query) : appLink(path, query);

/**
 * Opens a Checkout for one plan. The customer is created on first use and its
 * id is stored on the subscription row at once, so the webhook can find the
 * account. Return links come from APP_URL, never from a request header. An
 * account that already pays changes plan through the portal, so it is refused.
 */
export async function startCheckout(
  db: Db,
  input: { userId: string; email: string; plan: "standard" | "plus" },
  deps: CheckoutDeps,
): Promise<Result<{ url: string }, "already_subscribed" | "billing_unavailable">> {
  const now = deps.now();
  const sub = await scoped(db, input.userId).subscription.get();
  const paid = (plan: string) => plan === "standard" || plan === "plus";
  if (sub && paid(effectivePlan(sub, now)) && sub.status !== "canceled") {
    return fail("already_subscribed", "You already have a paid plan.");
  }
  const created = await deps.driver.createCheckout({
    userId: input.userId,
    email: input.email,
    plan: input.plan,
    customerId: sub?.customerId ?? null,
    successUrl: link(deps, "/settings/plan", { checkout: "done" }),
    cancelUrl: link(deps, "/pricing"),
  });
  if (!created.ok) return fail("billing_unavailable", "Checkout is unavailable.");
  await storeCustomerId(db, input.userId, created.data.customerId, now);
  return ok({ url: created.data.url });
}

/** The provider's billing portal for an account that has a customer. */
export async function openPortal(
  db: Db,
  input: { userId: string },
  deps: CheckoutDeps,
): Promise<Result<{ url: string }, "no_customer" | "billing_unavailable">> {
  const sub = await scoped(db, input.userId).subscription.get();
  if (!sub?.customerId) return fail("no_customer", "There is no billing account yet.");
  const portal = await deps.driver.createPortal({ customerId: sub.customerId, returnUrl: link(deps, "/settings/plan") });
  if (!portal.ok) return fail("billing_unavailable", "The billing portal is unavailable.");
  return ok({ url: portal.data.url });
}
