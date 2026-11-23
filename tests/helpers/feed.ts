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
