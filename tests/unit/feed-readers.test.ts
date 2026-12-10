import { describe, expect, it } from "vitest";
import { readGreenhouse } from "@/lib/feed/listing/greenhouse";
import { payFromAshbySummary, readAshby } from "@/lib/feed/listing/ashby";
import { readLever } from "@/lib/feed/listing/lever";
import { listingHash, urlExternalId, emptyListing, type ReaderSource } from "@/lib/feed/listing/types";
import { fakeGuardedFetch } from "../helpers/intake";
import { leverPage, readFeedFixture } from "../helpers/feed";

const NOW = new Date("2026-12-01T10:00:00Z");

function source(overrides: Partial<ReaderSource> = {}): ReaderSource {
  return {
    kind: "company",
    companyName: "Northwind Traders",
    ats: { kind: "greenhouse", org: "northwind", region: "us" },
    careersUrl: null,
    url: null,
    params: {},
    etag: null,
    lastModified: null,
    robotsCheckedAt: null,
    robotsAllowed: null,
    ...overrides,
  };
}
const deps = (fetch: ReturnType<typeof fakeGuardedFetch>) => ({ fetch, now: () => NOW });

const GH_URL = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";

describe("readGreenhouse", () => {
  const board = readFeedFixture("greenhouse-board.json");

  it("lists boards-api.greenhouse.io/v1/boards/northwind/jobs with no content parameter", async () => {
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: board } });
    await readGreenhouse(source(), deps(fetch));
    expect(fetch.calls.map((c) => c.url)).toEqual([GH_URL]);
    expect(fetch.calls[0]!.options.headers?.["user-agent"]).toMatch(/^Jobsmith\//);
  });

  it("maps id, title, location, absolute_url and first_published into entries", async () => {
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: board } });
    const result = await readGreenhouse(source(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.complete).toBe(true);
    expect(result.data.entries).toHaveLength(5);
    expect(result.data.entries[0]).toMatchObject({
      externalId: "4000000001",
      url: "https://job-boards.greenhouse.io/northwind/jobs/4000000001",
      companyName: "Northwind Traders",
      roleTitle: "Senior Product Designer",
      location: "Rotterdam, Netherlands (Hybrid)",
      workMode: "hybrid",
    });
    expect(result.data.entries[0]!.postedAt?.toISOString()).toBe("2026-11-02T14:00:00.000Z");
  });

  it("uses boards-api.eu.greenhouse.io for the eu region", async () => {
    const url = "https://boards-api.eu.greenhouse.io/v1/boards/northwind/jobs";
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: board } });
    const result = await readGreenhouse(source({ ats: { kind: "greenhouse", org: "northwind", region: "eu" } }), deps(fetch));
    expect(result.ok).toBe(true);
    expect(fetch.calls[0]!.url).toBe(url);
  });

  it("sends the stored validators and returns notModified on a 304", async () => {
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: "", status: 304, etag: '"v1"' } });
    const result = await readGreenhouse(source({ etag: '"v1"', lastModified: "Wed, 01 Jan 2026 00:00:00 GMT" }), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(fetch.calls[0]!.options.conditional).toEqual({ etag: '"v1"', lastModified: "Wed, 01 Jan 2026 00:00:00 GMT" });
    expect(result.data).toMatchObject({ notModified: true, complete: true, entries: [], etag: '"v1"' });
  });

  it("returns the response etag and last-modified", async () => {
    const fetch = fakeGuardedFetch({
      [GH_URL]: { contentType: "json", body: board, etag: '"v2"', lastModified: "Thu, 02 Jan 2026 00:00:00 GMT" },
    });
    const result = await readGreenhouse(source(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.etag).toBe('"v2"');
    expect(result.data.lastModified).toBe("Thu, 02 Jan 2026 00:00:00 GMT");
  });

  it("counts an entry with no title as skipped and keeps the rest", async () => {
    const json = JSON.parse(board) as { jobs: Record<string, unknown>[] };
    json.jobs[2] = { id: 4000000003, location: { name: "Berlin" }, absolute_url: "https://job-boards.greenhouse.io/northwind/jobs/4000000003" };
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: JSON.stringify(json) } });
    const result = await readGreenhouse(source(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.skipped).toBe(1);
    expect(result.data.entries).toHaveLength(4);
  });

  it("cuts at 500 entries, newest first by postedAt, and sets complete false", async () => {
    const jobs = Array.from({ length: 501 }, (_, n) => ({
      id: 5000000000 + n,
      title: `Designer ${n}`,
      location: { name: "Remote" },
      absolute_url: `https://job-boards.greenhouse.io/northwind/jobs/${5000000000 + n}`,
      first_published: new Date(Date.UTC(2026, 0, 1) + n * 3_600_000).toISOString(),
    }));
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: JSON.stringify({ jobs }) } });
    const result = await readGreenhouse(source(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.complete).toBe(false);
    expect(result.data.entries).toHaveLength(500);
    expect(result.data.entries[0]!.externalId).toBe("5000000500");
    expect(result.data.entries.some((e) => e.externalId === "5000000000")).toBe(false);
  });

  it("passes a rate_limited failure through with retryAfterSeconds", async () => {
    const fetch = (async () => ({ ok: false, code: "rate_limited", message: "rate_limited", retryAfterSeconds: 90, status: 429 })) as never;
    const result = await readGreenhouse(source(), { fetch, now: () => NOW });
    expect(result).toMatchObject({ ok: false, code: "rate_limited", retryAfterSeconds: 90 });
  });

  it("fails unreadable for a body that is not a board", async () => {
    const fetch = fakeGuardedFetch({ [GH_URL]: { contentType: "json", body: "{\"nope\":1}" } });
    expect(await readGreenhouse(source(), deps(fetch))).toMatchObject({ ok: false, code: "unreadable" });
  });
});

