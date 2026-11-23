import { describe, expect, it } from "vitest";
import { readCareersPage, readCareersDetail, registrableBase } from "@/lib/feed/listing/careers-page";
import { urlExternalId, type ReaderSource } from "@/lib/feed/listing/types";
import { readFeedFixture, stubFetch } from "../helpers/feed";

const NOW = new Date("2026-12-01T10:00:00Z");
const PAGE = "https://northwind.example/careers";
const ROBOTS = "https://northwind.example/robots.txt";
const GH_URL = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";

function source(overrides: Partial<ReaderSource> = {}): ReaderSource {
  return {
    kind: "company",
    companyName: "Northwind Traders",
    ats: null,
    careersUrl: PAGE,
    url: null,
    params: {},
    etag: null,
    lastModified: null,
    robotsCheckedAt: null,
    robotsAllowed: null,
    ...overrides,
  };
}
const deps = (fetch: ReturnType<typeof stubFetch>) => ({ fetch, now: () => NOW });
const allowAll = { text: readFeedFixture("robots-allow.txt") };

describe("readCareersPage", () => {
  it("fails script_rendered for a script-rendered host with zero requests", async () => {
    for (const url of [
      "https://northwind.myworkdayjobs.com/en-US/careers",
      "https://careers-northwind.icims.com/jobs",
      "https://northwind.taleo.net/careersection",
      "https://career.successfactors.com/career",
      "https://a.b.myworkdayjobs.com/x",
    ]) {
      const fetch = stubFetch({});
      const result = await readCareersPage(source({ careersUrl: url }), deps(fetch));
      expect(result).toMatchObject({ ok: false, code: "script_rendered", requests: 0 });
      expect(fetch.calls).toHaveLength(0);
    }
  });

  it("fails no_link without a careers url", async () => {
    expect(await readCareersPage(source({ careersUrl: null }), deps(stubFetch({})))).toMatchObject({ ok: false, code: "no_link" });
  });

  it("fails robots_disallowed when the rules disallow the path, after one request", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: readFeedFixture("robots-disallow.txt") } });
    const result = await readCareersPage(source(), deps(fetch));
    expect(result).toMatchObject({ ok: false, code: "robots_disallowed", requests: 1, robots: { allowed: false } });
    expect(fetch.calls).toHaveLength(1);
  });

  it("fails robots_unreachable on a robots 5xx", async () => {
    const fetch = stubFetch({ [ROBOTS]: { ok: false, code: "http_error", message: "x", status: 502 } });
    expect(await readCareersPage(source(), deps(fetch))).toMatchObject({ ok: false, code: "robots_unreachable" });
  });

  it("finds a Greenhouse embed in a script src and continues with the Greenhouse reader", async () => {
    const fetch = stubFetch({
      [ROBOTS]: allowAll,
      [PAGE]: { text: readFeedFixture("careers-embed.html") },
      [GH_URL]: { text: readFeedFixture("greenhouse-board.json") },
    });
    const result = await readCareersPage(source(), deps(fetch));
    if (!result.ok) throw new Error(`expected ok, got ${result.code}`);
    expect(result.data.foundAts).toEqual({ kind: "greenhouse", org: "northwind", region: "us" });
    expect(result.data.entries).toHaveLength(5);
    expect(result.data.requests).toBe(3);
    expect(result.data.robots).toEqual({ checkedAt: NOW, allowed: true });
  });

  it("finds a Lever link and an Ashby link the same way", async () => {
    const leverPage = '<html><body><a href="https://jobs.lever.co/northwind">Our open roles at Northwind</a></body></html>';
    const leverFetch = stubFetch({
      [ROBOTS]: allowAll,
      [PAGE]: { text: leverPage },
      "https://api.lever.co/v0/postings/northwind?mode=json&limit=50&skip=0": { text: readFeedFixture("lever-page-short.json") },
    });
    const lever = await readCareersPage(source(), deps(leverFetch));
    if (!lever.ok) throw new Error("expected ok");
    expect(lever.data.foundAts).toEqual({ kind: "lever", org: "northwind", region: "us" });
    expect(lever.data.entries).toHaveLength(3);

    const ashbyPage = '<html><body><a href="https://jobs.ashbyhq.com/northwind">See open roles at Northwind</a></body></html>';
    const ashbyFetch = stubFetch({
      [ROBOTS]: allowAll,
      [PAGE]: { text: ashbyPage },
      "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobBoardWithTeams": { text: readFeedFixture("ashby-board.json") },
    });
    const ashby = await readCareersPage(source(), deps(ashbyFetch));
    if (!ashby.ok) throw new Error("expected ok");
    expect(ashby.data.foundAts?.kind).toBe("ashby");
    expect(ashby.data.entries).toHaveLength(3);
  });

  describe("job links", () => {
    const run = async () => {
      const fetch = stubFetch({ [ROBOTS]: allowAll, [PAGE]: { text: readFeedFixture("careers-links.html") } });
      const result = await readCareersPage(source(), deps(fetch));
      if (!result.ok) throw new Error(`expected ok, got ${result.code}`);
      return result.data;
    };

    it("keeps job links on the page's domain and known job hosts, titled by anchor text, company from the source", async () => {
      const listing = await run();
      expect(listing.entries.map((e) => e.roleTitle)).toEqual([
        "Senior Product Designer",
        "Design Systems Lead, Platform",
        "User Researcher (Remote)",
        "Staff Product Designer",
      ]);
      expect(listing.entries.every((e) => e.companyName === "Northwind Traders")).toBe(true);
      expect(listing.foundAts).toBeNull();
      expect(listing.complete).toBe(true);
    });

    it("drops navigation anchors, short and over-long texts, links with no segment after 'jobs', and other domains", async () => {
      const urls = (await run()).entries.map((e) => e.url);
      expect(urls).not.toContain("https://northwind.example/jobs");
      expect(urls).not.toContain("https://northwind.example/jobs/");
      expect(urls.some((u) => u.includes("/jobs/short"))).toBe(false);
      expect(urls.some((u) => u.includes("very-long"))).toBe(false);
      expect(urls.some((u) => u.includes("elsewhere.example"))).toBe(false);
      expect(urls.some((u) => u.includes("/about/"))).toBe(false);
    });

    it("keeps a link on a known job host", async () => {
      expect((await run()).entries.map((e) => e.url)).toContain("https://apply.workable.com/northwind/jobs/staff-designer");
    });

    it("dedupes the same URL listed twice (a fragment does not make a new link)", async () => {
      const urls = (await run()).entries.map((e) => e.url);
      expect(urls.filter((u) => u.endsWith("/jobs/design-systems-lead"))).toHaveLength(1);
    });

    it("externalId is urlExternalId(url)", async () => {
      for (const entry of (await run()).entries) expect(entry.externalId).toBe(urlExternalId(entry.url));
    });
  });

  it("fewer than 2 links: script_rendered when the readable text is under 200 characters", async () => {
    const fetch = stubFetch({ [ROBOTS]: allowAll, [PAGE]: { text: readFeedFixture("careers-script.html") } });
    expect(await readCareersPage(source(), deps(fetch))).toMatchObject({ ok: false, code: "script_rendered" });
  });

  it("fewer than 2 links: no_job_links when there is plenty of text", async () => {
    const long = `<html><body><main><h1>Careers</h1><p>${"We are a small team that builds quiet software for warehouses. ".repeat(10)}</p></main></body></html>`;
    const fetch = stubFetch({ [ROBOTS]: allowAll, [PAGE]: { text: long } });
    expect(await readCareersPage(source(), deps(fetch))).toMatchObject({ ok: false, code: "no_job_links" });
  });

  it("more than 300 links keeps the first 300 and sets complete false", async () => {
    const links = Array.from({ length: 305 }, (_, n) => `<li><a href="/jobs/role-${n}">Product Designer number ${n}</a></li>`).join("");
    const fetch = stubFetch({ [ROBOTS]: allowAll, [PAGE]: { text: `<html><body><ul>${links}</ul></body></html>` } });
    const result = await readCareersPage(source(), deps(fetch));
    if (!result.ok) throw new Error("expected ok");
    expect(result.data.entries).toHaveLength(300);
    expect(result.data.complete).toBe(false);
    expect(result.data.partialError).toBe("over_limit");
  });

  it("a page failure keeps the robots answer and the request count", async () => {
    const fetch = stubFetch({ [ROBOTS]: allowAll, [PAGE]: { ok: false, code: "not_found", message: "not_found" } });
    expect(await readCareersPage(source(), deps(fetch))).toMatchObject({ ok: false, code: "not_found", requests: 2, robots: { allowed: true } });
  });
});

