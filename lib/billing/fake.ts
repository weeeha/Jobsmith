import { createHmac, timingSafeEqual } from "node:crypto";
import { fail, ok } from "@/lib/result";
import { appLink, linkOn } from "@/lib/email/links";
import { WEBHOOK_TOLERANCE_SECONDS, type BillingDriver, type BillingEvent } from "./driver";
import type { FakeBillingStore } from "./fake-store";

export const FAKE_SIGNATURE_HEADER = "x-fake-signature";

type Wire = { type: BillingEvent["type"]; eventId: string; createdAt: string } & Record<string, unknown>;

const TYPES: readonly BillingEvent["type"][] = ["checkout_completed", "subscription_changed", "invoice_paid", "invoice_failed", "subscription_ended"];

function hmac(secret: string, signed: string): string {
  return createHmac("sha256", secret).update(signed).digest("hex");
}

/**
 * A signed webhook body in the scheme Stripe uses: `t=<unix seconds>,v1=<hex
 * hmac-sha256 over "<t>.<body>">`, so the fake is held to the same tolerance and
 * the same raw-body rule as the real one.
 */
export function signFakeEvent(event: BillingEvent, secret: string, now: Date): { body: string; headers: Headers } {
  const body = JSON.stringify({ ...event, createdAt: event.createdAt.toISOString() });
  const t = Math.floor(now.getTime() / 1000);
  const headers = new Headers({ [FAKE_SIGNATURE_HEADER]: `t=${t},v1=${hmac(secret, `${t}.${body}`)}` });
  return { body, headers };
}

function randomHex(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function createFakeBillingDriver(options: {
  store: FakeBillingStore;
  config: { webhookSecret: string };
  now?: () => Date;
  // The app's own address for the links the driver hands out; APP_URL when unset.
  appUrl?: string;
}): BillingDriver {
  const link = (path: string, query: Record<string, string>) =>
    options.appUrl ? linkOn(options.appUrl, path, query) : appLink(path, query);
  const now = options.now ?? (() => new Date());
  return {
    name: "fake",
    async createCheckout(input) {
      const state = options.store.read();
      const customerId =
        input.customerId ?? `cus_fake_${randomHex(6)}`;
      if (!state.customers[customerId]) {
        state.customers[customerId] = { email: input.email, userId: input.userId, deleted: false };
      }
      const session = `cs_fake_${randomHex(8)}`;
      state.sessions[session] = {
        userId: input.userId,
        email: input.email,
        plan: input.plan,
        customerId,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
      };
      options.store.write(state);
      return ok({ url: link("/dev/billing/checkout", { session }), customerId });
    },
    async createPortal(input) {
      return ok({ url: link("/dev/billing/checkout", { portal: input.customerId, return: input.returnUrl }) });
    },
    verifyWebhook(rawBody, headers) {
      const header = headers.get(FAKE_SIGNATURE_HEADER);
      const match = header ? /^t=(\d+),v1=([0-9a-f]+)$/.exec(header) : null;
      if (!match) return fail("bad_signature", "Missing or malformed signature.");
      const t = Number(match[1]);
      const age = Math.abs(now().getTime() / 1000 - t);
      if (age > WEBHOOK_TOLERANCE_SECONDS) return fail("bad_signature", "The signature is too old.");
      const expected = Buffer.from(hmac(options.config.webhookSecret, `${t}.${rawBody}`), "hex");
      const given = Buffer.from(match[2], "hex");
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
        return fail("bad_signature", "The signature does not match.");
      }
      let wire: Wire;
      try {
        wire = JSON.parse(rawBody) as Wire;
      } catch {
        return fail("unsupported", "Not an event.");
      }
      if (!TYPES.includes(wire.type)) return fail("unsupported", "Not an event this app handles.");
      return ok({ ...wire, createdAt: new Date(wire.createdAt) } as unknown as BillingEvent);
    },
    async getSubscription(subscriptionId) {
      return ok(options.store.read().subscriptions[subscriptionId] ?? null);
    },
    async cancelNow(subscriptionId) {
      const state = options.store.read();
      const sub = state.subscriptions[subscriptionId];
      if (sub) state.subscriptions[subscriptionId] = { ...sub, status: "canceled", cancelAtPeriodEnd: false };
      options.store.write(state);
      return ok(null);
    },
    async deleteCustomer(customerId) {
      const state = options.store.read();
      if (state.customers[customerId]) state.customers[customerId] = { ...state.customers[customerId], deleted: true };
      options.store.write(state);
      return ok(null);
    },
    async customerExists(customerId) {
      const customer = options.store.read().customers[customerId];
      return ok(Boolean(customer) && !customer!.deleted);
    },
  };
}
