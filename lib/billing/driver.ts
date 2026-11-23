import type { Result } from "@/lib/result";

// The app's own words for what a payment provider tells us. Nothing outside
// lib/billing/stripe.ts ever sees a provider type: every event is turned into
// one of these first.
export type BillingEvent =
  | { type: "checkout_completed"; eventId: string; createdAt: Date; userId: string | null; customerId: string; subscriptionId: string | null }
  | { type: "subscription_changed"; eventId: string; createdAt: Date; customerId: string; subscriptionId: string }
  | { type: "invoice_paid"; eventId: string; createdAt: Date; customerId: string; subscriptionId: string | null; invoiceId: string }
  | { type: "invoice_failed"; eventId: string; createdAt: Date; customerId: string; subscriptionId: string | null }
  | { type: "subscription_ended"; eventId: string; createdAt: Date; customerId: string; subscriptionId: string };

export type ProviderSubscription = {
  id: string;
  customerId: string;
  plan: "standard" | "plus";
  status: "trialing" | "active" | "past_due" | "canceled";
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
};

export interface BillingDriver {
  readonly name: "stripe" | "fake";
  createCheckout(input: {
    userId: string;
    email: string;
    plan: "standard" | "plus";
    customerId: string | null;
    successUrl: string;
    cancelUrl: string;
  }): Promise<Result<{ url: string; customerId: string }, "billing_error">>;
  createPortal(input: { customerId: string; returnUrl: string }): Promise<Result<{ url: string }, "billing_error">>;
  verifyWebhook(rawBody: string, headers: Headers): Result<BillingEvent, "bad_signature" | "unsupported">;
  getSubscription(subscriptionId: string): Promise<Result<ProviderSubscription | null, "billing_error">>;
  cancelNow(subscriptionId: string): Promise<Result<null, "billing_error">>;
  deleteCustomer(customerId: string): Promise<Result<null, "billing_error">>;
  customerExists(customerId: string): Promise<Result<boolean, "billing_error">>;
}

// A signature older than this is refused, as the real provider's own check does.
export const WEBHOOK_TOLERANCE_SECONDS = 300;
export const WEBHOOK_MAX_BYTES = 1_000_000;
// A failed renewal keeps the paid plan this long before the account drops to Free.
export const GRACE_DAYS = 7;
export const BILLING_EVENT_RETENTION_DAYS = 90;
