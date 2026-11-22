import { getEmailDriver } from "@/lib/email";
import { getStorage } from "@/lib/storage";
import type { DeletionDeps } from "./ports";

// The deletion dependencies of this running copy. Billing joins when the
// billing milestone wires its driver in. Kept apart from runtime.ts so the
// maintenance tick can use it without loading the auth object.
export function deletionDeps(): DeletionDeps {
  return {
    storage: getStorage(),
    billing: null,
    email: getEmailDriver(),
    now: () => new Date(),
  };
}
