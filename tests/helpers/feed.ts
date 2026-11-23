import fs from "node:fs";
import path from "node:path";
import type { Scoped } from "@/lib/db/scoped";
import type { FeedSourceFields, FeedSourceRow } from "@/lib/db/scoped/feed-source";
import type { FeedItemFields, FeedItemRow } from "@/lib/db/scoped/feed-item";
import { dedupeHash } from "@/lib/intake/dedupe";

let counter = 0;

// A company source for a new company, unless a company id is passed.
export async function seedFeedSource(
  s: Scoped,
  overrides: Partial<FeedSourceFields> = {},
): Promise<FeedSourceRow> {
  let companyId = overrides.companyId;
  const kind = overrides.kind ?? "company";
  if (kind === "company" && companyId === undefined) {
    counter += 1;
    const company = await s.company.insert({
      name: `Northwind Traders ${counter}`,
      nameKey: `northwindtraders${counter}`,
      tracked: true,
      atsKind: "greenhouse",
      atsOrg: `northwind${counter}`,
    });
    companyId = company.id;
  }
  return s.feedSource.insert({
    kind,
    companyId: kind === "company" ? companyId : null,
    ...overrides,
  });
}

export async function seedFeedItem(
  s: Scoped,
  sourceId: string,
  overrides: Partial<FeedItemFields> = {},
): Promise<FeedItemRow> {
  counter += 1;
  const roleTitle = overrides.roleTitle ?? `Product Designer ${counter}`;
  const companyName = overrides.companyName ?? "Northwind Traders";
  return s.feedItem.insert({
    sourceId,
    externalId: `ext-${String(counter).padStart(6, "0")}`,
    url: `https://boards.greenhouse.io/northwind/jobs/${4000000000 + counter}`,
    companyName,
    roleTitle,
    listingHash: "0".repeat(16),
    dedupeHash: dedupeHash({ companyName, roleTitle, location: overrides.location ?? null }),
    ...overrides,
  });
}

// One Lever listing page of `count` fictional postings, ids numbered from `offset`.
export function leverPage(count: number, offset = 0): string {
  const rows = Array.from({ length: count }, (_, n) => {
    const id = `00000000-0000-4000-8000-${String(offset + n + 1).padStart(12, "0")}`;
    return {
      id,
      text: `Product Designer ${offset + n + 1}`,
      hostedUrl: `https://jobs.lever.co/northwind/${id}`,
      categories: { location: "Remote, Europe", commitment: "Full-time" },
      description: "<div>Northwind Traders builds tools for warehouse teams.</div>",
      lists: [],
      additional: "",
      workplaceType: "remote",
      createdAt: 1767225600000 + (offset + n) * 60_000,
    };
  });
  return JSON.stringify(rows);
}

export function readFeedFixture(name: string): string {
  return fs.readFileSync(path.join(process.cwd(), "tests/fixtures/feed", name), "utf-8");
}

import type { GuardedFetch, GuardOptions, GuardResult } from "@/lib/intake/fetch-guard";

export type StubRoute = GuardResult | { text: string; contentType?: "html" | "json" | "xml" | "text" };

// A fetch that answers from a table of exact URLs with ready-made guard results, so a test can
// script failures that carry a status or a Retry-After. An unknown URL is a network error.
export function stubFetch(routes: Record<string, StubRoute>): GuardedFetch & { calls: { url: string; options: GuardOptions }[] } {
  const calls: { url: string; options: GuardOptions }[] = [];
  const fn = (async (url: string, options: GuardOptions): Promise<GuardResult> => {
    calls.push({ url, options });
    const route = routes[url];
    if (route === undefined) return { ok: false, code: "network_error", message: "network_error" };
    if ("ok" in route) return route;
    return {
      ok: true,
      data: {
        url,
        status: 200,
        contentType: route.contentType ?? options.accept,
        body: route.text,
        redirects: 0,
        etag: null,
        lastModified: null,
        retryAfterSeconds: null,
      },
    };
  }) as GuardedFetch & { calls: typeof calls };
  fn.calls = calls;
  return fn;
}

import type { Listing, ListingEntry } from "@/lib/feed/listing/types";
import { emptyListing } from "@/lib/feed/listing/types";

let entryCounter = 0;

export function entry(overrides: Partial<ListingEntry> = {}): ListingEntry {
  entryCounter += 1;
  const id = overrides.externalId ?? `ext-${String(entryCounter).padStart(6, "0")}`;
  return {
    externalId: id,
    url: `https://boards.greenhouse.io/northwind/jobs/${id}`,
    companyName: "Northwind Traders",
    roleTitle: "Product Designer",
    location: "Berlin, Germany",
    workMode: null,
    compMin: null,
    compMax: null,
    compCurrency: null,
    postedAt: null,
    ...overrides,
  };
}

export function listing(entries: ListingEntry[], overrides: Partial<Listing> = {}): Listing {
  return emptyListing({ entries, requests: 1, ...overrides });
}

// n items on a source, ids ext-seed-000001 and up.
export async function seedItems(s: Scoped, sourceId: string, n: number, overrides: Partial<FeedItemFields> = {}): Promise<FeedItemRow[]> {
  const rows: FeedItemRow[] = [];
  for (let i = 1; i <= n; i += 1) {
    rows.push(
      await seedFeedItem(s, sourceId, {
        externalId: `ext-seed-${String(i).padStart(6, "0")}`,
        roleTitle: `Seeded Role ${i}`,
        ...overrides,
      }),
    );
  }
  return rows;
}

import type { NotificationFields, NotificationRow } from "@/lib/db/scoped/notification";

let notificationCounter = 0;

// One unread batch notification for the caller; `createdAt` may be set so a test controls ordering.
export async function seedNotification(
  s: Scoped,
  overrides: Partial<NotificationFields> & { createdAt?: Date } = {},
): Promise<NotificationRow> {
  notificationCounter += 1;
  return s.notification.insert({
    kind: "feed_items",
    title: `${notificationCounter} new roles at 1 company`,
    body: "Product Designer · Northwind Traders",
    href: "/feed",
    itemIds: [],
    ...overrides,
  });
}
