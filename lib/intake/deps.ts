import { guardedFetch } from "./fetch-guard";
import { getAiDriver } from "@/lib/ai";
import type { ResolveDeps } from "./resolve";
import { getMeter } from "@/lib/credits/meter";
import { getDb } from "@/lib/db/client";
import { features } from "@/lib/hosted/features";

export type AddJobDeps = ResolveDeps & { now: () => Date; requestId: string };

export function intakeDeps(): AddJobDeps {
  return {
    fetch: guardedFetch,
    ai: getAiDriver(),
    now: () => new Date(),
    requestId: crypto.randomUUID(),
    // The credit meter is only built when credits are on; a self-hosted copy
    // never opens the connection just to find that nothing is metered.
    ...(features().credits ? { meter: getMeter(), db: getDb() } : {}),
  };
}
