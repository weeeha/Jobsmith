import type { Db } from "@/lib/db/client";
import { startTrial } from "@/lib/billing/state";
import { features } from "@/lib/hosted/features";

// Runs once when an account's address is verified (and for the first account at
// creation). With credits on it starts the trial: the subscription, the credit
// account and the grant arrive here and nowhere earlier, so an address that was
// never proven holds no credits. Safe to call twice: startTrial writes once.
// `credits` lets the auth build say what it was built for; without it the
// environment decides.
export async function afterVerified(
  db: Db,
  userId: string,
  now: Date,
  options: { credits?: boolean } = {},
): Promise<void> {
  const credits = options.credits ?? features().credits;
  if (!credits) return;
  await startTrial(db, userId, now);
}