describe("registrableBase", () => {
  it("takes the last two labels, or three under a two-letter country code with a second level", () => {
    expect(registrableBase("careers.northwind.example")).toBe("northwind.example");
    expect(registrableBase("northwind.example")).toBe("northwind.example");
    expect(registrableBase("a.b.co.uk")).toBe("b.co.uk");
    expect(registrableBase("www.example.com.au")).toBe("example.com.au");
  });
});

describe("readCareersDetail", () => {
  it("takes JSON-LD first and falls back to readable text", async () => {
    const withLd = readFileFixture("job-page.html");
    const fetch = stubFetch({ "https://northwind.example/jobs/a": { text: withLd }, "https://northwind.example/jobs/b": { text: readFileFixture("job-page-no-jsonld.html") } });
    const first = await readCareersDetail("https://northwind.example/jobs/a", deps(fetch));
    if (!first.ok) throw new Error("expected ok");
    expect(first.data.bodyMd).toContain("What you will do");
    expect(first.data.location).toBe("Rotterdam, NL");
    const second = await readCareersDetail("https://northwind.example/jobs/b", deps(fetch));
    expect(second.ok).toBe(true);
    const missing = await readCareersDetail("https://northwind.example/jobs/c", deps(fetch));
    expect(missing).toMatchObject({ ok: false, code: "network_error" });
  });
});

import fs from "node:fs";
import path from "node:path";
function readFileFixture(name: string): string {
  return fs.readFileSync(path.join(process.cwd(), "tests/fixtures/intake", name), "utf-8");
}