describe("readAshby", () => {
  const board = readFeedFixture("ashby-board.json");
  const url = "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobBoardWithTeams";
  const ashSource = () => source({ ats: { kind: "ashby", org: "northwind", region: "us" } });

  it("POSTs the ApiJobBoardWithTeams query for the org", async () => {
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: board } });
    await readAshby(ashSource(), deps(fetch));
    const call = fetch.calls[0]!;
    expect(call.options.method).toBe("POST");
    const body = JSON.parse(call.options.body!) as { operationName: string; variables: Record<string, string>; query: string };
    expect(body.operationName).toBe("ApiJobBoardWithTeams");
    expect(body.variables.organizationHostedJobsPageName).toBe("northwind");
    // The fields Ashby's live API accepts; `jobBoard`, `publishedDate` and `jobPostingUrl` are rejected there.
    expect(body.query).toContain("jobBoard: jobBoardWithTeams(");
    expect(body.query).toContain("jobPostings { id title locationName workplaceType compensationTierSummary }");
  });

  it("maps id, title, locationName, publishedDate and jobPostingUrl", async () => {
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: board } });
    const result = await readAshby(ashSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.entries[1]).toMatchObject({
      externalId: "00000000-0000-4000-8000-00000000a002",
      roleTitle: "Product Designer",
      location: "Berlin, Germany (Hybrid)",
      workMode: "hybrid",
      url: "https://jobs.ashbyhq.com/northwind/00000000-0000-4000-8000-00000000a002",
    });
    expect(result.data.entries[1]!.postedAt?.toISOString()).toBe("2026-11-05T00:00:00.000Z");
  });

  it("builds https://jobs.ashbyhq.com/northwind/<id> when jobPostingUrl is missing", async () => {
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: board } });
    const result = await readAshby(ashSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.entries[2]!.url).toBe("https://jobs.ashbyhq.com/northwind/00000000-0000-4000-8000-00000000a003");
  });

  it("takes the work mode from workplaceType and the pay from a plain range", async () => {
    const live = JSON.stringify({
      data: {
        jobBoard: {
          jobPostings: [
            { id: "a1", title: "Senior Product Designer", locationName: "Austin, TX", workplaceType: "Remote", compensationTierSummary: "$160K – $225K • Offers Equity • Multiple Ranges" },
            { id: "a2", title: "Design Engineer", locationName: "Toronto", workplaceType: "Hybrid", compensationTierSummary: "CA$121K – CA$248K" },
            { id: "a3", title: "Brand Designer", locationName: "Remote", workplaceType: null, compensationTierSummary: null },
          ],
        },
      },
    });
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: live } });
    const result = await readAshby(ashSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.entries.map((e) => [e.workMode, e.compMin, e.compMax, e.compCurrency])).toEqual([
      ["remote", 160000, 225000, "USD"],
      ["hybrid", 121000, 248000, "CAD"],
      ["remote", null, null, null],
    ]);
  });

  it("leaves pay empty when the summary is not one plain range", () => {
    for (const text of ["Offers Equity", "$50 – $70 per hour • Offers Equity", "$160K", "160K – 225K", "", null]) {
      expect(payFromAshbySummary(text), String(text)).toEqual({ compMin: null, compMax: null, compCurrency: null });
    }
    expect(payFromAshbySummary("€60K – €145K • Offers Equity")).toEqual({ compMin: 60000, compMax: 145000, compCurrency: "EUR" });
  });

  it("fails not_found for a board Ashby does not know", async () => {
    const fetch = fakeGuardedFetch({ [url]: { contentType: "json", body: JSON.stringify({ data: { jobBoard: null } }) } });
    expect(await readAshby(ashSource(), deps(fetch))).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("readLever", () => {
  const leverSource = (region: "us" | "eu" = "us") => source({ ats: { kind: "lever", org: "northwind", region } });
  const pageUrl = (skip: number, host = "api.lever.co") => `https://${host}/v0/postings/northwind?mode=json&limit=50&skip=${skip}`;

  it("reads the first page and stops after a short last page", async () => {
    const fetch = fakeGuardedFetch({
      [pageUrl(0)]: { contentType: "json", body: leverPage(50) },
      [pageUrl(50)]: { contentType: "json", body: leverPage(3, 50) },
    });
    const result = await readLever(leverSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(fetch.calls).toHaveLength(2);
    expect(result.data.entries).toHaveLength(53);
    expect(result.data.complete).toBe(true);
    expect(result.data.requests).toBe(2);
  });

  it("stops at 10 pages and sets complete false", async () => {
    const routes: Record<string, { contentType: "json"; body: string }> = {};
    for (let p = 0; p < 12; p += 1) routes[pageUrl(p * 50)] = { contentType: "json", body: leverPage(50, p * 50) };
    const fetch = fakeGuardedFetch(routes);
    const result = await readLever(leverSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(fetch.calls).toHaveLength(10);
    expect(result.data.entries).toHaveLength(500);
    expect(result.data.complete).toBe(false);
  });

  it("a failure on page 2 after page 1 returns ok with complete false and partialError", async () => {
    const fetch = fakeGuardedFetch({ [pageUrl(0)]: { contentType: "json", body: leverPage(50) } });
    const result = await readLever(leverSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.complete).toBe(false);
    expect(result.data.partialError).toBe("network_error");
    expect(result.data.entries).toHaveLength(50);
  });

  it("a failure on page 1 fails the read", async () => {
    const fetch = fakeGuardedFetch({ [pageUrl(0)]: "timeout" });
    expect(await readLever(leverSource(), deps(fetch))).toMatchObject({ ok: false, code: "timeout" });
  });

  it("carries the body of each posting through mapLever and maps createdAt to postedAt", async () => {
    const fetch = fakeGuardedFetch({ [pageUrl(0)]: { contentType: "json", body: readFeedFixture("lever-page-short.json") } });
    const result = await readLever(leverSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.entries).toHaveLength(3);
    const first = result.data.entries[0]!;
    expect(first.bodyMd).toContain("Northwind Traders builds tools");
    expect(first.workMode).toBe("remote");
    expect(first.companyName).toBe("Northwind Traders");
    expect(first.postedAt?.getTime()).toBe(1767225600000 + 86400000);
  });

  it("uses api.eu.lever.co for the eu region", async () => {
    const rows = (JSON.parse(leverPage(2)) as Record<string, unknown>[]).map((row) => {
      const copy = { ...row };
      delete copy.hostedUrl;
      return copy;
    });
    const fetch = fakeGuardedFetch({ [pageUrl(0, "api.eu.lever.co")]: { contentType: "json", body: JSON.stringify(rows) } });
    const result = await readLever(leverSource("eu"), deps(fetch));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.entries[0]!.url).toContain("https://jobs.eu.lever.co/northwind/");
  });

  it("counts a posting with no text as skipped", async () => {
    const rows = JSON.parse(leverPage(3)) as Record<string, unknown>[];
    delete rows[1]!.text;
    const fetch = fakeGuardedFetch({ [pageUrl(0)]: { contentType: "json", body: JSON.stringify(rows) } });
    const result = await readLever(leverSource(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.skipped).toBe(1);
    expect(result.data.entries).toHaveLength(2);
  });
});

describe("listing helpers", () => {
  it("listingHash is 16 hex and changes with the title, the location and the work mode, not with case", () => {
    const base = { roleTitle: "Product Designer", location: "Berlin", workMode: null } as const;
    const hash = listingHash(base);
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    expect(listingHash({ ...base, roleTitle: "PRODUCT  designer" })).toBe(hash);
    expect(listingHash({ ...base, roleTitle: "Product Design Lead" })).not.toBe(hash);
    expect(listingHash({ ...base, location: "Lisbon" })).not.toBe(hash);
    expect(listingHash({ ...base, workMode: "remote" })).not.toBe(hash);
  });

  it("urlExternalId is 32 hex and stable", () => {
    expect(urlExternalId("https://example.com/jobs/1")).toMatch(/^[0-9a-f]{32}$/);
    expect(urlExternalId("https://example.com/jobs/1")).toBe(urlExternalId("https://example.com/jobs/1"));
    expect(urlExternalId("https://example.com/jobs/2")).not.toBe(urlExternalId("https://example.com/jobs/1"));
  });

  it("emptyListing is complete with nothing in it", () => {
    expect(emptyListing()).toMatchObject({ complete: true, entries: [], notModified: false, partialError: null });
  });
});
