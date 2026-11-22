import { deletionDeps } from "@/lib/account/deps";
import { getDb } from "@/lib/db/client";
import { runTick } from "./tick";

// The tick of this running copy: its database and its drivers. The route calls
// this, so app/ never imports the database client.
export async function runTickNow(): Promise<Record<string, number>> {
  return runTick(getDb(), { deletion: deletionDeps() }, new Date());
}
