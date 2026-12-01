import { deletionDeps } from "@/lib/account/deps";
import { DEFAULT_GLOBAL_DAILY_CAP } from "@/lib/credits/costs";
import { getMeter } from "@/lib/credits/meter";
import { getDb } from "@/lib/db/client";
import { getEmailDriver } from "@/lib/email";
import { env } from "@/lib/env";
import { runTick } from "./tick";

// The tick of this running copy: its database and its drivers. The route calls
// this, so app/ never imports the database client.
export async function runTickNow(): Promise<Record<string, number>> {
  const hosted = env().HOSTED;
  return runTick(
    getDb(),
    {
      deletion: deletionDeps(),
      credits: {
        meter: getMeter(),
        email: getEmailDriver(),
        adminEmails: hosted?.adminEmails ?? [],
        globalCap: hosted?.globalDailyCap ?? DEFAULT_GLOBAL_DAILY_CAP,
      },
    },
    new Date(),
  );
}
