// The only file that imports the Stripe SDK. Everything else in the app sees the
// BillingDriver interface and the app's own BillingEvent words. Checkout is
// Stripe's hosted page: no Stripe script loads on any Jobsmith page.
import Stripe from "stripe";
import { fail, ok } from "@/lib/result";
import type { BillingConfig } from "./config";
import { WEBHOOK_TOLERANCE_SECONDS, type BillingDriver, type BillingEvent, type ProviderSubscription } from "./driver";

// Owner decision (spec assumption 3): turn on Stripe Tax collection in Checkout.
// Off until the owner has chosen between Stripe Tax and a merchant of record.
export const USE_STRIPE_TAX = false;

export const STRIPE_SIGNATURE_HEADER = "stripe-signature";

type StripeConfig = Extract<BillingConfig, { provider: "stripe" }>;

// The subset of the SDK the driver calls, in plain shapes, so a test passes an
// object literal and no Stripe type leaves this file.
export type StripeEventLike = {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
};

export type StripeSubscriptionLike = {
  id: string;
  customer: string | { id: string };
  status: string;
  cancel_at_period_end: boolean;
  items: { data: { current_period_start: number; current_period_end: number; price: { id: string } }[] };
};

export type StripeLike = {
  customers: {
    create(params: { email: string; metadata: { userId: string } }): Promise<{ id: string }>;
    retrieve(id: string): Promise<{ id: string; deleted?: boolean }>;
    del(id: string): Promise<unknown>;
  };
  checkout: { sessions: { create(params: Record<string, unknown>): Promise<{ url: string | null }> } };
  billingPortal: { sessions: { create(params: { customer: string; return_url: string }): Promise<{ url: string }> } };
  subscriptions: {
    retrieve(id: string): Promise<StripeSubscriptionLike>;
    cancel(id: string): Promise<unknown>;
  };
  webhooks: {
    constructEvent(payload: string, header: string, secret: string, tolerance: number): StripeEventLike;
  };
};

/** The real SDK client, shaped as StripeLike. Built only when a Stripe provider is configured. */
export function createStripeClient(secretKey: string): StripeLike {
  return new Stripe(secretKey) as unknown as StripeLike;
}

const str = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const idOf = (value: unknown): string | null =>
  str(value) ?? (value && typeof value === "object" ? str((value as { id?: unknown }).id) : null);

// The subscription id on an invoice moved under `parent.subscription_details` in
// recent API versions; older payloads carry it at the top.
function invoiceSubscription(object: Record<string, unknown>): string | null {
  const parent = object.parent as { subscription_details?: { subscription?: unknown } } | null | undefined;
  return idOf(parent?.subscription_details?.subscription) ?? idOf(object.subscription);
}

/** Maps one Stripe event to the app's event, or null for a type the app does not handle. */
export function mapStripeEvent(event: StripeEventLike): BillingEvent | null {
  const object = event.data.object;
  const createdAt = new Date(event.created * 1000);
  const eventId = event.id;
  const customerId = idOf(object.customer);
  switch (event.type) {
    case "checkout.session.completed": {
      if (!customerId) return null;
      const metadata = object.metadata as { userId?: unknown } | null | undefined;
      return {
        type: "checkout_completed",
        eventId,
        createdAt,
        userId: str(object.client_reference_id) ?? str(metadata?.userId),
        customerId,
        subscriptionId: idOf(object.subscription),
      };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const subscriptionId = str(object.id);
      if (!customerId || !subscriptionId) return null;
      return { type: "subscription_changed", eventId, createdAt, customerId, subscriptionId };
    }
    case "customer.subscription.deleted": {
      const subscriptionId = str(object.id);
      if (!customerId || !subscriptionId) return null;
      return { type: "subscription_ended", eventId, createdAt, customerId, subscriptionId };
    }
    case "invoice.paid": {
      const invoiceId = str(object.id);
      if (!customerId || !invoiceId) return null;
      return { type: "invoice_paid", eventId, createdAt, customerId, subscriptionId: invoiceSubscription(object), invoiceId };
    }
    case "invoice.payment_failed": {
      if (!customerId) return null;
      return { type: "invoice_failed", eventId, createdAt, customerId, subscriptionId: invoiceSubscription(object) };
    }
    default:
      return null;
  }
}

