import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { mapLever } from "@/lib/intake/ats/lever";
import type { AtsRef } from "@/lib/intake/ats/match";
import { FEED_LIMITS, type ScanErrorCode } from "@/lib/feed/values";
import { emptyListing, type ListingReader, type ListingEntry } from "./types";
import { READER_HEADERS, guardFailure, limitEntries, parseJson, dateOrNull } from "./shared";

const idSchema = z.object({
  id: z.string().trim().min(1).max(200),
  hostedUrl: z.string().nullish(),
  createdAt: z.number().nullish(),
});

export const readLever: ListingReader = async (source, deps) => {
  if (!source.ats || source.ats.kind !== "lever") return fail("unreadable", "No Lever board.");
  const { org, region } = source.ats;
  const host = `api${region === "eu" ? ".eu" : ""}.lever.co`;
  const siteHost = `jobs${region === "eu" ? ".eu" : ""}.lever.co`;
  const entries: ListingEntry[] = [];
  let skipped = 0;
  let requests = 0;
  let complete = true;
  let partialError: ScanErrorCode | null = null;

  for (let page = 0; page < FEED_LIMITS.leverPages; page += 1) {
    const skip = page * FEED_LIMITS.leverPageSize;
    const url = `https://${host}/v0/postings/${encodeURIComponent(org)}?mode=json&limit=${FEED_LIMITS.leverPageSize}&skip=${skip}`;
    const response = await deps.fetch(url, { accept: "json", headers: READER_HEADERS, signal: deps.signal });
    requests += 1;
    if (!response.ok) {
      // A failure on the first page fails the read; a later one keeps what was read, and nothing counts as missing.
      if (page === 0) return guardFailure(response);
      complete = false;
      partialError = response.code;
      break;
    }
    const json = parseJson(response.data.body);
    if (!Array.isArray(json)) {
      if (page === 0) return fail("unreadable", "unreadable");
      complete = false;
      partialError = "unreadable";
      break;
    }
    for (const raw of json) {
      const head = idSchema.safeParse(raw);
      const ref: AtsRef = { kind: "lever", org, jobId: head.success ? head.data.id : "x", region };
      const mapped = head.success ? mapLever(ref, raw) : null;
      if (!head.success || !mapped) {
        skipped += 1;
        continue;
      }
      entries.push({
        externalId: head.data.id,
        url: head.data.hostedUrl?.trim() || `https://${siteHost}/${org}/${head.data.id}`,
        companyName: source.companyName ?? mapped.companyName,
        roleTitle: mapped.roleTitle,
        location: mapped.location,
        workMode: mapped.workMode,
        compMin: null,
        compMax: null,
        compCurrency: null,
        postedAt: dateOrNull(head.data.createdAt),
        bodyMd: mapped.bodyMd,
      });
    }
    if (json.length < FEED_LIMITS.leverPageSize) break;
    // A full last allowed page means there may be more behind it.
    if (page === FEED_LIMITS.leverPages - 1) complete = false;
  }

  const limited = limitEntries(entries);
  return ok(
    emptyListing({
      complete: complete && !limited.cut,
      entries: limited.entries,
      skipped,
      requests,
      partialError,
    }),
  );
};
