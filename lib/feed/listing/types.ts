import { createHash } from "node:crypto";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";
import type { AtsBoardRef } from "@/lib/intake/ats/match";
import { normalizeForDedupe } from "@/lib/intake/dedupe";
import type { Result } from "@/lib/result";
import type { WorkMode } from "@/lib/pipeline/values";
import type { FeedSourceKind, ScanErrorCode } from "@/lib/feed/values";

export type ListingEntry = {
  externalId: string;
  url: string;
  companyName: string;
  roleTitle: string;
  location: string | null;
  workMode: WorkMode | null;
  compMin: number | null;
  compMax: number | null;
  compCurrency: string | null;
  postedAt: Date | null;
  bodyMd?: string;
};

export type Listing = {
  // Only a complete listing lets a missing role count toward expiry.
  complete: boolean;
  entries: ListingEntry[];
  // Vendor elements that could not be read; they never sink the listing.
  skipped: number;
  requests: number;
  notModified: boolean;
  etag: string | null;
  lastModified: string | null;
  partialError: ScanErrorCode | null;
  foundAts: AtsBoardRef | null;
  robots: { checkedAt: Date; allowed: boolean } | null;
};

export type ReaderSource = {
  kind: FeedSourceKind;
  companyName: string | null;
  ats: AtsBoardRef | null;
  careersUrl: string | null;
  url: string | null;
  params: Record<string, string>;
  etag: string | null;
  lastModified: string | null;
  robotsCheckedAt: Date | null;
  robotsAllowed: boolean | null;
};

export type ReaderDeps = { fetch: GuardedFetch; now: () => Date; signal?: AbortSignal; jsearchKey?: string | null };
// A failure may still say what robots.txt answered and how many requests were spent, so the scan can store both.
export type ReaderResult = Result<Listing, ScanErrorCode> & {
  retryAfterSeconds?: number;
  robots?: { checkedAt: Date; allowed: boolean } | null;
  requests?: number;
};
export type ListingReader = (source: ReaderSource, deps: ReaderDeps) => Promise<ReaderResult>;

const sha256Hex = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

// 16 hex over normalized title, location and work mode (decision D8).
export function listingHash(parts: { roleTitle: string; location: string | null; workMode: WorkMode | null }): string {
  return sha256Hex(
    `${normalizeForDedupe(parts.roleTitle)}|${normalizeForDedupe(parts.location)}|${parts.workMode ?? ""}`,
  ).slice(0, 16);
}

// First 32 hex of sha256 over the URL: the external id of an entry that has no id of its own.
export function urlExternalId(url: string): string {
  return sha256Hex(url).slice(0, 32);
}

export function emptyListing(partial: Partial<Listing> = {}): Listing {
  return {
    complete: true,
    entries: [],
    skipped: 0,
    requests: 0,
    notModified: false,
    etag: null,
    lastModified: null,
    partialError: null,
    foundAts: null,
    robots: null,
    ...partial,
  };
}