function mapStatus(status: string): ProviderSubscription["status"] {
  switch (status) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    // past_due, incomplete, unpaid, paused and anything new: payment needs attention.
    default:
      return "past_due";
  }
}

function errorCode(error: unknown): string | null {
  return error && typeof error === "object" && typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : null;
}

export function createStripeDriver(options: { client: StripeLike; config: StripeConfig }): BillingDriver {
  const { client, config } = options;
  const failed = (message: string) => fail("billing_error" as const, message);
  return {
    name: "stripe",
    async createCheckout(input) {
      try {
        let customerId = input.customerId;
        if (!customerId) {
          const customer = await client.customers.create({ email: input.email, metadata: { userId: input.userId } });
          customerId = customer.id;
        }
        const price = input.plan === "plus" ? config.pricePlus : config.priceStandard;
        const session = await client.checkout.sessions.create({
          mode: "subscription",
          customer: customerId,
          client_reference_id: input.userId,
          line_items: [{ price, quantity: 1 }],
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          subscription_data: { metadata: { userId: input.userId } },
          ...(USE_STRIPE_TAX
            ? { automatic_tax: { enabled: true }, billing_address_collection: "required", customer_update: { address: "auto" } }
            : {}),
        });
        if (!session.url) return failed("Checkout returned no address.");
        return ok({ url: session.url, customerId });
      } catch (error) {
        return failed(`Checkout failed (${errorCode(error) ?? "error"}).`);
      }
    },
    async createPortal(input) {
      try {
        const session = await client.billingPortal.sessions.create({ customer: input.customerId, return_url: input.returnUrl });
        return ok({ url: session.url });
      } catch (error) {
        return failed(`Portal failed (${errorCode(error) ?? "error"}).`);
      }
    },
    verifyWebhook(rawBody, headers) {
      const signature = headers.get(STRIPE_SIGNATURE_HEADER);
      if (!signature) return fail("bad_signature", "Missing signature.");
      let event: StripeEventLike;
      try {
        event = client.webhooks.constructEvent(rawBody, signature, config.webhookSecret, WEBHOOK_TOLERANCE_SECONDS);
      } catch {
        return fail("bad_signature", "The signature does not match.");
      }
      const mapped = mapStripeEvent(event);
      return mapped ? ok(mapped) : fail("unsupported", "Not an event this app handles.");
    },
    async getSubscription(subscriptionId) {
      try {
        const sub = await client.subscriptions.retrieve(subscriptionId);
        const item = sub.items.data[0];
        if (!item) return ok(null);
        const plan =
          item.price.id === config.priceStandard ? "standard" : item.price.id === config.pricePlus ? "plus" : null;
        if (!plan) return ok(null);
        return ok({
          id: sub.id,
          customerId: idOf(sub.customer) ?? "",
          plan,
          status: mapStatus(sub.status),
          currentPeriodStart: new Date(item.current_period_start * 1000),
          currentPeriodEnd: new Date(item.current_period_end * 1000),
          cancelAtPeriodEnd: sub.cancel_at_period_end,
        });
      } catch (error) {
        if (errorCode(error) === "resource_missing") return ok(null);
        return failed(`Subscription read failed (${errorCode(error) ?? "error"}).`);
      }
    },
    async cancelNow(subscriptionId) {
      try {
        await client.subscriptions.cancel(subscriptionId);
        return ok(null);
      } catch (error) {
        // Already gone counts as canceled.
        if (errorCode(error) === "resource_missing") return ok(null);
        return failed(`Cancel failed (${errorCode(error) ?? "error"}).`);
      }
    },
    async deleteCustomer(customerId) {
      try {
        await client.customers.del(customerId);
        return ok(null);
      } catch (error) {
        if (errorCode(error) === "resource_missing") return ok(null);
        return failed(`Customer delete failed (${errorCode(error) ?? "error"}).`);
      }
    },
    async customerExists(customerId) {
      try {
        const customer = await client.customers.retrieve(customerId);
        return ok(customer.deleted !== true);
      } catch (error) {
        if (errorCode(error) === "resource_missing") return ok(false);
        return failed(`Customer read failed (${errorCode(error) ?? "error"}).`);
      }
    },
  };
}
