import type { Db } from "@/lib/db/client";

// Runs once when an account's address is verified (and for the first account at
// creation). The credits milestone adds the trial grant here; until then there
// is nothing to do.
export async function afterVerified(db: Db, userId: string, now: Date): Promise<void> {
  void db;
  void userId;
  void now;
}
