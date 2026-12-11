import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { titleFromSlug, workModeFromText } from "@/lib/intake/ats/match";
import { emptyListing, type ListingReader, type ListingEntry } from "./types";
import type { WorkMode } from "@/lib/pipeline/values";
import { READER_HEADERS, guardFailure, limitEntries, parseJson, dateOrNull } from "./shared";

// The board query Ashby's public API accepts today (checked 2026-12-10 against two live boards). The
// prototype's `jobBoard` field and the `publishedDate` and `jobPostingUrl` fields of a listed posting
// are gone: Ashby answers them with GRAPHQL_VALIDATION_FAILED. The alias keeps the response shape.
const LIST_QUERY =
  "query ApiJobBoardWithTeams($organizationHostedJobsPageName: String!) { jobBoard: jobBoardWithTeams(organizationHostedJobsPageName: $organizationHostedJobsPageName) { jobPostings { id title locationName workplaceType compensationTierSummary } } }";

const postingSchema = z.object({
  id: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  locationName: z.string().nullish(),
  publishedDate: z.string().nullish(),
  jobPostingUrl: z.string().nullish(),
  workplaceType: z.string().nullish(),
  compensationTierSummary: z.string().nullish(),
});

const WORKPLACE: Record<string, WorkMode> = { remote: "remote", hybrid: "hybrid", onsite: "onsite" };
const CURRENCY: [RegExp, string][] = [
  [/^CA\$/, "CAD"],
  [/^A\$/, "AUD"],
  [/^\$/, "USD"],
  [/^€/, "EUR"],
  [/^£/, "GBP"],
];

/** "$160K – $225K • Offers Equity" becomes 160000 to 225000 USD. Anything it cannot read for certain stays empty. */
export function payFromAshbySummary(summary: string | null | undefined): Pick<ListingEntry, "compMin" | "compMax" | "compCurrency"> {
  const none = { compMin: null, compMax: null, compCurrency: null };
  const range = summary?.split("•")[0]?.trim();
  if (!range) return none;
  const match = /^(\D{1,3}?)(\d+(?:\.\d+)?)(K|M)?\s*[–-]\s*\1(\d+(?:\.\d+)?)(K|M)?$/.exec(range);
  if (!match) return none;
  const currency = CURRENCY.find(([sign]) => sign.test(match[1]!))?.[1];
  if (!currency) return none;
  const amount = (digits: string, unit: string | undefined) => Math.round(Number(digits) * (unit === "M" ? 1_000_000 : unit === "K" ? 1000 : 1));
  const min = amount(match[2]!, match[3]);
  const max = amount(match[4]!, match[5]);
  return min > 0 && max >= min ? { compMin: min, compMax: max, compCurrency: currency } : none;
}
const responseSchema = z.object({
  data: z.object({ jobBoard: z.object({ jobPostings: z.array(z.unknown()) }).nullable() }),
});

export const readAshby: ListingReader = async (source, deps) => {
  if (!source.ats || source.ats.kind !== "ashby") return fail("unreadable", "No Ashby board.");
  const { org } = source.ats;
  const response = await deps.fetch("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobBoardWithTeams", {
    accept: "json",
    method: "POST",
    headers: READER_HEADERS,
    signal: deps.signal,
    body: JSON.stringify({
      operationName: "ApiJobBoardWithTeams",
      variables: { organizationHostedJobsPageName: org },
      query: LIST_QUERY,
    }),
  });
  if (!response.ok) return guardFailure(response);
  const parsed = responseSchema.safeParse(parseJson(response.data.body));
  if (!parsed.success) return fail("unreadable", "unreadable");
  // A board name Ashby does not know answers with a null board.
  if (parsed.data.data.jobBoard === null) return fail("not_found", "not_found");

  const companyName = source.companyName ?? titleFromSlug(org);
  const entries: ListingEntry[] = [];
  let skipped = 0;
  for (const raw of parsed.data.data.jobBoard.jobPostings) {
    const posting = postingSchema.safeParse(raw);
    if (!posting.success) {
      skipped += 1;
      continue;
    }
    const location = posting.data.locationName?.trim() || null;
    entries.push({
      externalId: posting.data.id,
      url: posting.data.jobPostingUrl?.trim() || `https://jobs.ashbyhq.com/${org}/${posting.data.id}`,
      companyName,
      roleTitle: posting.data.title,
      location,
      workMode: WORKPLACE[posting.data.workplaceType?.trim().toLowerCase() ?? ""] ?? workModeFromText(location),
      ...payFromAshbySummary(posting.data.compensationTierSummary),
      postedAt: dateOrNull(posting.data.publishedDate),
    });
  }
  const limited = limitEntries(entries);
  return ok(emptyListing({ complete: !limited.cut, entries: limited.entries, skipped, requests: 1 }));
};
