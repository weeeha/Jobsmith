import { env } from "@/lib/env";
import { createFakeBillingDriver } from "./fake";
import { createFileBillingStore } from "./fake-store";
import type { BillingConfig } from "./config";
import type { BillingDriver } from "./driver";

export * from "./driver";

export function driverFromBillingConfig(config: BillingConfig): BillingDriver {
  if (config.provider === "fake") {
    return createFakeBillingDriver({ store: createFileBillingStore(config.dir), config });
  }
  // The Stripe driver arrives with its own task; until then a configured
  // `stripe` provider has no driver and billing stays unavailable.
  throw new Error("The Stripe billing driver is not built yet.");
}

let cached: BillingDriver | null | undefined;

/**
 * The driver for this copy, or null when billing is off. Callers load this
 * module through `await import()` behind `features().billing`, so with billing
 * off nothing under lib/billing loads.
 */
export function getBillingDriver(): BillingDriver | null {
  if (cached === undefined) {
    const config = env().BILLING_CONFIG;
    cached = config ? driverFromBillingConfig(config) : null;
  }
  return cached;
}
