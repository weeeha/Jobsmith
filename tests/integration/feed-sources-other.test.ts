import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { readFeedFixture, stubFetch, type StubRoute } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { scanSource, type ScanInput } from "@/lib/feed/scan";
import { addSource, deleteSource, setSourceEnabled, setSourceInterval, trackCompany } from "@/lib/feed/sources";
import { loadFeed } from "@/lib/feed/list";
import { parseFeedQuery } from "@/lib/feed/query";

const T0 = new Date("2026-12-05T10:00:00Z");
const FEED = "https://jobs.example.org/feed.xml";
const REMOTIVE = "https://remotive.com/api/remote-jobs?category=design";
const REMOTEOK = "https://remoteok.com/api";
const GH = "https://boards-api.greenhouse.io/v1/boards/northwind/jobs";
const ROUTES: Record<string, StubRoute> = {
  [FEED]: { text: readFeedFixture("rss-northwind.xml") },
  [REMOTIVE]: { text: readFeedFixture("remotive-northwind.json") },
  [REMOTEOK]: { text: readFeedFixture("remoteok-northwind.json") },
  [GH]: { text: readFeedFixture("greenhouse-board.json") },
};
const input = (over: Partial<ScanInput> = {}): ScanInput => ({ trigger: "cron", now: T0, budgetMs: 60_000, maxDetailCalls: 0, ...over });

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `src-${Math.random().toString(36).slice(2)}@example.com`);
  return { close, s: scoped(db, user.id) };
}
async function scan(s: Scoped, sourceId: string, fetch = stubFetch(ROUTES), now = T0) {
  const r = await scanSource(s, sourceId, input({ now }), { fetch, now: () => now, rand: () => 0 });
  if (!r.ok) throw new Error(r.code);
  return { report: r.data, fetch };
}
async function add(s: Scoped, kind: "rss" | "remotive" | "remoteok", extra: object = {}) {
  const r = await addSource(s, { kind, ...extra }, { fetch: stubFetch(ROUTES), now: T0 });
  if (!r.ok) throw new Error(r.code);
  return r.data.sourceId;
}

