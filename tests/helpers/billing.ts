import { createFakeBillingDriver, signFakeEvent } from "@/lib/billing/fake";
import { createMemoryBillingStore, type FakeBillingStore } from "@/lib/billing/fake-store";
import type { BillingDriver, BillingEvent } from "@/lib/billing/driver";

// Built at run time so no key-like literal sits in the repo.
export const TEST_WEBHOOK_SECRET = `whsec_${"k".repeat(24)}`;
export const TEST_APP_URL = "https://jobs.northwind.example";

export function memoryBilling(now: () => Date = () => new Date()): { store: FakeBillingStore; driver: BillingDriver } {
  const store = createMemoryBillingStore();
  const driver = createFakeBillingDriver({ store, config: { webhookSecret: TEST_WEBHOOK_SECRET }, now, appUrl: TEST_APP_URL });
  return { store, driver };
}

export function signedEvent(event: BillingEvent, now: Date): { body: string; headers: Headers } {
  return signFakeEvent(event, TEST_WEBHOOK_SECRET, now);
}
