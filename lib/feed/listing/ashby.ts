import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { titleFromSlug, workModeFromText } from "@/lib/intake/ats/match";
import { emptyListing, type ListingReader, type ListingEntry } from "./types";
import { READER_HEADERS, guardFailure, limitEntries, parseJson, dateOrNull } from "./shared";

// Decision D11: the Design Career Ops Web prototype's listing query, verbatim.
const LIST_QUERY =
  "query ApiJobBoardWithTeams($organizationHostedJobsPageName: String!) { jobBoard(organizationHostedJobsPageName: $organizationHostedJobsPageName) { jobPostings { id title locationName publishedDate jobPostingUrl } } }";

const postingSchema = z.object({
  id: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  locationName: z.string().nullish(),
  publishedDate: z.string().nullish(),
  jobPostingUrl: z.string().nullish(),
});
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
      workMode: workModeFromText(location),
      compMin: null,
      compMax: null,
      compCurrency: null,
      postedAt: dateOrNull(posting.data.publishedDate),
    });
  }
  const limited = limitEntries(entries);
  return ok(emptyListing({ complete: !limited.cut, entries: limited.entries, skipped, requests: 1 }));
};