describe("other sources", () => {
  it("adds an RSS feed after one validating fetch, named from the feed's title, every 6 hours", async () => {
    const { s, close } = await setup();
    const id = await add(s, "rss", { url: FEED });
    const row = await s.feedSource.getById(id);
    expect(row).toMatchObject({ kind: "rss", url: FEED, label: "Design Jobs Weekly", intervalHours: 6, companyId: null });
    await close();
  });

  it("refuses a link that is not a feed, a duplicate, an unknown category and a preset under 12 hours", async () => {
    const { s, close } = await setup();
    const fetch = stubFetch({ "https://example.org/": { text: "<html></html>", contentType: "html" } });
    const notFeed = await addSource(s, { kind: "rss", url: "https://example.org/" }, { fetch, now: T0 });
    expect(!notFeed.ok && notFeed.code).toBe("not_a_feed");
    await add(s, "remotive", { params: { category: "design" } });
    const dup = await addSource(s, { kind: "remotive", params: { category: "design" } }, { fetch, now: T0 });
    expect(!dup.ok && dup.code).toBe("duplicate");
    const bad = await addSource(s, { kind: "remotive", params: { category: "nope" } }, { fetch, now: T0 });
    expect(!bad.ok && bad.code).toBe("invalid");
    const fast = await addSource(s, { kind: "remoteok", params: { tag: "design" }, intervalHours: 6 }, { fetch, now: T0 });
    expect(!fast.ok && fast.code).toBe("invalid");
    expect((await s.feedSource.list()).length).toBe(1);
    await close();
  });

  it("scans an RSS source: items with no attribution, listed count, never partial, no robots request", async () => {
    const { s, close } = await setup();
    const id = await add(s, "rss", { url: FEED });
    const { report, fetch } = await scan(s, id);
    expect(report).toMatchObject({ outcome: "ok", listed: 3, newItems: 3, errorCode: null });
    expect(fetch.calls.map((c) => c.url)).toEqual([FEED]);
    const items = await s.feedItem.listBySource(id);
    expect(items.every((i) => i.attribution === null && i.postingMd !== null)).toBe(true);
    expect((await s.feedSource.getById(id))?.listedCount).toBe(3);
    await close();
  });

  it("Remotive and Remote OK items carry their attribution and link to the site", async () => {
    const { s, close } = await setup();
    const remotive = await add(s, "remotive", { params: { category: "design" } });
    const remoteok = await add(s, "remoteok", { params: { tag: "design" } });
    await scan(s, remotive);
    await scan(s, remoteok);
    const page = await loadFeed(s, parseFeedQuery({}), T0);
    const rows = page.groups.flatMap((g) => g.items);
    const woodgrove = rows.find((r) => r.companyName === "Woodgrove Bank");
    const adatum = rows.find((r) => r.companyName === "Adatum Corporation");
    expect(woodgrove?.attribution).toBe("Remotive");
    expect(adatum?.attribution).toBe("Remote OK");
    expect(rows.filter((r) => r.companyName === "Adatum Corporation")).toHaveLength(1);
    const item = (await s.feedItem.listBySource(remotive))[0];
    expect(new URL(item.url).hostname).toBe("remotive.com");
    await close();
  });

  it("an aggregator item becomes a scoring candidate (body, passes filters, primary)", async () => {
    const { s, close } = await setup();
    const id = await add(s, "remotive", { params: { category: "design" } });
    await scan(s, id);
    const candidates = await s.feedItem.listScoringCandidates();
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((c) => c.sourceKind === "remotive")).toBe(true);
    await close();
  });

  it("a role from a tracked company and an RSS feed shows once with 'Also on 1 source'", async () => {
    const { s, close } = await setup();
    const tracked = await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, T0, 100);
    if (!tracked.ok) throw new Error("track");
    await scan(s, tracked.data.sourceId);
    const rss = await add(s, "rss", { url: FEED });
    const { report } = await scan(s, rss);
    expect(report.newItems).toBe(2);
    const twin = (await s.feedItem.listBySource(rss)).find((i) => i.roleTitle === "Senior Product Designer");
    expect(twin?.duplicateOfId).not.toBeNull();
    expect(twin?.postingMd).toBeNull();
    // The RSS item names a company the user tracks, so it links to that company.
    expect(twin?.companyId).toBe(tracked.data.companyId);
    const rows = (await loadFeed(s, parseFeedQuery({}), T0)).groups.flatMap((g) => g.items);
    const senior = rows.filter((r) => r.roleTitle === "Senior Product Designer" && r.companyName === "Northwind Traders");
    expect(senior).toHaveLength(1);
    expect(senior[0].alsoOn).toBe(1);
    expect(senior[0].sourceKind).toBe("company");
    await close();
  });

  it("a tracked company's item arriving after an aggregator's takes over and inherits its state", async () => {
    const { s, close } = await setup();
    const rss = await add(s, "rss", { url: FEED });
    await scan(s, rss);
    const first = (await s.feedItem.listBySource(rss)).find((i) => i.roleTitle === "Senior Product Designer")!;
    await s.feedItem.update(first.id, { state: "seen" });
    const tracked = await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, T0, 100);
    if (!tracked.ok) throw new Error("track");
    await scan(s, tracked.data.sourceId);
    const company = (await s.feedItem.listBySource(tracked.data.sourceId)).find((i) => i.roleTitle === "Senior Product Designer")!;
    expect(company.duplicateOfId).toBeNull();
    expect(company.state).toBe("seen");
    expect((await s.feedItem.getById(first.id))?.duplicateOfId).toBe(company.id);
    await close();
  });

  it("aggregator items expire 30 days after first seen, not at 29", async () => {
    const { s, close } = await setup();
    const id = await add(s, "remotive", { params: { category: "design" } });
    await scan(s, id);
    const day = 86_400_000;
    const empty = stubFetch({ [REMOTIVE]: { text: JSON.stringify({ jobs: [] }) } });
    expect((await scan(s, id, empty, new Date(T0.getTime() + 29 * day))).report.expiredItems).toBe(0);
    expect((await scan(s, id, empty, new Date(T0.getTime() + 30 * day + 1000))).report.expiredItems).toBe(2);
    await close();
  });

  it("pause, interval and delete", async () => {
    const { s, close } = await setup();
    const id = await add(s, "remoteok", { params: { tag: "design" } });
    await scan(s, id);
    expect((await setSourceEnabled(s, id, false, T0)).ok).toBe(true);
    expect((await s.feedSource.getById(id))?.enabled).toBe(false);
    expect((await setSourceInterval(s, id, 6)).ok).toBe(false);
    expect((await setSourceInterval(s, id, 24)).ok).toBe(true);
    expect((await deleteSource(s, id)).ok).toBe(true);
    expect(await s.feedSource.getById(id)).toBeNull();
    expect(await s.feedItem.listBySource(id)).toHaveLength(0);
    await close();
  });

  it("a keyword search needs a key, runs once a day by default, and is not added twice", async () => {
    const { s, close } = await setup();
    const search = { kind: "jsearch" as const, params: { query: " product  designer ", country: "ca", remote: true } };
    const fetch = stubFetch({});
    const keyless = await addSource(s, search, { fetch, now: T0 });
    expect(!keyless.ok && keyless.code).toBe("no_key");
    const deps = { fetch, now: T0, jsearchKey: "test-key" };
    const added = await addSource(s, search, deps);
    if (!added.ok) throw new Error(added.code);
    expect(await s.feedSource.getById(added.data.sourceId)).toMatchObject({
      intervalHours: 24,
      params: { query: "product designer", country: "ca", remote: "true" },
    });
    const again = await addSource(s, search, deps);
    expect(!again.ok && again.code).toBe("duplicate");
    for (const params of [{ query: "", country: "ca" }, { query: "x".repeat(121), country: "ca" }, { query: "designer", country: "toString" }]) {
      const bad = await addSource(s, { kind: "jsearch", params }, deps);
      expect(!bad.ok && bad.code).toBe("invalid");
    }
    expect(fetch.calls).toHaveLength(0);
    await close();
  });

  it("scans a keyword search, and waits without failing when the key is taken away", async () => {
    const { s, close } = await setup();
    const url = "https://jsearch.p.rapidapi.com/search-v2?query=product+designer&country=ca&date_posted=week&num_pages=1";
    const fetch = stubFetch({ [url]: { text: readFeedFixture("jsearch-northwind.json") } });
    const added = await addSource(s, { kind: "jsearch", params: { query: "product designer", country: "ca" } }, { fetch, now: T0, jsearchKey: "k" });
    if (!added.ok) throw new Error(added.code);
    const id = added.data.sourceId;
    const base = { fetch, now: () => T0, rand: () => 0 };
    const keyless = await scanSource(s, id, input(), base);
    expect(keyless.ok && keyless.data).toMatchObject({ outcome: "skipped", requests: 0 });
    expect((await s.feedSource.getById(id))?.health).toBe("ok");
    const scanned = await scanSource(s, id, input(), { ...base, jsearchKey: "k" });
    expect(scanned.ok && scanned.data).toMatchObject({ outcome: "ok", host: "jsearch.p.rapidapi.com", listed: 2, newItems: 2 });
    const rows = (await loadFeed(s, parseFeedQuery({}), T0)).groups.flatMap((g) => g.items);
    expect(rows.every((r) => r.attribution === "JSearch")).toBe(true);
    await close();
  });
});
