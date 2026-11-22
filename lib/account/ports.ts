import type { EmailDriver } from "@/lib/email/driver";
import type { Result } from "@/lib/result";

// The slice of lib/storage a deletion needs.
export type StoragePort = {
  list(prefix: string): Promise<string[]>;
  deletePrefix(prefix: string): Promise<unknown>;
  delete(key: string): Promise<void>;
};

// The slice of the billing driver a deletion needs (a `Pick` of BillingDriver
// once it exists). Null means billing is off and nothing is cancelled.
export type BillingDeletionPort = {
  cancelNow(subscriptionId: string): Promise<Result<null, "billing_error">>;
  deleteCustomer(customerId: string): Promise<Result<null, "billing_error">>;
  customerExists(customerId: string): Promise<Result<boolean, "billing_error">>;
};

export type DeletionDeps = {
  storage: StoragePort | null;
  billing: BillingDeletionPort | null;
  email: EmailDriver | null;
  now: () => Date;
  // Defaults to features().hosted. Set by tests, and nothing else.
  hosted?: boolean;
};

export type Found = { tables: Record<string, number>; objects: number; customer: boolean };

export const DELETION_MAX_ATTEMPTS = 5;
