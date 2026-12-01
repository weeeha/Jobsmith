import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";

/**
 * Refuses uploads, pastes and bridge writes for a suspended account. A suspended
 * account keeps sign-in, reading, export and delete; the meter refuses its
 * metered calls on its own.
 */
export async function assertNotSuspended(s: Scoped): Promise<Result<null, "suspended">> {
  const account = await s.creditAccount.get();
  if (account?.suspendedAt) return fail("suspended", "This account is suspended. Writes are paused.");
  return ok(null);
}
