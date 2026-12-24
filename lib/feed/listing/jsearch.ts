import { z } from "zod";
import { ok, fail } from "@/lib/result";
import { MAX_FIELD_CHARS, MAX_LINK_CHARS } from "@/lib/intake/values";
import { emptyListing, type ListingEntry, type ListingReader } from "./types";
import { READER_HEADERS, dateOrNull, guardFailure, parseJson } from "./shared";

// JSearch on RapidAPI (https://www.openwebninja.com/api/jsearch): Google for Jobs by keyword.
// Its older /search path is gone; /search-v2 answers { data: { jobs, cursor } }.

export const JSEARCH_HOST = "jsearch.p.rapidapi.com";
const MAX_BYTES = 8 * 1024 * 1024;
// A search can take several seconds on their side, past the fetch guard's usual 8.
const TIMEOUT_MS = 18_000;

const optionalText = z.string().nullish().catch(null);
const optionalNumber = z.number().nullish().catch(null);
const jobShape = z.object({
  job_id: z.string().min(1),
  job_title: z.string().trim().min(1),
  employer_name: z.string().trim().min(1),
  job_apply_link: z
    .string()
    .max(MAX_LINK_CHARS)
    .refine((link) => URL.canParse(link) && /^https?:$/.test(new URL(link).protocol)),
  job_description: optionalText,
  job_is_remote: z.boolean().nullish().catch(null),
  job_city: optionalText,
  job_state: optionalText,
  job_country: optionalText,
  job_posted_at_datetime_utc: optionalText,
  job_min_salary: optionalNumber,
  job_max_salary: optionalNumber,
  job_salary_currency: optionalText,
  job_salary_period: optionalText,
});
const answerShape = z.object({ data: z.object({ jobs: z.array(z.unknown()) }) });

const cut = (text: string) => text.slice(0, MAX_FIELD_CHARS).trim();

export function jsearchUrl(params: Record<string, string>): string {
  const query = new URLSearchParams({ query: params.query ?? "", country: params.country ?? "", date_posted: "week", num_pages: "1" });
  if (params.remote === "true") query.set("work_from_home", "true");
  return `https://${JSEARCH_HOST}/search-v2?${query.toString()}`;
}

// Jobsmith compares yearly pay, so an hourly or monthly figure is left out.
function yearlyPay(job: z.infer<typeof jobShape>): Pick<ListingEntry, "compMin" | "compMax" | "compCurrency"> {
  const amount = (n: number | null | undefined) => (n && n > 0 ? Math.round(n) : null);
  const compMin = amount(job.job_min_salary);
  const compMax = amount(job.job_max_salary);
  if (job.job_salary_period?.toUpperCase() !== "YEAR" || (compMin === null && compMax === null)) {
    return { compMin: null, compMax: null, compCurrency: null };
  }
  return { compMin, compMax, compCurrency: job.job_salary_currency?.trim().toUpperCase() || null };
}

export const readJSearch: ListingReader = async (source, deps) => {
  if (!deps.jsearchKey || !source.params.query) return fail("unreadable", "unreadable");
  const response = await deps.fetch(jsearchUrl(source.params), {
    accept: "json",
    headers: { ...READER_HEADERS, "x-rapidapi-key": deps.jsearchKey, "x-rapidapi-host": JSEARCH_HOST },
    signal: deps.signal,
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_BYTES,
    // The guard sends the same headers after a redirect, and the key must not reach another host.
    maxRedirects: 0,
  });
  if (!response.ok) return guardFailure(response);
  const answer = answerShape.safeParse(parseJson(response.data.body));
  if (!answer.success) return fail("unreadable", "unreadable");

  const entries: ListingEntry[] = [];
  let skipped = 0;
  for (const raw of answer.data.data.jobs) {
    const parsed = jobShape.safeParse(raw);
    if (!parsed.success) {
      skipped += 1;
      continue;
    }
    const job = parsed.data;
    const place = [job.job_city, job.job_state, job.job_country].filter((part) => part && part.trim() !== "").join(", ");
    entries.push({
      externalId: job.job_id,
      url: job.job_apply_link,
      companyName: cut(job.employer_name),
      roleTitle: cut(job.job_title),
      location: place === "" ? null : cut(place),
      workMode: job.job_is_remote ? "remote" : null,
      ...yearlyPay(job),
      postedAt: dateOrNull(job.job_posted_at_datetime_utc),
      ...(job.job_description?.trim() ? { bodyMd: job.job_description.trim() } : {}),
    });
  }
  // Ten results of many: a window, so a role that drops out is not counted missing.
  return ok(emptyListing({ complete: false, entries, skipped, requests: 1 }));
};
