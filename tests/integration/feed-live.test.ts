import { describe, expect, it } from "vitest";
import { guardedFetch } from "@/lib/intake/fetch-guard";
import { readGreenhouse } from "@/lib/feed/listing/greenhouse";
import { readLever } from "@/lib/feed/listing/lever";
import { readAshby } from "@/lib/feed/listing/ashby";
import type { ReaderSource } from "@/lib/feed/listing/types";

// Opt-in smoke test against real public boards: it asserts the shape of one listing per vendor and
// nothing else. It is skipped unless the owner names a board through FEED_LIVE_GREENHOUSE_ORG,
// FEED_LIVE_LEVER_ORG or FEED_LIVE_ASHBY_ORG. The test suite never touches the network otherwise.
const source = (kind: "greenhouse" | "lever" | "ashby", org: string): ReaderSource => ({
  kind: "company",
  companyName: null,
  ats: { kind, org, region: "us" },
  careersUrl: null,
  url: null,
  params: {},
  etag: null,
  lastModified: null,
  robotsCheckedAt: null,
  robotsAllowed: null,
});
const deps = { fetch: guardedFetch, now: () => new Date() };

const cases = [
  ["greenhouse", process.env.FEED_LIVE_GREENHOUSE_ORG, readGreenhouse],
  ["lever", process.env.FEED_LIVE_LEVER_ORG, readLever],
  ["ashby", process.env.FEED_LIVE_ASHBY_ORG, readAshby],
] as const;

describe.each(cases)("live %s listing", (kind, org, reader) => {
  it.skipIf(!org)("reads one real listing and every entry has an id, a link and a title", async () => {
    const result = await reader(source(kind, org as string), deps);
    if (!result.ok) throw new Error(`live ${kind} read failed: ${result.code}`);
    expect(Array.isArray(result.data.entries)).toBe(true);
    for (const entry of result.data.entries) {
      expect(typeof entry.externalId).toBe("string");
      expect(typeof entry.url).toBe("string");
      expect(typeof entry.roleTitle).toBe("string");
    }
  });
});
