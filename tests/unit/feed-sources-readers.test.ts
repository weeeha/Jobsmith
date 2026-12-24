import { describe, expect, it } from "vitest";
import { readFeedFixture, stubFetch } from "../helpers/feed";
import { splitTitle } from "@/lib/feed/listing/rss-title";
import { parseXml, stripDoctype } from "@/lib/feed/listing/xml";
import { readRss, validateFeedUrl } from "@/lib/feed/listing/rss";
import { readRemoteOk, readRemotive } from "@/lib/feed/listing/presets";
import type { ReaderSource } from "@/lib/feed/listing/types";
import { PRESET_ATTRIBUTION, REMOTEOK_TAGS, REMOTIVE_CATEGORIES } from "@/lib/feed/values";

const NOW = new Date("2026-12-05T10:00:00Z");
const source = (over: Partial<ReaderSource>): ReaderSource => ({
  kind: "rss",
  companyName: null,
  ats: null,
  careersUrl: null,
  url: null,
  params: {},
  etag: null,
  lastModified: null,
  robotsCheckedAt: null,
  robotsAllowed: null,
  ...over,
});
const deps = (routes: Record<string, { text: string }>) => {
  const fetch = stubFetch(routes);
  return { fetch, now: () => NOW };
};
const fb = { author: null, feedTitle: "Jobs Weekly", host: "jobs.example.org" };

describe("splitTitle", () => {
  it("splits on the colon when the part before it is up to 60 characters", () => {
    expect(splitTitle("Northwind Traders: Senior Product Designer", fb)).toEqual({ companyName: "Northwind Traders", roleTitle: "Senior Product Designer", workMode: null });
  });
  it("splits 'Role at Company' on the last ' at '", () => {
    expect(splitTitle("Head of Design at Scale at Northwind Traders", fb)).toMatchObject({ companyName: "Northwind Traders", roleTitle: "Head of Design at Scale" });
  });
  it("a colon part over 60 characters is not a company", () => {
    const long = "A".repeat(61);
    expect(splitTitle(`${long}: Designer`, { ...fb, author: "Fabrikam" })).toMatchObject({ companyName: "Fabrikam", roleTitle: `${long}: Designer` });
  });
  it("a trailing (Remote) sets workMode remote and is removed", () => {
    expect(splitTitle("Designer at Contoso (remote)", fb)).toEqual({ companyName: "Contoso", roleTitle: "Designer", workMode: "remote" });
    expect(splitTitle("Remote (Remote) Designer at Contoso", fb).workMode).toBeNull();
  });
  it("falls back to the author, then the feed title, then the host", () => {
    expect(splitTitle("Designer", { ...fb, author: "Fabrikam" }).companyName).toBe("Fabrikam");
    expect(splitTitle("Designer", fb).companyName).toBe("Jobs Weekly");
    expect(splitTitle("Designer", { ...fb, feedTitle: null }).companyName).toBe("jobs.example.org");
  });
  it("returns an empty role for an empty title", () => {
    expect(splitTitle("   ", fb).roleTitle).toBe("");
  });
});

describe("parseXml", () => {
  it("strips a DOCTYPE with an internal subset so no entity expands", () => {
    const text = readFeedFixture("atom-northwind.xml");
    expect(stripDoctype(text)).not.toContain("ENTITY");
    const doc = parseXml(text);
    expect(doc.ok).toBe(true);
    expect(doc.ok && doc.data.documentElement?.textContent).not.toContain("BOOM");
  });
  it("returns unreadable for text that is not XML", () => {
    expect(parseXml("not xml {").ok).toBe(false);
  });
});

