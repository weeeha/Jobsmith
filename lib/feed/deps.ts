import { isDemoEmail } from "@/lib/demo/policy";
import { env } from "@/lib/env";
import { guardedFetch, type GuardedFetch } from "@/lib/intake/fetch-guard";
import type { FeedConfig } from "./config";
import { createFixtureFetch } from "./fixture-fetch";
import type { ScanDeps } from "./scan";

const FALLBACK_CONFIG: FeedConfig = { scanOff: false, fetchMode: "network", fixturesPath: null, maxCompanies: 100, scoresPerDayMax: 100, jsearchKey: null };

// The environment's Feed settings; a process with no usable environment (a script, a test)
// reads the defaults instead of failing.
export function currentFeedConfig(): FeedConfig {
  try {
    return env().FEED;
  } catch {
    return FALLBACK_CONFIG;
  }
}

// The guard, or the fixture fetch when FEED_FETCH=fixtures (tests only). A config can be
// passed in; the default is the process environment's.
export function feedFetch(config: FeedConfig = currentFeedConfig()): GuardedFetch {
  if (config.fetchMode === "fixtures" && config.fixturesPath) return createFixtureFetch(config.fixturesPath);
  return guardedFetch;
}

export function feedDeps(config: FeedConfig = currentFeedConfig()): ScanDeps {
  return { fetch: feedFetch(config), now: () => new Date(), rand: Math.random, jsearchKey: config.jsearchKey };
}

// The key is the operator's and its monthly allowance is small, so a throwaway demo account
// never gets it. Null means this person cannot add a keyword search.
export function searchKeyFor(email: string, config: FeedConfig = currentFeedConfig()): string | null {
  return isDemoEmail(email) ? null : config.jsearchKey;
}
