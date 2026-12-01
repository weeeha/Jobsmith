import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { titleFromSlug, workModeFromText } from "@/lib/intake/ats/match";
import { emptyListing, type ListingReader, type ListingEntry } from "./types";
import { READER_HEADERS, guardFailure, limitEntries, parseJson, dateOrNull } from "./shared";

const jobSchema = z.object({
  id: z.union([z.number(), z.string()]),
  title: z.string().trim().min(1).max(200),
  location: z.object({ name: z.string().nullish() }).nullish(),
  absolute_url: z.string().url(),
  first_published: z.string().nullish(),
});
const boardSchema = z.object({ jobs: z.array(z.unknown()) });

// The listing call carries no `content`, so a board with hundreds of roles stays under the 2 MB cap.
export const readGreenhouse: ListingReader = async (source, deps) => {
  if (!source.ats || source.ats.kind !== "greenhouse") return fail("unreadable", "No Greenhouse board.");
  const { org, region } = source.ats;
  const url = `https://boards-api${region === "eu" ? ".eu" : ""}.greenhouse.io/v1/boards/${encodeURIComponent(org)}/jobs`;
  const response = await deps.fetch(url, {
    accept: "json",
    headers: READER_HEADERS,
    signal: deps.signal,
    conditional: { etag: source.etag, lastModified: source.lastModified },
  });
  if (!response.ok) return guardFailure(response);
  const { data } = response;
  if (data.status === 304) {
    return ok(emptyListing({ complete: true, notModified: true, requests: 1, etag: data.etag, lastModified: data.lastModified }));
  }
  const json = parseJson(data.body);
  const board = boardSchema.safeParse(json);
  if (!board.success) return fail("unreadable", "unreadable");

  const companyName = source.companyName ?? titleFromSlug(org);
  const entries: ListingEntry[] = [];
  let skipped = 0;
  for (const raw of board.data.jobs) {
    const job = jobSchema.safeParse(raw);
    if (!job.success) {
      skipped += 1;
      continue;
    }
    const location = job.data.location?.name?.trim() || null;
    entries.push({
      externalId: String(job.data.id),
      url: job.data.absolute_url,
      companyName,
      roleTitle: job.data.title,
      location,
      workMode: workModeFromText(location),
      compMin: null,
      compMax: null,
      compCurrency: null,
      postedAt: dateOrNull(job.data.first_published),
    });
  }
  const limited = limitEntries(entries);
  return ok(
    emptyListing({
      complete: !limited.cut,
      entries: limited.entries,
      skipped,
      requests: 1,
      etag: data.etag,
      lastModified: data.lastModified,
    }),
  );
};
