import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedItem } from "../helpers/feed";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { trackCompany, stopTracking, updateCompanyLink, canCheckNow, recordAtsFound } from "@/lib/feed/sources";

const NOW = new Date("2026-12-01T10:00:00Z");

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `src-${Math.random().toString(36).slice(2)}@example.com`);
  return { db, close, s: scoped(db, user.id) };
}
const must = <T,>(result: { ok: true; data: T } | { ok: false; code: string }): T => {
  if (!result.ok) throw new Error(`expected ok, got ${result.code}`);
  return result.data;
};

describe("trackCompany", () => {
  it("tracks a company by Greenhouse board link: ats fields, tracked true, source enabled, next_scan_at now", async () => {
    const { s, close } = await setup();
    try {
      const { companyId, sourceId } = must(await trackCompany(s, { name: "Northwind Traders", link: "https://boards.greenhouse.io/northwind" }, NOW, 100));
      const company = await s.company.getById(companyId);
      expect(company).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "us", tracked: true, nameKey: "northwindtraders" });
      const source = await s.feedSource.getById(sourceId);
      expect(source).toMatchObject({ kind: "company", companyId, enabled: true, health: "ok", intervalHours: 6 });
      expect(source?.nextScanAt.toISOString()).toBe(NOW.toISOString());
    } finally {
      await close();
    }
  });

  it("tracks an existing company by id and an unknown name by creating the company", async () => {
    const { s, close } = await setup();
    try {
      const existing = await s.company.insert({ name: "Contoso", nameKey: "contoso", atsKind: "lever", atsOrg: "contoso" });
      const first = must(await trackCompany(s, { companyId: existing.id }, NOW, 100));
      expect(first.companyId).toBe(existing.id);
      const byName = must(await trackCompany(s, { name: "Contoso", link: "" }, NOW, 100));
      expect(byName.companyId).toBe(existing.id);
      const created = must(await trackCompany(s, { name: "Fabrikam Inc", link: "https://careers.fabrikam.example/jobs" }, NOW, 100));
      expect((await s.company.getById(created.companyId))?.nameKey).toBe("fabrikam");
    } finally {
      await close();
    }
  });

  it("an EU board link sets ats_region eu", async () => {
    const { s, close } = await setup();
    try {
      const { companyId } = must(await trackCompany(s, { name: "Northwind", link: "https://job-boards.eu.greenhouse.io/northwind" }, NOW, 100));
      expect((await s.company.getById(companyId))?.atsRegion).toBe("eu");
    } finally {
      await close();
    }
  });

  it("any other http link becomes careers_url with ats_kind other", async () => {
    const { s, close } = await setup();
    try {
      const { companyId } = must(await trackCompany(s, { name: "Northwind", link: "https://northwind.example/careers" }, NOW, 100));
      expect(await s.company.getById(companyId)).toMatchObject({ careersUrl: "https://northwind.example/careers", atsKind: "other", atsOrg: null });
    } finally {
      await close();
    }
  });

  it("refuses a LinkedIn link with login_walled and writes nothing", async () => {
    const { s, close } = await setup();
    try {
      const result = await trackCompany(s, { name: "Northwind", link: "https://www.linkedin.com/company/northwind/jobs" }, NOW, 100);
      expect(result).toMatchObject({ ok: false, code: "login_walled" });
      expect(await s.company.list()).toEqual([]);
      expect(await s.feedSource.list()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("refuses an ftp link with invalid, and a new company with no link and no ATS is no_link", async () => {
    const { s, close } = await setup();
    try {
      expect(await trackCompany(s, { name: "Northwind", link: "ftp://northwind.example/jobs" }, NOW, 100)).toMatchObject({ ok: false, code: "invalid" });
      expect(await trackCompany(s, { name: "Northwind" }, NOW, 100)).toMatchObject({ ok: false, code: "no_link" });
      expect(await trackCompany(s, {}, NOW, 100)).toMatchObject({ ok: false, code: "invalid" });
      expect(await trackCompany(s, { companyId: "00000000-0000-4000-8000-000000000000" }, NOW, 100)).toMatchObject({ ok: false, code: "not_found" });
      expect(await s.company.list()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("tracks a company that already has a Greenhouse ats_kind with no link typed", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind", atsKind: "greenhouse", atsOrg: "northwind" });
      must(await trackCompany(s, { companyId: company.id }, NOW, 100));
      expect((await s.company.getById(company.id))?.tracked).toBe(true);
      expect(await s.feedSource.getByCompanyId(company.id)).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("returns limit at maxCompanies tracked company sources; re-tracking an existing company does not count against it", async () => {
    const { s, close } = await setup();
    try {
      const one = must(await trackCompany(s, { name: "One", link: "https://boards.greenhouse.io/one" }, NOW, 2));
      must(await trackCompany(s, { name: "Two", link: "https://boards.greenhouse.io/two" }, NOW, 2));
      expect(await trackCompany(s, { name: "Three", link: "https://boards.greenhouse.io/three" }, NOW, 2)).toMatchObject({ ok: false, code: "limit" });
      expect(await s.company.findByNameKey("three")).toBeNull();
      must(await trackCompany(s, { companyId: one.companyId }, NOW, 2));
      // A stopped company needs a slot again.
      must(await stopTracking(s, one.companyId));
      must(await trackCompany(s, { name: "Three", link: "https://boards.greenhouse.io/three" }, NOW, 2));
      expect(await trackCompany(s, { companyId: one.companyId }, NOW, 2)).toMatchObject({ ok: false, code: "limit" });
    } finally {
      await close();
    }
  });

  it("rolls back the company change when the source insert fails", async () => {
    const { s, close } = await setup();
    try {
      const original = s.transaction.bind(s);
      const failing: Scoped = {
        ...s,
        transaction: <T,>(fn: (tx: Scoped) => Promise<T>) =>
          original((tx) => fn({ ...tx, feedSource: { ...tx.feedSource, insert: async () => { throw new Error("source insert failed"); } } })),
      };
      await expect(trackCompany(failing, { name: "Northwind", link: "https://boards.greenhouse.io/northwind" }, NOW, 100)).rejects.toThrow("source insert failed");
      expect(await s.company.list()).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe("stopTracking", () => {
  it("disables the source, sets tracked false, deletes new, seen and expired items and keeps saved and dismissed", async () => {
    const { s, close } = await setup();
    try {
      const { companyId, sourceId } = must(await trackCompany(s, { name: "Northwind", link: "https://boards.greenhouse.io/northwind" }, NOW, 100));
      for (const state of ["new", "seen", "expired", "saved", "dismissed"] as const) {
        await seedFeedItem(s, sourceId, { externalId: state, state });
      }
      const result = must(await stopTracking(s, companyId));
      expect(result.removedItems).toBe(3);
      expect((await s.feedSource.getById(sourceId))?.enabled).toBe(false);
      expect((await s.company.getById(companyId))?.tracked).toBe(false);
      expect((await s.feedItem.listBySource(sourceId)).map((i) => i.state).sort()).toEqual(["dismissed", "saved"]);
    } finally {
      await close();
    }
  });

  it("returns not_found for a company with no source", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      expect(await stopTracking(s, company.id)).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await close();
    }
  });

  it("tracking again enables the same source, sets health ok, resets failures and snoozed_until", async () => {
    const { s, close } = await setup();
    try {
      const first = must(await trackCompany(s, { name: "Northwind", link: "https://boards.greenhouse.io/northwind" }, NOW, 100));
      await s.feedSource.update(first.sourceId, { health: "failing", consecutiveFailures: 5, errorCode: "timeout", snoozedUntil: new Date("2027-01-01T00:00:00Z") });
      must(await stopTracking(s, first.companyId));
      const later = new Date("2026-12-05T10:00:00Z");
      const again = must(await trackCompany(s, { companyId: first.companyId }, later, 100));
      expect(again.sourceId).toBe(first.sourceId);
      const source = await s.feedSource.getById(first.sourceId);
      expect(source).toMatchObject({ enabled: true, health: "ok", consecutiveFailures: 0, errorCode: null, snoozedUntil: null });
      expect(source?.nextScanAt.toISOString()).toBe(later.toISOString());
    } finally {
      await close();
    }
  });
});

describe("updateCompanyLink", () => {
  it("resets etag, last_modified, robots, health and failures, and sets next_scan_at to now", async () => {
    const { s, close } = await setup();
    try {
      const { companyId, sourceId } = must(await trackCompany(s, { name: "Northwind", link: "https://northwind.example/careers" }, NOW, 100));
      await s.feedSource.update(sourceId, {
        etag: '"v1"',
        lastModified: "Wed, 01 Jan 2026 00:00:00 GMT",
        robotsCheckedAt: NOW,
        robotsAllowed: false,
        health: "unsupported",
        errorCode: "robots_disallowed",
        consecutiveFailures: 2,
        nextScanAt: new Date("2027-01-01T00:00:00Z"),
      });
      const later = new Date("2026-12-02T10:00:00Z");
      must(await updateCompanyLink(s, companyId, "https://boards.eu.greenhouse.io/northwind", later));
      expect(await s.feedSource.getById(sourceId)).toMatchObject({
        etag: null,
        lastModified: null,
        robotsCheckedAt: null,
        robotsAllowed: null,
        health: "ok",
        errorCode: null,
        consecutiveFailures: 0,
      });
      expect((await s.feedSource.getById(sourceId))?.nextScanAt.toISOString()).toBe(later.toISOString());
      expect(await s.company.getById(companyId)).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "eu" });
    } finally {
      await close();
    }
  });

  it("refuses LinkedIn and a bad link, and answers not_found without a source", async () => {
    const { s, close } = await setup();
    try {
      const { companyId } = must(await trackCompany(s, { name: "Northwind", link: "https://northwind.example/careers" }, NOW, 100));
      expect(await updateCompanyLink(s, companyId, "https://linkedin.com/company/x", NOW)).toMatchObject({ ok: false, code: "login_walled" });
      expect(await updateCompanyLink(s, companyId, "nope", NOW)).toMatchObject({ ok: false, code: "invalid" });
      const bare = await s.company.insert({ name: "Bare", nameKey: "bare" });
      expect(await updateCompanyLink(s, bare.id, "https://bare.example/jobs", NOW)).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await close();
    }
  });
});

describe("canCheckNow", () => {
  it("is false within 10 minutes of the newest manual or first scan run and true after; scheduled runs do not count", async () => {
    const { s, close } = await setup();
    try {
      const { sourceId } = must(await trackCompany(s, { name: "Northwind", link: "https://boards.greenhouse.io/northwind" }, NOW, 100));
      expect(await canCheckNow(s, sourceId, NOW)).toBe(true);
      await s.scanRun.insert({ sourceId, trigger: "cron", startedAt: NOW, outcome: "ok" });
      expect(await canCheckNow(s, sourceId, NOW)).toBe(true);
      await s.scanRun.insert({ sourceId, trigger: "manual", startedAt: NOW, outcome: "ok" });
      expect(await canCheckNow(s, sourceId, new Date(NOW.getTime() + 9 * 60_000))).toBe(false);
      expect(await canCheckNow(s, sourceId, new Date(NOW.getTime() + 10 * 60_000))).toBe(true);
      await s.scanRun.insert({ sourceId, trigger: "first", startedAt: new Date(NOW.getTime() + 20 * 60_000), outcome: "ok" });
      expect(await canCheckNow(s, sourceId, new Date(NOW.getTime() + 25 * 60_000))).toBe(false);
    } finally {
      await close();
    }
  });
});

describe("recordAtsFound", () => {
  it("fills a company with no ats_kind or other and leaves greenhouse, ashby and lever alone", async () => {
    const { s, close } = await setup();
    try {
      const none = await s.company.insert({ name: "None", nameKey: "none" });
      const other = await s.company.insert({ name: "Other", nameKey: "other", atsKind: "other", careersUrl: "https://x.example/careers" });
      const lever = await s.company.insert({ name: "Lever Co", nameKey: "leverco", atsKind: "lever", atsOrg: "leverco" });
      const ref = { kind: "greenhouse", org: "northwind", region: "eu" } as const;
      for (const company of [none, other, lever]) await recordAtsFound(s, company.id, ref);
      expect(await s.company.getById(none.id)).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "eu" });
      expect(await s.company.getById(other.id)).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "eu" });
      expect(await s.company.getById(lever.id)).toMatchObject({ atsKind: "lever", atsOrg: "leverco", atsRegion: "us" });
    } finally {
      await close();
    }
  });
});

describe("trackCompany by name through an alias", () => {
  it("trackCompany by an alias name: with company Northwind holding alias 'Northwind Labs', tracking { name: 'Northwind Labs', link } tracks Northwind, inserts no company, and feed_source.company_id is Northwind's id", async () => {
    const { s, close } = await setup();
    try {
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "merge" });
      const { companyId, sourceId } = must(await trackCompany(s, { name: "Northwind Labs", link: "https://boards.greenhouse.io/northwind" }, NOW, 100));
      expect(companyId).toBe(nw.id);
      expect(await s.company.list()).toHaveLength(1);
      expect((await s.feedSource.getById(sourceId))?.companyId).toBe(nw.id);
      expect((await s.company.getById(nw.id))?.tracked).toBe(true);
    } finally {
      await close();
    }
  });

  it("trackCompany by a new name still inserts one company before the source", async () => {
    const { s, close } = await setup();
    try {
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "merge" });
      const { companyId } = must(await trackCompany(s, { name: "Contoso", link: "https://boards.greenhouse.io/contoso" }, NOW, 100));
      expect(companyId).not.toBe(nw.id);
      expect((await s.company.getById(companyId))?.nameKey).toBe("contoso");
      expect(await s.company.list()).toHaveLength(2);
    } finally {
      await close();
    }
  });
});
