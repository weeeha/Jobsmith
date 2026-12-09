import type { FeedItemRow } from "@/lib/db/scoped/feed-item";
import type { Scoped } from "@/lib/db/scoped";
import { companyLogoUrl } from "@/lib/companies/logo-url";
import { hardFilters, type HardFilterResult } from "@/lib/fit/hard-filters";
import { loadFitProfile } from "@/lib/fit/profile";
import { findActiveDuplicate, findClosedDuplicate } from "@/lib/pipeline/duplicates";
import { feedFitView, type FeedFitModel } from "./sheet-model";

export type ItemDetail = {
  item: Pick<
    FeedItemRow,
    | "id"
    | "companyId"
    | "companyName"
    | "roleTitle"
    | "location"
    | "workMode"
    | "compMin"
    | "compMax"
    | "compCurrency"
    | "postedAt"
    | "firstSeenAt"
    | "state"
    | "url"
    | "attribution"
    | "fitStatus"
    | "filterPass"
  >;
  /** The logo of the role's company; null when it has none or the role has no company row. */
  companyLogoUrl: string | null;
  /** The role's company row, as the user or the demo typed it; null when the role has no company row. */
  company: { size: string | null; industry: string | null; hq: string | null; summary: string | null } | null;
  bodyMd: string | null;
  hardFilters: HardFilterResult;
  fit: FeedFitModel;
  sourceLabel: string;
  attribution: string | null;
  originalUrl: string;
  closedDuplicate: { slug: string } | null;
  onBoard: { slug: string } | null;
};

function hostOf(url: string | null): string | null {
  try {
    return url ? new URL(url).hostname : null;
  } catch {
    return null;
  }
}

// Everything the sheet shows for one item, recomputed from the current preferences.
export async function loadItemDetail(s: Scoped, itemId: string, ctx: { now: Date; aiOn: boolean }): Promise<ItemDetail | null> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return null;
  const profile = await loadFitProfile(s);
  const source = await s.feedSource.getById(item.sourceId);
  const company = source?.companyId ? await s.company.getById(source.companyId) : null;
  const itemCompany = !item.companyId ? null : company?.id === item.companyId ? company : await s.company.getById(item.companyId);

  const job = item.opportunityId ? await s.opportunity.getById(item.opportunityId) : null;
  const facts = { roleTitle: item.roleTitle, companyName: item.companyName, location: item.location };
  const active = job ? { slug: job.slug } : item.state === "saved" ? null : await findActiveDuplicate(s, facts);
  const closed = active || item.state === "saved" ? null : await findClosedDuplicate(s, facts);

  return {
    item: {
      id: item.id,
      companyId: item.companyId,
      companyName: item.companyName,
      roleTitle: item.roleTitle,
      location: item.location,
      workMode: item.workMode,
      compMin: item.compMin,
      compMax: item.compMax,
      compCurrency: item.compCurrency,
      postedAt: item.postedAt,
      firstSeenAt: item.firstSeenAt,
      state: item.state,
      url: item.url,
      attribution: item.attribution,
      fitStatus: item.fitStatus,
      filterPass: item.filterPass,
    },
    companyLogoUrl: itemCompany ? companyLogoUrl(itemCompany) : null,
    company: itemCompany
      ? { size: itemCompany.size, industry: itemCompany.industry, hq: itemCompany.hq, summary: itemCompany.summary }
      : null,
    bodyMd: item.postingMd,
    hardFilters: hardFilters(item, profile.preferences),
    fit: feedFitView({
      item,
      aiOn: ctx.aiOn,
      hasBody: item.postingMd !== null && item.postingMd.trim() !== "",
      hasResume: profile.resumeMd !== null && profile.resumeMd.trim() !== "",
      threshold: profile.preferences.scoreThreshold,
      now: ctx.now,
    }),
    sourceLabel: source?.label ?? company?.name ?? hostOf(source?.url ?? null) ?? "Source",
    attribution: item.attribution,
    originalUrl: item.url,
    closedDuplicate: closed ? { slug: closed.slug } : null,
    onBoard: active ? { slug: active.slug } : null,
  };
}
