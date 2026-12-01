import { describe, expect, it } from "vitest";
import { checkRobots } from "@/lib/feed/robots";
import { readFeedFixture, stubFetch } from "../helpers/feed";

const NOW = new Date("2026-12-01T10:00:00Z");
const PAGE = "https://northwind.example/careers";
const ROBOTS = "https://northwind.example/robots.txt";
const none = { checkedAt: null, allowed: null };

describe("checkRobots", () => {
  it("allows a path when robots.txt has no matching rule", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: readFeedFixture("robots-allow.txt") } });
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: none })).toEqual({ kind: "allowed", checkedAt: NOW, requests: 1 });
  });

  it("disallows /careers when 'User-agent: Jobsmith' has 'Disallow: /careers'", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: readFeedFixture("robots-disallow.txt") } });
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: none })).toMatchObject({ kind: "disallowed", requests: 1 });
  });

  it("falls back to the * group when no Jobsmith group exists", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: "User-agent: *\nDisallow: /careers\n" } });
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: none })).toMatchObject({ kind: "disallowed" });
  });

  it("a Jobsmith group wins over the * group", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: "User-agent: *\nDisallow: /\n\nUser-agent: Jobsmith\nAllow: /\n" } });
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: none })).toMatchObject({ kind: "allowed" });
  });

  it("treats 404 and 403 as allow everything", async () => {
    const notFound = stubFetch({ [ROBOTS]: { ok: false, code: "not_found", message: "not_found" } });
    expect(await checkRobots(PAGE, { fetch: notFound, now: NOW, previous: none })).toMatchObject({ kind: "allowed" });
    const forbidden = stubFetch({ [ROBOTS]: { ok: false, code: "http_error", message: "http_error", status: 403 } });
    expect(await checkRobots(PAGE, { fetch: forbidden, now: NOW, previous: none })).toMatchObject({ kind: "allowed" });
  });

  it("returns retry for a 500, a 503, a 429 and a timeout", async () => {
    const cases = [
      { ok: false, code: "http_error", message: "x", status: 500 },
      { ok: false, code: "rate_limited", message: "x", status: 503 },
      { ok: false, code: "rate_limited", message: "x", status: 429 },
      { ok: false, code: "timeout", message: "x" },
    ] as const;
    for (const failure of cases) {
      const fetch = stubFetch({ [ROBOTS]: failure });
      expect(await checkRobots(PAGE, { fetch, now: NOW, previous: none })).toEqual({ kind: "retry", requests: 1 });
    }
  });

  it("does not fetch again within 24 hours of previous.checkedAt and returns previous.allowed", async () => {
    const fetch = stubFetch({});
    const checkedAt = new Date(NOW.getTime() - 23 * 3_600_000);
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: { checkedAt, allowed: false } })).toEqual({
      kind: "disallowed",
      checkedAt,
      requests: 0,
    });
    expect(fetch.calls).toHaveLength(0);
  });

  it("fetches again after 25 hours", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: readFeedFixture("robots-allow.txt") } });
    const checkedAt = new Date(NOW.getTime() - 25 * 3_600_000);
    expect(await checkRobots(PAGE, { fetch, now: NOW, previous: { checkedAt, allowed: false } })).toMatchObject({ kind: "allowed", checkedAt: NOW });
    expect(fetch.calls).toHaveLength(1);
  });

  it("requests /robots.txt on the page's own origin with accept text and a 500 KB cap", async () => {
    const fetch = stubFetch({ [ROBOTS]: { text: "" } });
    await checkRobots("https://careers.northwind.example:8443/jobs?x=1", { fetch, now: NOW, previous: none });
    expect(fetch.calls[0]!.url).toBe("https://careers.northwind.example:8443/robots.txt");
    expect(fetch.calls[0]!.options).toMatchObject({ accept: "text", maxBytes: 500 * 1024 });
    expect(fetch.calls[0]!.options.headers?.["user-agent"]).toMatch(/^Jobsmith\//);
  });
});
