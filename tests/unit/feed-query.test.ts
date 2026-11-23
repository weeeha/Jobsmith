import { describe, expect, it } from "vitest";
import { DEFAULT_FEED_QUERY, feedHref, parseFeedQuery } from "@/lib/feed/query";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

describe("parseFeedQuery", () => {
  it("defaults", () => {
    expect(parseFeedQuery({})).toEqual({
      view: "review",
      group: "company",
      sources: [],
      min: "any",
      misses: "hide",
      modes: [],
      q: "",
      item: null,
      cursor: 0,
    });
    expect(DEFAULT_FEED_QUERY.view).toBe("review");
  });

  it("keeps valid values and falls back on invalid ones each on their own", () => {
    const q = parseFeedQuery({ view: "bogus", group: "source", min: "99", misses: "show", cursor: "-4", mode: ["remote", "moon"] });
    expect(q).toMatchObject({ view: "review", group: "source", min: "any", misses: "show", cursor: 0, modes: ["remote"] });
    expect(parseFeedQuery({ view: "saved", min: "threshold", cursor: "200" })).toMatchObject({ view: "saved", min: "threshold", cursor: 200 });
  });

  it("reads several source parameters and drops non-uuids", () => {
    expect(parseFeedQuery({ source: [ID, "nope", ID2, ID] }).sources).toEqual([ID, ID2]);
    expect(parseFeedQuery({ source: ID }).sources).toEqual([ID]);
  });

  it("trims q and cuts it to 100 characters", () => {
    expect(parseFeedQuery({ q: "  designer  " }).q).toBe("designer");
    expect(parseFeedQuery({ q: "x".repeat(300) }).q).toHaveLength(100);
  });

  it("item must be a uuid, otherwise null", () => {
    expect(parseFeedQuery({ item: ID }).item).toBe(ID);
    expect(parseFeedQuery({ item: "../etc" }).item).toBeNull();
  });
});

describe("feedHref", () => {
  it("is /feed for the defaults and round-trips a query", () => {
    expect(feedHref(DEFAULT_FEED_QUERY)).toBe("/feed");
    const query = { ...DEFAULT_FEED_QUERY, view: "saved" as const, group: "source" as const, sources: [ID, ID2], min: "40" as const, misses: "show" as const, modes: ["remote" as const], q: "design lead", item: ID, cursor: 200 };
    const href = feedHref(query);
    const params = Object.fromEntries(new URL(href, "https://x.test").searchParams.entries());
    const url = new URL(href, "https://x.test");
    const back = parseFeedQuery({ ...params, source: url.searchParams.getAll("source"), mode: url.searchParams.getAll("mode") });
    expect(back).toEqual(query);
  });

  it("applies overrides", () => {
    expect(feedHref(DEFAULT_FEED_QUERY, { view: "dismissed" })).toBe("/feed?view=dismissed");
  });
});
