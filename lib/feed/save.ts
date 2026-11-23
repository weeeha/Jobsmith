import type { Scoped } from "@/lib/db/scoped";
import type { FeedItemRow } from "@/lib/db/scoped/feed-item";
import type { FitDeps } from "@/lib/fit/deps";
import { adoptFit } from "@/lib/fit/adopt";
import { loadFitProfile } from "@/lib/fit/profile";
import { queueFitScoring } from "@/lib/fit/score-opportunity";
import { parseStoredFit } from "@/lib/fit/stored";
import { fetchAtsPosting } from "@/lib/intake/ats";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";
import { createOpportunity } from "@/lib/pipeline/create";
import { findActiveDuplicate } from "@/lib/pipeline/duplicates";
import { fail, ok, type Result } from "@/lib/result";
import { applyDetail } from "./items";
import { logFeedError } from "./log";
import { readCareersDetail } from "./listing/careers-page";

export type SaveDeps = { fetch: GuardedFetch; fit: FitDeps; now: () => Date };
// scoreJob: the job was queued for scoring and the caller runs `scoreSafely` in `after()`.
export type SaveOutcome = { slug: string; kind: "created" | "already_saved" | "already_on_board"; scoreJob: boolean; opportunityId: string };

const DETAIL_TIMEOUT_MS = 8_000;
const ATS_VENDORS = ["greenhouse", "ashby", "lever"] as const;

// One detail call for an item that has no posting text yet. A failure continues with no
// text, as Core's manual add does.
export async function fetchBody(s: Scoped, item: FeedItemRow, deps: SaveDeps): Promise<void> {
  const signal = AbortSignal.timeout(DETAIL_TIMEOUT_MS);
  try {
    const company = item.companyId ? await s.company.getById(item.companyId) : null;
    const now = deps.now();
    const { preferences } = await loadFitProfile(s);
    const vendor = ATS_VENDORS.find((kind) => kind === company?.atsKind);
    if (vendor && company?.atsOrg) {
      const result = await fetchAtsPosting(
        { kind: vendor, org: company.atsOrg, region: company.atsRegion, jobId: item.externalId },
        deps.fetch,
        signal,
      );
      if (result.ok) {
        await applyDetail(s, item.id, { bodyMd: result.data.bodyMd, location: result.data.location, workMode: result.data.workMode }, { now, preferences });
      }
      return;
    }
    const result = await readCareersDetail(item.url, { fetch: deps.fetch, now: deps.now, signal });
    if (result.ok) await applyDetail(s, item.id, result.data, { now, preferences });
  } catch (error) {
    logFeedError(item.id, error);
  }
}

/** Add to board (spec 5.8): the one place a feed item becomes a job. */
export async function saveFeedItem(
  s: Scoped,
  itemId: string,
  deps: SaveDeps,
): Promise<Result<SaveOutcome, "not_found" | "invalid">> {
  let item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");

  // 1. Already saved: the job's slug.
  if (item.state === "saved" && item.opportunityId) {
    const job = await s.opportunity.getById(item.opportunityId);
    if (job) return ok({ slug: job.slug, kind: "already_saved", scoreJob: false, opportunityId: job.id });
  }

  // 2. No body yet: one detail call, 8 seconds at most.
  if (item.postingMd === null || item.postingMd.trim() === "") {
    await fetchBody(s, item, deps);
    item = (await s.feedItem.getById(itemId)) ?? item;
  }
  const now = deps.now();
  const family = [item.id, ...(await s.feedItem.listDuplicatesOf(item.id)).map((d) => d.id)];

  // 3. An active duplicate on the board: link and say so.
  const duplicate = await findActiveDuplicate(s, { companyName: item.companyName, roleTitle: item.roleTitle, location: item.location });
  if (duplicate) {
    await s.feedItem.linkToOpportunity(family, duplicate.id, now);
    return ok({ slug: duplicate.slug, kind: "already_on_board", scoreJob: false, opportunityId: duplicate.id });
  }

  // 4 and 5. Create the job, then the item and its duplicates become saved.
  const company = item.companyId ? await s.company.getById(item.companyId) : null;
  const source = await s.feedSource.getById(item.sourceId);
  const vendor = ATS_VENDORS.find((kind) => kind === company?.atsKind);
  const current = item;
  const created = await s.transaction(async (tx) => {
    const result = await createOpportunity(
      tx,
      {
        companyName: current.companyName,
        roleTitle: current.roleTitle,
        location: current.location ?? undefined,
        workMode: current.workMode ?? undefined,
        sourceUrl: current.url,
        postingText: current.postingMd ?? undefined,
        compMin: current.compMin ?? undefined,
        compMax: current.compMax ?? undefined,
        compCurrency: current.compCurrency ?? undefined,
        source: "feed",
        ats: vendor && company?.atsOrg ? { kind: vendor, org: company.atsOrg, region: company.atsRegion } : undefined,
        eventMeta: { via: "feed", sourceKind: source?.kind ?? "company" },
      },
      now,
      { allowDuplicate: true },
    );
    if (!result.ok) return result;
    await tx.feedItem.linkToOpportunity(family, result.data.id, now);
    return result;
  });
  if (!created.ok) return fail("invalid", created.message);

  // 6. A done fit is copied; otherwise the job is queued for scoring, outside the feed cap.
  const fit = parseStoredFit(current.fit);
  if (current.fitStatus === "done" && current.fitScore !== null && fit) {
    await adoptFit(s, created.data.id, { score: current.fitScore, fit });
    return ok({ slug: created.data.slug, kind: "created", scoreJob: false, opportunityId: created.data.id });
  }
  const readiness = await queueFitScoring(s, created.data.id, deps.fit);
  return ok({ slug: created.data.slug, kind: "created", scoreJob: readiness === "ready", opportunityId: created.data.id });
}
