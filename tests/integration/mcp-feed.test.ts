import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { bridgeFetch } from "../helpers/bridge-fetch";
import { connectClient } from "../helpers/mcp-client";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import type { BridgeDeps } from "@/lib/bridge/auth";
import { createApiToken } from "@/lib/auth/api-token";
import { listFeedItems } from "@/lib/mcp/tools/list-feed-items";
import type { ToolContext } from "@/lib/mcp/registry";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

function depsFor(db: Db): BridgeDeps {
  let n = 0;
  return { db, now: () => NOW, revalidate: () => {}, requestId: () => `req-${++n}`, appUrl: "http://localhost:3000" };
}
const ctxFor = (db: Db, userId: string): ToolContext => ({ s: scoped(db, userId), deps: depsFor(db), requestId: "req-t", now: NOW });

async function setup() {
  const { db, close } = await makeTestDb();
  const a = await createTestUser(db, "feed-a@example.com");
  const b = await createTestUser(db, "feed-b@example.com");
  return { db, close, a, b };
}
async function tokenFor(db: Db, userId: string) {
  const created = await createApiToken(scoped(db, userId), "T");
  if (!created.ok) throw new Error("token");
  return created.data.token;
}
const call = async (db: Db, userId: string, raw: object) => {
  const out = await listFeedItems.handler(ctxFor(db, userId), listFeedItems.input.parse(raw));
  if (!out.ok) throw new Error("failed");
  return (out.structured as { items: Record<string, unknown>[] }).items;
};

describe("list_feed_items", () => {
  it("returns new items newest first with the eight spec fields plus id", async () => {
    const { db, close, a } = await setup();
    try {
      const s = scoped(db, a.id);
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { roleTitle: "Older", firstSeenAt: at(60), location: "Berlin", workMode: "hybrid", fitScore: 71, fitStatus: "done" });
      await seedFeedItem(s, source.id, { roleTitle: "Newer", firstSeenAt: at(5) });
      await seedFeedItem(s, source.id, { roleTitle: "Seen one", state: "seen", firstSeenAt: at(1) });
      const items = await call(db, a.id, {});
      expect(items.map((i) => i.role)).toEqual(["Newer", "Older"]);
      expect(Object.keys(items[1]!).sort()).toEqual(["company", "first_seen_at", "fit_score", "id", "location", "role", "state", "url", "work_mode"]);
      expect(items[1]).toMatchObject({ company: "Northwind Traders", location: "Berlin", work_mode: "hybrid", fit_score: 71, state: "new", first_seen_at: at(60).toISOString() });
      expect(listFeedItems.output!.safeParse({ items }).success).toBe(true);
    } finally {
      await close();
    }
  });

  it("state saved and all, and limit 50, work; limit 51 and 0 are rejected by the schema; duplicates are folded", async () => {
    const { db, close, a } = await setup();
    try {
      const s = scoped(db, a.id);
      const source = await seedFeedSource(s);
      const primary = await seedFeedItem(s, source.id, { roleTitle: "New", firstSeenAt: at(10) });
      await seedFeedItem(s, source.id, { roleTitle: "Twin", duplicateOfId: primary.id, firstSeenAt: at(9) });
      await seedFeedItem(s, source.id, { roleTitle: "Saved", state: "saved", firstSeenAt: at(20) });
      await seedFeedItem(s, source.id, { roleTitle: "Dismissed", state: "dismissed", firstSeenAt: at(30) });
      expect((await call(db, a.id, { state: "saved" })).map((i) => i.role)).toEqual(["Saved"]);
      expect((await call(db, a.id, { state: "all" })).map((i) => i.role)).toEqual(["New", "Saved", "Dismissed"]);
      expect((await call(db, a.id, { state: "all", limit: 2 }))).toHaveLength(2);
      expect((await call(db, a.id, { limit: 50 }))).toHaveLength(1);
      expect(listFeedItems.input.safeParse({ limit: 51 }).success).toBe(false);
      expect(listFeedItems.input.safeParse({ limit: 0 }).success).toBe(false);
      expect(listFeedItems.input.safeParse({ state: "bogus" }).success).toBe(false);
    } finally {
      await close();
    }
  });

  it("another user's feed items never appear", async () => {
    const { db, close, a, b } = await setup();
    try {
      const sb = scoped(db, b.id);
      await seedFeedItem(sb, (await seedFeedSource(sb)).id, { roleTitle: "Theirs" });
      expect(await call(db, a.id, { state: "all" })).toEqual([]);
    } finally {
      await close();
    }
  });

  it("GET /api/bridge/feed returns the same items as the tool for the same token, and validates its query", async () => {
    const { db, close, a } = await setup();
    try {
      const s = scoped(db, a.id);
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { roleTitle: "One", firstSeenAt: at(5) });
      await seedFeedItem(s, source.id, { roleTitle: "Two", firstSeenAt: at(6) });
      const token = await tokenFor(db, a.id);
      const fetch = bridgeFetch(depsFor(db));
      const res = await fetch("http://test.local/api/bridge/feed?state=new&limit=10", { headers: { authorization: `Bearer ${token}` } });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { items: unknown[]; requestId: string };
      expect(body.items).toEqual(await call(db, a.id, { state: "new", limit: 10 }));
      expect(typeof body.requestId).toBe("string");
      for (const query of ["state=bogus", "limit=0", "limit=51", "limit=x"]) {
        const bad = await fetch(`http://test.local/api/bridge/feed?${query}`, { headers: { authorization: `Bearer ${token}` } });
        expect(bad.status).toBe(400);
      }
      const noAuth = await fetch("http://test.local/api/bridge/feed");
      expect(noAuth.status).toBe(401);
    } finally {
      await close();
    }
  });

  it("answers through the SDK client of the MCP endpoint", async () => {
    const { db, close, a } = await setup();
    try {
      const s = scoped(db, a.id);
      await seedFeedItem(s, (await seedFeedSource(s)).id, { roleTitle: "Via MCP" });
      const client = await connectClient(depsFor(db), await tokenFor(db, a.id));
      const result = await client.callTool({ name: "list_feed_items", arguments: { state: "new", limit: 5 } });
      expect((result.structuredContent as { items: { role: string }[] }).items.map((i) => i.role)).toEqual(["Via MCP"]);
      await client.close();
    } finally {
      await close();
    }
  });
});
