import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createFixtureFetch } from "@/lib/feed/fixture-fetch";
import { runCheckNow, runEditLink, runStopTracking, runTrackCompany } from "@/lib/feed/track";
import { seedFeedItem } from "../helpers/feed";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const T0 = new Date("2026-12-01T10:00:00Z");
const deps = () => ({ fetch: createFixtureFetch("tests/fixtures/feed/manifest.json"), now: () => T0, rand: () => 0 });
const opts = { now: T0, maxCompanies: 100, timeZone: "UTC" };

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `track-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await s.profile.upsert({ preferences: { ...DEFAULT_PREFERENCES, titles: ["product designer"], titlesExclude: ["junior"] } });
  return { s, close };
}

describe("track actions", () => {
  it("tracks by board link, runs the first scan and returns the count sentence", async () => {
    const { s, close } = await setup();
    try {
      const result = await runTrackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, deps(), opts);
      if (!result.ok) throw new Error(result.message);
      expect(result.data.message).toBe("Found 5 open roles. 2 match your filters.");
      expect(result.data.report).toMatchObject({ outcome: "ok", listed: 5, details: 2 });
      const runs = await s.scanRun.listForSource(result.data.sourceId, 5);
      expect(runs).toHaveLength(1);
      expect(runs[0]!.trigger).toBe("first");
    } finally {
      await close();
    }
  });

  it("a first scan that fails still tracks and says the first check failed with the reason and the retry time", async () => {
    const { s, close } = await setup();
    try {
      const result = await runTrackCompany(s, { name: "Ghost Co", link: "https://boards.greenhouse.io/ghost" }, deps(), opts);
      if (!result.ok) throw new Error(result.message);
      expect(result.data.message).toBe("Tracking started. The first check failed: not found. Jobsmith will try again at 16:00.");
      expect((await s.company.findByNameKey("ghost"))?.tracked).toBe(true);
    } finally {
      await close();
    }
  });

  it("a script-rendered careers page is tracked and says why it cannot be read", async () => {
    const { s, close } = await setup();
    try {
      const result = await runTrackCompany(s, { name: "Scripted", link: "https://northwind.myworkdayjobs.com/en-US/careers" }, deps(), opts);
      if (!result.ok) throw new Error(result.message);
      expect(result.data.message).toBe("Tracking started. This page builds its job list in the browser, which Jobsmith cannot read.");
    } finally {
      await close();
    }
  });

  it("refuses a LinkedIn link with its own message, and a bad link, and the limit", async () => {
    const { s, close } = await setup();
    try {
      expect(await runTrackCompany(s, { name: "X", link: "https://www.linkedin.com/company/x/jobs" }, deps(), opts)).toMatchObject({
        ok: false,
        code: "login_walled",
        message: "Jobsmith cannot read LinkedIn. Use the company's own careers page.",
      });
      expect(await runTrackCompany(s, { name: "X", link: "ftp://x.example" }, deps(), opts)).toMatchObject({
        ok: false,
        message: "Enter a link that starts with http or https.",
      });
      expect(await runTrackCompany(s, { name: "Y" }, deps(), opts)).toMatchObject({ ok: false, message: "Add a link to this company's jobs." });
      await runTrackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, deps(), opts);
      expect(await runTrackCompany(s, { name: "Another", link: "https://boards.greenhouse.io/ghost" }, deps(), { ...opts, maxCompanies: 1 })).toMatchObject({
        ok: false,
        code: "limit",
        message: "You track 100 companies. Stop tracking one to add another.".replace("100", "1"),
      });
      expect(await s.company.findByNameKey("x")).toBeNull();
    } finally {
      await close();
    }
  });

  it("checkNowAction answers too soon within 10 minutes and scans after", async () => {
    const { s, close } = await setup();
    try {
      const tracked = await runTrackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, deps(), opts);
      if (!tracked.ok) throw new Error("track failed");
      const soon = new Date(T0.getTime() + 5 * 60_000);
      expect(await runCheckNow(s, tracked.data.sourceId, deps(), { now: soon, timeZone: "UTC" })).toMatchObject({ ok: false, code: "too_soon" });
      const later = new Date(T0.getTime() + 11 * 60_000);
      const again = await runCheckNow(s, tracked.data.sourceId, deps(), { now: later, timeZone: "UTC" });
      // The fixture answers 304 to the stored etag, so the second check is cheap and reads nothing new.
      expect(again.ok && again.data.report?.outcome).toBe("not_modified");
      expect((await s.scanRun.listForSource(tracked.data.sourceId, 5)).map((r) => r.trigger).sort()).toEqual(["first", "manual"]);
      expect(await runCheckNow(s, "00000000-0000-4000-8000-000000000000", deps(), { now: later, timeZone: "UTC" })).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await close();
    }
  });

  it("editLink resets the source and scans the new link", async () => {
    const { s, close } = await setup();
    try {
      const tracked = await runTrackCompany(s, { name: "Ghost Co", link: "https://boards.greenhouse.io/ghost" }, deps(), opts);
      if (!tracked.ok) throw new Error("track failed");
      const company = (await s.company.findByNameKey("ghost"))!;
      const edited = await runEditLink(s, company.id, "https://boards.greenhouse.io/northwind", deps(), { now: T0, timeZone: "UTC" });
      if (!edited.ok) throw new Error(edited.message);
      expect(edited.data.message).toBe("Found 5 open roles. 2 match your filters.");
      expect(await s.feedSource.getById(tracked.data.sourceId)).toMatchObject({ health: "ok", consecutiveFailures: 0 });
    } finally {
      await close();
    }
  });

  it("stopTrackingAction removes new items and keeps saved ones", async () => {
    const { s, close } = await setup();
    try {
      const tracked = await runTrackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, deps(), opts);
      if (!tracked.ok) throw new Error("track failed");
      await seedFeedItem(s, tracked.data.sourceId, { externalId: "kept", state: "saved" });
      const company = (await s.company.findByNameKey("northwindtraders"))!;
      expect(await runStopTracking(s, company.id)).toMatchObject({ ok: true });
      expect((await s.feedItem.listBySource(tracked.data.sourceId)).map((i) => i.externalId)).toEqual(["kept"]);
      expect(await runStopTracking(s, company.id)).toMatchObject({ ok: true });
      expect(await runStopTracking(s, "00000000-0000-4000-8000-000000000000")).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await close();
    }
  });
});
