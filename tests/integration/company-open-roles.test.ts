import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { createOpportunity } from "@/lib/pipeline/create";
import { loadOpenRoles } from "@/lib/companies/open-roles";
import { expectOk } from "../helpers/result";

const at = (day: string) => new Date(`2026-11-${day}T12:00:00.000Z`);

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `roles-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, s };
}

describe("loadOpenRoles", () => {
  it("open roles: feed items of the company in state new or seen with no gone_at, newest first_seen_at first", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const companyId = source.companyId!;
      const older = await seedFeedItem(s, source.id, { companyId, roleTitle: "Designer", firstSeenAt: at("01") });
      const newer = await seedFeedItem(s, source.id, { companyId, roleTitle: "Researcher", state: "seen", firstSeenAt: at("05"), location: "Remote" });
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Gone", firstSeenAt: at("06"), goneAt: at("07") });
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Dismissed", state: "dismissed", firstSeenAt: at("08") });
      const roles = await loadOpenRoles(s, companyId);
      expect(roles.open.map((r) => r.id)).toEqual([newer.id, older.id]);
      expect(roles.open[0]).toMatchObject({ roleTitle: "Researcher", location: "Remote", state: "seen", url: newer.url });
      expect(roles.tracked).toBe(true);
    } finally {
      await close();
    }
  });

  it("role history: every retained item newest first by first_seen_at, with goneAt, state and, for a saved item, its job slug; items with duplicate_of_id set are left out, as everywhere in Feed", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const companyId = source.companyId!;
      const company = (await s.company.getById(companyId))!;
      const created = expectOk(await createOpportunity(s, { companyName: company.name, roleTitle: "Designer" }, at("02")));
      const saved = await seedFeedItem(s, source.id, { companyId, roleTitle: "Designer", state: "saved", firstSeenAt: at("01"), opportunityId: created.id });
      const gone = await seedFeedItem(s, source.id, { companyId, roleTitle: "Gone", state: "expired", firstSeenAt: at("03"), goneAt: at("12") });
      const original = await seedFeedItem(s, source.id, { companyId, roleTitle: "Engineer", firstSeenAt: at("04") });
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Engineer copy", firstSeenAt: at("09"), duplicateOfId: original.id });
      const roles = await loadOpenRoles(s, companyId);
      expect(roles.history.map((r) => [r.id, r.state, r.jobSlug])).toEqual([
        [original.id, "new", null],
        [gone.id, "expired", null],
        [saved.id, "saved", created.slug],
      ]);
      expect(roles.history[1].goneAt?.toISOString()).toBe(at("12").toISOString());
      expect(roles.open.map((r) => r.id)).toEqual([original.id]);
    } finally {
      await close();
    }
  });

  it("an untracked company with no items returns open [] and history [] and tracked false", async () => {
    const { s, close } = await setup();
    try {
      const company = await s.company.insert({ name: "Contoso", nameKey: "contoso" });
      expect(await loadOpenRoles(s, company.id)).toEqual({ open: [], history: [], tracked: false });
    } finally {
      await close();
    }
  });

  it("another user's company returns nothing", async () => {
    const { db, s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      await seedFeedItem(s, source.id, { companyId: source.companyId! });
      const other = scoped(db, (await createTestUser(db, "roles-other@example.com")).id);
      expect(await loadOpenRoles(other, source.companyId!)).toEqual({ open: [], history: [], tracked: false });
    } finally {
      await close();
    }
  });
});
