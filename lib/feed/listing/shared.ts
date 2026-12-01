import type { GuardFailure } from "@/lib/intake/fetch-guard";
import type { ReaderResult, ListingEntry } from "./types";
import { FEED_LIMITS } from "@/lib/feed/values";
import { FEED_USER_AGENT } from "@/lib/feed/values";

export const READER_HEADERS = { "user-agent": FEED_USER_AGENT } as const;

export function guardFailure(failure: GuardFailure): ReaderResult {
  const result: ReaderResult = { ok: false, code: failure.code, message: failure.message };
  if (failure.retryAfterSeconds !== undefined) result.retryAfterSeconds = failure.retryAfterSeconds;
  return result;
}

// Newest first when dates exist, undated last; a cut past the entry limit means the listing is not complete.
export function limitEntries(entries: ListingEntry[]): { entries: ListingEntry[]; cut: boolean } {
  if (entries.length <= FEED_LIMITS.entriesPerListing) return { entries, cut: false };
  const sorted = [...entries].sort((a, b) => (b.postedAt?.getTime() ?? -Infinity) - (a.postedAt?.getTime() ?? -Infinity));
  return { entries: sorted.slice(0, FEED_LIMITS.entriesPerListing), cut: true };
}

export function parseJson(body: string): unknown | undefined {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

export function dateOrNull(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
