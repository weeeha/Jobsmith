import { env } from "@/lib/env";
import { guardedFetch, type GuardedFetch } from "@/lib/intake/fetch-guard";
import type { FeedConfig } from "./config";
import { createFixtureFetch } from "./fixture-fetch";
import type { ScanDeps } from "./scan";

// The guard, or the fixture fetch when FEED_FETCH=fixtures (tests only). A config can be
// passed in; the default is the process environment's.
export function feedFetch(config: FeedConfig = env().FEED): GuardedFetch {
  if (config.fetchMode === "fixtures" && config.fixturesPath) return createFixtureFetch(config.fixturesPath);
  return guardedFetch;
}

export function feedDeps(config: FeedConfig = env().FEED): ScanDeps {
  return { fetch: feedFetch(config), now: () => new Date(), rand: Math.random };
}
