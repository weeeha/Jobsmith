import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { htmlToMarkdown } from "@/lib/intake/html";
import { MAX_FIELD_CHARS } from "@/lib/intake/values";
import { FEED_LIMITS, REMOTEOK_TAGS, REMOTIVE_CATEGORIES } from "@/lib/feed/values";
import { emptyListing, type ListingEntry, type ListingReader } from "./types";
import { READER_HEADERS, guardFailure, parseJson, dateOrNull } from "./shared";

// Both answers carry every posting's full description, so they run past the 2 MB default cap.
const PRESET_MAX_BYTES = 8 * 1024 * 1024;
const cut = (text: string) => (text.length > MAX_FIELD_CHARS ? text.slice(0, MAX_FIELD_CHARS).trim() : text);
const blankToNull = (text: string | null | undefined) => (text && text.trim() !== "" ? cut(text.trim()) : null);

// ---------- Remotive (https://github.com/remotive-com/remote-jobs-api) ----------

const remotiveJob = z.object({
  id: z.union([z.number(), z.string()]),
  url: z.string().url(),
  title: z.string().trim().min(1),
  company_name: z.string().trim().min(1),
  candidate_required_location: z.string().nullish(),
  publication_date: z.string().nullish(),
  description: z.string().nullish(),
});
const remotiveAnswer = z.object({ jobs: z.array(z.unknown()) });

export function remotiveUrl(category: string): string {
  return `https://remotive.com/api/remote-jobs?${new URLSearchParams({ category }).toString()}`;
}

export const readRemotive: ListingReader = async (source, deps) => {
  const category = source.params.category ?? "";
  if (!(REMOTIVE_CATEGORIES as readonly string[]).includes(category)) return fail("invalid_url", "Unknown Remotive category.");
  const response = await deps.fetch(remotiveUrl(category), {
    accept: "json",
    headers: READER_HEADERS,
    signal: deps.signal,
    maxBytes: PRESET_MAX_BYTES,
  });
  if (!response.ok) return guardFailure(response);
  const answer = remotiveAnswer.safeParse(parseJson(response.data.body));
  if (!answer.success) return fail("unreadable", "unreadable");

  const entries: ListingEntry[] = [];
  let skipped = 0;
  for (const raw of answer.data.jobs.slice(0, FEED_LIMITS.entriesPerListing)) {
    const job = remotiveJob.safeParse(raw);
    if (!job.success) {
      skipped += 1;
      continue;
    }
    const j = job.data;
    entries.push({
      externalId: String(j.id),
      url: j.url,
      companyName: cut(j.company_name),
      roleTitle: cut(j.title),
      location: blankToNull(j.candidate_required_location),
      workMode: "remote",
      // Remotive's salary is free text; Jobsmith shows pay only from stated numbers.
      compMin: null,
      compMax: null,
      compCurrency: null,
      postedAt: dateOrNull(j.publication_date),
      ...(j.description ? { bodyMd: htmlToMarkdown(j.description) } : {}),
    });
  }
  return ok(emptyListing({ complete: false, entries, skipped, requests: 1 }));
};

// ---------- Remote OK (https://remoteok.com/api) ----------

const remoteOkJob = z.object({
  id: z.union([z.number(), z.string()]),
  url: z.string().url(),
  position: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  epoch: z.number().nullish(),
  date: z.string().nullish(),
  salary_min: z.number().nullish(),
  salary_max: z.number().nullish(),
  description: z.string().nullish(),
});

export const REMOTEOK_URL = "https://remoteok.com/api";

const tagKey = (tag: string) => tag.trim().toLowerCase().replace(/\s+/g, "-");

export const readRemoteOk: ListingReader = async (source, deps) => {
  const tag = source.params.tag ?? "";
  if (!(REMOTEOK_TAGS as readonly string[]).includes(tag)) return fail("invalid_url", "Unknown Remote OK tag.");
  const response = await deps.fetch(REMOTEOK_URL, {
    accept: "json",
    headers: READER_HEADERS,
    signal: deps.signal,
    maxBytes: PRESET_MAX_BYTES,
  });
  if (!response.ok) return guardFailure(response);
  const json = parseJson(response.data.body);
  if (!Array.isArray(json)) return fail("unreadable", "unreadable");

  const entries: ListingEntry[] = [];
  let skipped = 0;
  // The first element is Remote OK's legal notice, not a posting.
  for (const raw of json.slice(1, FEED_LIMITS.entriesPerListing + 1)) {
    const job = remoteOkJob.safeParse(raw);
    if (!job.success) {
      skipped += 1;
      continue;
    }
    const j = job.data;
    // The API ignores its tag parameter, so the chosen tag is matched here.
    if (!(j.tags ?? []).some((t) => tagKey(t) === tag)) continue;
    const min = j.salary_min && j.salary_min > 0 ? Math.round(j.salary_min) : null;
    const max = j.salary_max && j.salary_max > 0 ? Math.round(j.salary_max) : null;
    entries.push({
      externalId: String(j.id),
      url: j.url,
      companyName: cut(j.company),
      roleTitle: cut(j.position),
      location: blankToNull(j.location),
      workMode: "remote",
      compMin: min,
      compMax: max,
      compCurrency: null,
      postedAt: j.epoch ? new Date(j.epoch * 1000) : dateOrNull(j.date),
      ...(j.description ? { bodyMd: htmlToMarkdown(j.description) } : {}),
    });
  }
  return ok(emptyListing({ complete: false, entries, skipped, requests: 1 }));
};