describe("readRss", () => {
  const URL_ = "https://jobs.example.org/feed.xml";
  it("maps RSS 2.0 items and skips an item with an empty title", async () => {
    const result = await readRss(source({ url: URL_ }), deps({ [URL_]: { text: readFeedFixture("rss-northwind.xml") } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { entries, skipped, complete } = result.data;
    expect(complete).toBe(false);
    expect(skipped).toBe(1);
    expect(entries.map((e) => [e.companyName, e.roleTitle, e.workMode])).toEqual([
      ["Northwind Traders", "Senior Product Designer", null],
      ["Contoso Pharmaceuticals", "Design Systems Lead", "remote"],
      ["Fabrikam Studio", "Staff Product Designer", null],
    ]);
    expect(entries[0]).toMatchObject({ externalId: "jobs-example-1001", url: "https://jobs.example.org/postings/1001", location: "Rotterdam, Netherlands (Hybrid)" });
    expect(entries[0].postedAt?.toISOString()).toBe("2026-11-30T09:00:00.000Z");
    expect(entries[0].bodyMd).toContain("warehouse teams");
    // No guid: the external id is the url hash.
    expect(entries[2].externalId).toMatch(/^[0-9a-f]{32}$/);
  });
  it("maps Atom: the alternate link, author name, published and content", async () => {
    const url = "https://atom.example.org/feed.xml";
    const result = await readRss(source({ url }), deps({ [url]: { text: readFeedFixture("atom-northwind.xml") } }));
    expect(result.ok && result.data.entries[0]).toMatchObject({
      externalId: "urn:tailspin:42",
      url: "https://atom.example.org/jobs/42",
      roleTitle: "Product Designer",
    });
    // The undeclared entity stays literal text: nothing expands.
    expect(result.ok && result.data.entries[0].companyName).toBe("Tailspin Toys &big;");
  });
  it("makes one request and no robots request", async () => {
    const d = deps({ [URL_]: { text: readFeedFixture("rss-northwind.xml") } });
    await readRss(source({ url: URL_ }), d);
    expect(d.fetch.calls.map((c) => c.url)).toEqual([URL_]);
    expect(d.fetch.calls[0].options.accept).toBe("xml");
  });
  it("validateFeedUrl accepts a feed and refuses an HTML page or a LinkedIn link", async () => {
    const d = deps({ [URL_]: { text: readFeedFixture("rss-northwind.xml") }, "https://example.org/": { text: "<html><body>hi</body></html>" } });
    const good = await validateFeedUrl(URL_, d);
    expect(good.ok && good.data).toEqual({ title: "Design Jobs Weekly", items: 4 });
    expect((await validateFeedUrl("https://example.org/", d)).ok).toBe(false);
    const li = await validateFeedUrl("https://www.linkedin.com/jobs/feed", d);
    expect(!li.ok && li.code).toBe("login_walled");
  });
});

describe("readRemotive", () => {
  const url = "https://remotive.com/api/remote-jobs?category=design";
  it("requests the category and maps the jobs, skipping a broken one", async () => {
    const d = deps({ [url]: { text: readFeedFixture("remotive-northwind.json") } });
    const result = await readRemotive(source({ kind: "remotive", params: { category: "design" } }), d);
    expect(d.fetch.calls[0].url).toBe(url);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.skipped).toBe(1);
    expect(result.data.entries[0]).toMatchObject({
      externalId: "2000001",
      url: "https://remotive.com/remote-jobs/design/senior-product-designer-2000001",
      companyName: "Woodgrove Bank",
      roleTitle: "Senior Product Designer",
      location: "Canada",
      workMode: "remote",
      compMin: null,
    });
    expect(result.data.entries[1].location).toBeNull();
    expect(result.data.entries[0].bodyMd).toContain("onboarding flow");
  });
  it("an unknown category makes no request", async () => {
    const d = deps({});
    const result = await readRemotive(source({ kind: "remotive", params: { category: "nope" } }), d);
    expect(!result.ok && result.code).toBe("invalid_url");
    expect(d.fetch.calls).toHaveLength(0);
  });
});

describe("readRemoteOk", () => {
  const url = "https://remoteok.com/api";
  it("skips the legal notice and keeps entries with the chosen tag", async () => {
    const result = await readRemoteOk(source({ kind: "remoteok", params: { tag: "design" } }), deps({ [url]: { text: readFeedFixture("remoteok-northwind.json") } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.entries).toHaveLength(1);
    expect(result.data.entries[0]).toMatchObject({
      externalId: "3000001",
      url: "https://remoteok.com/remote-jobs/remote-product-designer-adatum-3000001",
      companyName: "Adatum Corporation",
      roleTitle: "Product Designer",
      compMin: 120000,
      compMax: null,
      workMode: "remote",
    });
    expect(result.data.entries[0].postedAt?.getTime()).toBe(1796436000 * 1000);
  });
  it("a non-array answer is unreadable", async () => {
    const result = await readRemoteOk(source({ kind: "remoteok", params: { tag: "design" } }), deps({ [url]: { text: "{}" } }));
    expect(!result.ok && result.code).toBe("unreadable");
  });
});

describe("preset values", () => {
  it("lists are non-empty unique slugs, and attribution words are fixed", () => {
    for (const list of [REMOTIVE_CATEGORIES, REMOTEOK_TAGS]) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
      for (const slug of list) expect(slug).toMatch(/^[a-z0-9-]+$/);
    }
    expect(PRESET_ATTRIBUTION).toEqual({ remotive: "Remotive", remoteok: "Remote OK", jsearch: "JSearch" });
  });
});
