import { parseHTML } from "linkedom";
import { ok, fail, type Result } from "@/lib/result";
import { matchAtsBoardUrl } from "@/lib/intake/ats/match";
import { readablePage } from "@/lib/intake/readable";
import type { WorkMode } from "@/lib/pipeline/values";
import { checkRobots } from "@/lib/feed/robots";
import { FEED_LIMITS, JOB_PATH_SEGMENTS, NAV_WORDS, SCRIPT_RENDERED_HOSTS, type ScanErrorCode } from "@/lib/feed/values";
import { emptyListing, urlExternalId, type ListingEntry, type ListingReader, type ReaderDeps, type ReaderSource } from "./types";
import { READER_HEADERS, guardFailure } from "./shared";
import { readGreenhouse } from "./greenhouse";
import { readLever } from "./lever";
import { readAshby } from "./ashby";

const KNOWN_JOB_HOSTS = [
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.lever.co",
  "jobs.ashbyhq.com",
  "apply.workable.com",
  "jobs.smartrecruiters.com",
];
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "ac"]);
const TEXT_MIN = 8;
const TEXT_MAX = 120;
const SCRIPT_RENDERED_TEXT_MAX = 200;

// An approximation of the registrable domain, with no public suffix list: the
// last two labels, or the last three when the last label has two letters and
// the one before it is co, com, org, net, gov or ac.
export function registrableBase(hostname: string): string {
  const labels = hostname.toLowerCase().split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const last = labels[labels.length - 1]!;
  const before = labels[labels.length - 2]!;
  const take = last.length === 2 && SECOND_LEVEL.has(before) ? 3 : 2;
  return labels.slice(-take).join(".");
}

function onScriptRenderedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return SCRIPT_RENDERED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

function resolveHttp(raw: string, base: string): URL | null {
  if (!URL.canParse(raw, base)) return null;
  const url = new URL(raw, base);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

// A job path has one of the job segments followed by at least one more segment.
function hasJobPath(url: URL): boolean {
  const parts = url.pathname.split("/").filter(Boolean).map((p) => p.toLowerCase());
  return parts.some((part, i) => (JOB_PATH_SEGMENTS as readonly string[]).includes(part) && i < parts.length - 1);
}

function vendorReader(kind: "greenhouse" | "lever" | "ashby"): ListingReader {
  return kind === "greenhouse" ? readGreenhouse : kind === "lever" ? readLever : readAshby;
}

export const readCareersPage: ListingReader = async (source, deps) => {
  const careersUrl = source.careersUrl;
  if (!careersUrl || !URL.canParse(careersUrl)) return fail("no_link", "no_link");
  const page = new URL(careersUrl);

  // Step 1: known script-rendered hosts, before any request.
  if (onScriptRenderedHost(page.hostname)) return { ok: false, code: "script_rendered", message: "script_rendered", requests: 0 };

  // Step 2: robots.
  const robots = await checkRobots(careersUrl, {
    fetch: deps.fetch,
    now: deps.now(),
    previous: { checkedAt: source.robotsCheckedAt, allowed: source.robotsAllowed },
    signal: deps.signal,
  });
  let requests = robots.requests;
  if (robots.kind === "retry") return { ok: false, code: "robots_unreachable", message: "robots_unreachable", requests };
  const robotsInfo = { checkedAt: robots.checkedAt, allowed: robots.kind === "allowed" };
  if (robots.kind === "disallowed") {
    return { ok: false, code: "robots_disallowed", message: "robots_disallowed", requests, robots: robotsInfo };
  }

  // Step 3: ATS embed. The page is fetched as HTML.
  const response = await deps.fetch(careersUrl, { accept: "html", headers: READER_HEADERS, signal: deps.signal });
  requests += 1;
  if (!response.ok) return { ...guardFailure(response), requests, robots: robotsInfo };
  const finalUrl = response.data.url;
  const { document } = parseHTML(response.data.body);

  // Only a[href] and script[src] are read, so an iframe embed is not found (decision D10).
  const candidates = [
    ...Array.from(document.querySelectorAll("a[href]")).map((el) => el.getAttribute("href") ?? ""),
    ...Array.from(document.querySelectorAll("script[src]")).map((el) => el.getAttribute("src") ?? ""),
  ];
  for (const raw of candidates) {
    const url = resolveHttp(raw, finalUrl);
    const board = url ? matchAtsBoardUrl(url.toString()) : null;
    if (!board) continue;
    const inner = await vendorReader(board.kind)({ ...source, kind: "company", ats: board }, deps);
    if (!inner.ok) return { ...inner, requests: requests + (inner.requests ?? 0), robots: robotsInfo };
    return ok({
      ...inner.data,
      requests: requests + inner.data.requests,
      foundAts: board,
      robots: robotsInfo,
    });
  }

  // Step 4: job links.
  const base = registrableBase(page.hostname);
  const seen = new Set<string>();
  const entries: ListingEntry[] = [];
  let over = false;
  for (const anchor of Array.from(document.querySelectorAll("a[href]"))) {
    const url = resolveHttp(anchor.getAttribute("href") ?? "", finalUrl);
    if (!url) continue;
    const onSite = registrableBase(url.hostname) === base || KNOWN_JOB_HOSTS.includes(url.hostname.toLowerCase());
    if (!onSite || !hasJobPath(url)) continue;
    const text = (anchor.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length < TEXT_MIN || text.length > TEXT_MAX || NAV_WORDS.includes(text.toLowerCase())) continue;
    url.hash = "";
    const key = url.toString();
    if (seen.has(key)) continue;
    seen.add(key);
    if (entries.length >= FEED_LIMITS.careerLinks) {
      over = true;
      continue;
    }
    entries.push({
      externalId: urlExternalId(key),
      url: key,
      companyName: source.companyName ?? page.hostname,
      roleTitle: text,
      location: null,
      workMode: null,
      compMin: null,
      compMax: null,
      compCurrency: null,
      postedAt: null,
    });
  }

  if (entries.length < 2) {
    let textLength = 0;
    try {
      textLength = readablePage(response.data.body).textLength;
    } catch {
      textLength = 0;
    }
    const code: ScanErrorCode = textLength < SCRIPT_RENDERED_TEXT_MAX ? "script_rendered" : "no_job_links";
    return { ok: false, code, message: code, requests, robots: robotsInfo };
  }

  return ok(
    emptyListing({
      complete: !over,
      entries,
      requests,
      partialError: over ? "over_limit" : null,
      robots: robotsInfo,
    }),
  );
};

export type CareersDetail = { bodyMd: string; location: string | null; workMode: WorkMode | null };

// The detail call for one job link: JSON-LD first (readablePage prefers it), then the readable text.
export async function readCareersDetail(url: string, deps: ReaderDeps): Promise<Result<CareersDetail, ScanErrorCode>> {
  const response = await deps.fetch(url, { accept: "html", headers: READER_HEADERS, signal: deps.signal });
  if (!response.ok) return fail(response.code, response.message);
  try {
    const page = readablePage(response.data.body);
    if (page.bodyMd.trim() === "") return fail("unreadable", "unreadable");
    return ok({
      bodyMd: page.bodyMd,
      location: page.jsonLd?.location ?? null,
      workMode: page.jsonLd?.workMode ?? null,
    });
  } catch {
    return fail("unreadable", "unreadable");
  }
}

export type { ReaderSource };
