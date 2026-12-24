import { describe, expect, it } from "vitest";
import { readFeedFixture, stubFetch, type StubRoute } from "../helpers/feed";
import { searchKeyFor } from "@/lib/feed/deps";
import { parseFeedConfig } from "@/lib/feed/config";
import { jsearchUrl, readJSearch } from "@/lib/feed/listing/jsearch";
import type { ReaderSource } from "@/lib/feed/listing/types";

const PARAMS = { query: "product designer in Toronto", country: "ca" };
const URL_CA = "https://jsearch.p.rapidapi.com/search-v2?query=product+designer+in+Toronto&country=ca&date_posted=week&num_pages=1";
const source: ReaderSource = {
  kind: "jsearch",
  companyName: null,
  ats: null,
  careersUrl: null,
  url: null,
  params: PARAMS,
  etag: null,
  lastModified: null,
  robotsCheckedAt: null,
  robotsAllowed: null,
};
const read = async (route: StubRoute, jsearchKey: string | null = "test-key") => {
  const fetch = stubFetch({ [URL_CA]: route });
  return { fetch, result: await readJSearch(source, { fetch, now: () => new Date(), jsearchKey }) };
};

describe("readJSearch", () => {
  it("builds the search address, with the remote filter only when asked", () => {
    expect(jsearchUrl(PARAMS)).toBe(URL_CA);
    expect(jsearchUrl({ ...PARAMS, remote: "true" })).toBe(`${URL_CA}&work_from_home=true`);
  });

  it("reads roles and skips one with no employer or an unsafe link", async () => {
    const { result } = await read({ text: readFeedFixture("jsearch-northwind.json") });
    if (!result.ok) throw new Error(result.code);
    expect(result.data).toMatchObject({ complete: false, skipped: 2, requests: 1 });
    expect(result.data.entries).toHaveLength(2);
    expect(result.data.entries[0]).toMatchObject({
      externalId: "js-0001",
      companyName: "Woodgrove Bank",
      roleTitle: "Senior Product Designer",
      location: "Toronto, Ontario, CA",
      workMode: null,
      compMin: 150000,
      compMax: 180000,
      compCurrency: "CAD",
      postedAt: new Date("2026-12-03T12:00:00Z"),
    });
    // Hourly pay is not shown as if it were yearly.
    expect(result.data.entries[1]).toMatchObject({ workMode: "remote", compMin: null, compMax: null, postedAt: null });
  });

  it("sends the key as a header, never in the address, and refuses redirects", async () => {
    const { fetch } = await read({ text: readFeedFixture("jsearch-northwind.json") });
    const [call] = fetch.calls;
    expect(call.url).not.toContain("test-key");
    expect(call.options.headers).toMatchObject({ "x-rapidapi-key": "test-key", "x-rapidapi-host": "jsearch.p.rapidapi.com" });
    expect(call.options.maxRedirects).toBe(0);
  });

  it("an empty result is a good check; the retired answer shape and a used-up plan are failures", async () => {
    const empty = await read({ text: JSON.stringify({ status: "OK", data: { jobs: [], cursor: null } }) });
    expect(empty.result.ok && empty.result.data.entries).toEqual([]);
    const old = await read({ text: JSON.stringify({ status: "OK", data: [] }) });
    expect(old.result).toMatchObject({ ok: false, code: "unreadable" });
    const spent = await read({ ok: false, code: "rate_limited", message: "rate_limited", status: 429, retryAfterSeconds: 60 });
    expect(spent.result).toMatchObject({ ok: false, code: "rate_limited", retryAfterSeconds: 60 });
  });

  it("makes no request without a key", async () => {
    const { fetch, result } = await read({ text: "{}" }, null);
    expect(result.ok).toBe(false);
    expect(fetch.calls).toHaveLength(0);
  });
});

describe("searchKeyFor", () => {
  it("gives the instance key to an account and never to a demo account", () => {
    const parsed = parseFeedConfig({ JSEARCH_API_KEY: " abc " });
    if (!parsed.ok) throw new Error("config");
    expect(searchKeyFor("person@example.com", parsed.config)).toBe("abc");
    expect(searchKeyFor("demo-1@demo.invalid", parsed.config)).toBeNull();
  });
});
