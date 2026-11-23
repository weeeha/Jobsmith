import { features } from "@/lib/hosted/features";
import { getEmailDriver } from "@/lib/email";
import { getStorage } from "@/lib/storage";
import type { BillingDeletionPort, DeletionDeps } from "./ports";

// The billing driver loads on first use, so with billing off nothing under
// lib/billing is imported here.
function lazyBilling(): BillingDeletionPort {
  const driver = async () => {
    const { getBillingDriver } = await import("@/lib/billing");
    return getBillingDriver();
  };
  return {
    async cancelNow(subscriptionId) {
      return (await driver())?.cancelNow(subscriptionId) ?? { ok: true, data: null };
    },
    async deleteCustomer(customerId) {
      return (await driver())?.deleteCustomer(customerId) ?? { ok: true, data: null };
    },
    async customerExists(customerId) {
      return (await driver())?.customerExists(customerId) ?? { ok: true, data: false };
    },
  };
}

// The deletion dependencies of this running copy. Kept apart from runtime.ts so
// the maintenance tick can use it without loading the auth object.
export function deletionDeps(): DeletionDeps {
  return {
    storage: getStorage(),
    billing: features().billing ? lazyBilling() : null,
    email: getEmailDriver(),
    now: () => new Date(),
  };
}
