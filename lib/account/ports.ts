import type { EmailDriver } from "@/lib/email/driver";
import type { BillingDriver } from "@/lib/billing/driver";

// The slice of lib/storage a deletion needs.
export type StoragePort = {
  list(prefix: string): Promise<string[]>;
  deletePrefix(prefix: string): Promise<unknown>;
  delete(key: string): Promise<void>;
};

// The slice of the billing driver a deletion needs. Null means billing is off
// and nothing is cancelled.
export type BillingDeletionPort = Pick<BillingDriver, "cancelNow" | "deleteCustomer" | "customerExists">;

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
