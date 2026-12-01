import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { expectOk, expectFail } from "../helpers/result";
import { dedupeHash } from "@/lib/intake/dedupe";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { parsePack, type Pack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

function load(raw: unknown): Pack {
  const parsed = parsePack(raw);
  if (!parsed.ok) throw new Error("fixture invalid");
  return parsed.pack;
}

function craftPack(): Pack {
  const raw = structuredClone(validMinimal) as typeof validMinimal;
  raw.stages.portfolio_case = { label: "Craft review", column: "Craft", hidden: false };
  return load(raw);
}

afterEach(() => resetRegistry());

const NOW = new Date("2026-09-19T12:00:00.000Z");

describe("createOpportunity", () => {
  it("writes eventMeta next to the pack on the created event, and only the pack when absent", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "event-meta@example.com");
      const s = scoped(db, user.id);
      const withMeta = await createOpportunity(s, { companyName: "Acme", roleTitle: "Designer", eventMeta: { via: "feed", sourceKind: "company" } }, NOW);
      const without = await createOpportunity(s, { companyName: "Acme", roleTitle: "Writer" }, NOW);
      if (!withMeta.ok || !without.ok) throw new Error("create failed");
      expect((await s.event.listForOpportunity(withMeta.data.id))[0].meta).toEqual({ via: "feed", sourceKind: "company", pack: "product-design@1" });
      expect((await s.event.listForOpportunity(without.data.id))[0].meta).toEqual({ pack: "product-design@1" });
    } finally {
      await close();
    }
  });

  it("creates seven default stages with Saved current and writes one created event", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner@example.com");
      const s = scoped(db, user.id);
      const created = expectOk(
        await createOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );

      const stages = await s.stage.listForOpportunity(created.id);
      expect(stages.map((st) => st.kind)).toEqual([
        "saved",
        "applied",
        "recruiter_screen",
        "hiring_manager",
        "portfolio_case",
        "panel_final",
        "offer",
      ]);
      expect(stages.map((st) => st.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);

      const opportunity = await s.opportunity.getById(created.id);
      const savedStage = stages.find((st) => st.kind === "saved")!;
      expect(opportunity?.currentStageId).toBe(savedStage.id);
      expect(savedStage.enteredAt).toEqual(NOW);

      const events = await s.event.listForOpportunity(created.id);
      expect(events).toHaveLength(1);
      expect(events[0].kind).toBe("created");
      expect(events[0].meta).toEqual({ pack: "product-design@1" });
    } finally {
      await close();
    }
  });

  it("gives the second job with the same company and role a unique slug", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner2@example.com");
      const s = scoped(db, user.id);
      const first = expectOk(
        await createOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );
      await s.opportunity.update(first.id, { status: "closed", closedReason: "withdrawn", closedAt: NOW });
      const second = expectOk(
        await createOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );
      expect(second.slug).not.toBe(first.slug);
      expect(second.slug.startsWith(first.slug)).toBe(true);
    } finally {
      await close();
    }
  });

  it("rejects a duplicate company and role while the first is still active", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner3@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW);
      const second = await createOpportunity(
        s,
        { companyName: "Acme Robotics", roleTitle: "Product Designer" },
        NOW,
      );
      expectFail(second, "duplicate");
    } finally {
      await close();
    }
  });

  it("allows a repeat application once the first is closed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner4@example.com");
      const s = scoped(db, user.id);
      const first = expectOk(
        await createOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );
      await s.opportunity.update(first.id, { status: "closed", closedReason: "rejected", closedAt: NOW });
      const second = await createOpportunity(
        s,
        { companyName: "Acme Robotics", roleTitle: "Product Designer" },
        NOW,
      );
      expect(second.ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("rejects invalid input", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner5@example.com");
      const s = scoped(db, user.id);
      expectFail(await createOpportunity(s, { companyName: "  ", roleTitle: "Designer" }, NOW), "invalid");
      expectFail(
        await createOpportunity(
          s,
          { companyName: "Acme", roleTitle: "Designer", compMin: 200000, compMax: 100000 },
          NOW,
        ),
        "invalid",
      );
      expectFail(
        await createOpportunity(
          s,
          { companyName: "Acme", roleTitle: "Designer", sourceUrl: "ftp://acme.example" },
          NOW,
        ),
        "invalid",
      );
    } finally {
      await close();
    }
  });

  // comp_min/comp_max are Postgres `integer` columns (max 2,147,483,647).
  // 3,000,000,000 is a valid JS safe integer, so without a matching Zod
  // bound this reached the insert and Postgres itself threw - this proves
  // it now comes back as an ordinary `invalid` result instead.
  it("rejects a pay figure above Postgres's integer maximum without throwing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "owner-overflow@example.com");
      const s = scoped(db, user.id);
      expectFail(
        await createOpportunity(s, { companyName: "Acme", roleTitle: "Designer", compMax: 3_000_000_000 }, NOW),
        "invalid",
      );
    } finally {
      await close();
    }
  });

  it("keeps two users' companies and opportunities from colliding", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice@example.com");
      const bob = await createTestUser(db, "bob@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      const aliceCreated = expectOk(
        await createOpportunity(a, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );
      expect(await b.opportunity.getBySlug(aliceCreated.slug)).toBeNull();
      const bobCreated = expectOk(
        await createOpportunity(b, { companyName: "Acme Robotics", roleTitle: "Product Designer" }, NOW),
      );
      expect(bobCreated.id).not.toBe(aliceCreated.id);
    } finally {
      await close();
    }
  });

  it("flags a job with the same company, role and location as a duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash1@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Rotterdam" }, NOW);
      const second = await createOpportunity(
        s,
        { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Rotterdam" },
        NOW,
      );
      expectFail(second, "duplicate");
    } finally {
      await close();
    }
  });

  it("does not flag a different location as a duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash2@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Rotterdam" }, NOW);
      const second = await createOpportunity(
        s,
        { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Berlin" },
        NOW,
      );
      expect(second.ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("flags punctuation-only role differences as a duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash3@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "UX/UI Designer" }, NOW);
      const second = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "UX UI Designer" }, NOW);
      expectFail(second, "duplicate");
    } finally {
      await close();
    }
  });

  it("never flags a closed job as a duplicate", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash4@example.com");
      const s = scoped(db, user.id);
      const first = expectOk(
        await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, NOW),
      );
      await s.opportunity.update(first.id, { status: "closed", closedReason: "withdrawn", closedAt: NOW });
      const second = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, NOW);
      expect(second.ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("creates anyway when allowDuplicate is true, even though an active duplicate exists", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash5@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, NOW);
      const second = await createOpportunity(
        s,
        { companyName: "Northwind Traders", roleTitle: "Product Designer" },
        NOW,
        { allowDuplicate: true },
      );
      expect(second.ok).toBe(true);
    } finally {
      await close();
    }
  });

  it("stores a dedupeHash equal to dedupeHash of the saved company, role and location", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hash6@example.com");
      const s = scoped(db, user.id);
      const created = expectOk(
        await createOpportunity(s, { companyName: "Northwind Traders, Inc.", roleTitle: "Product Designer", location: "Rotterdam" }, NOW),
      );
      const opportunity = await s.opportunity.getById(created.id);
      expect(opportunity?.dedupeHash).toBe(
        dedupeHash({ companyName: "Northwind Traders, Inc.", roleTitle: "Product Designer", location: "Rotterdam" }),
      );
    } finally {
      await close();
    }
  });

  it("stores needsReview when it is passed, and defaults it to false", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "review1@example.com");
      const s = scoped(db, user.id);
      const flagged = expectOk(
        await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer", needsReview: true }, NOW),
      );
      expect((await s.opportunity.getById(flagged.id))?.needsReview).toBe(true);
      const plain = expectOk(
        await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Design Lead" }, NOW),
      );
      expect((await s.opportunity.getById(plain.id))?.needsReview).toBe(false);
    } finally {
      await close();
    }
  });

  it("sets ats_kind and ats_org on a newly created company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats1@example.com");
      const s = scoped(db, user.id);
      const created = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Product Designer", ats: { kind: "greenhouse", org: "northwindtraders", region: "us" } },
          NOW,
        ),
      );
      const opportunity = await s.opportunity.getById(created.id);
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwindtraders" });
    } finally {
      await close();
    }
  });

  it("writes ats_region on a new company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats-eu@example.com");
      const s = scoped(db, user.id);
      const created = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Product Designer", ats: { kind: "greenhouse", org: "northwindtraders", region: "eu" } },
          NOW,
        ),
      );
      const opportunity = await s.opportunity.getById(created.id);
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ atsKind: "greenhouse", atsRegion: "eu" });
    } finally {
      await close();
    }
  });

  it("fills ats_region when an existing company has no ats_kind yet", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats-eu2@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, NOW);
      const second = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Design Lead", ats: { kind: "lever", org: "northwind", region: "eu" } },
          NOW,
        ),
      );
      const company = await s.company.getById((await s.opportunity.getById(second.id))!.companyId);
      expect(company).toMatchObject({ atsKind: "lever", atsRegion: "eu" });
    } finally {
      await close();
    }
  });

  it("never overwrites an existing ats_kind, org or region", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats-eu3@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(
        s,
        { companyName: "Northwind Traders", roleTitle: "Product Designer", ats: { kind: "lever", org: "northwind", region: "us" } },
        NOW,
      );
      const second = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Design Lead", ats: { kind: "greenhouse", org: "northwindtraders", region: "eu" } },
          NOW,
        ),
      );
      const company = await s.company.getById((await s.opportunity.getById(second.id))!.companyId);
      expect(company).toMatchObject({ atsKind: "lever", atsOrg: "northwind", atsRegion: "us" });
    } finally {
      await close();
    }
  });

  it("sets ats_kind and ats_org on an existing company that has no ats_kind yet", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats2@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" }, NOW);
      const second = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Design Lead", ats: { kind: "lever", org: "northwind-traders", region: "us" } },
          NOW,
        ),
      );
      const opportunity = await s.opportunity.getById(second.id);
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ atsKind: "lever", atsOrg: "northwind-traders" });
    } finally {
      await close();
    }
  });

  it("leaves ats_kind and ats_org untouched on a company that already has one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "ats3@example.com");
      const s = scoped(db, user.id);
      await createOpportunity(
        s,
        { companyName: "Northwind Traders", roleTitle: "Product Designer", ats: { kind: "greenhouse", org: "northwindtraders", region: "us" } },
        NOW,
      );
      const second = expectOk(
        await createOpportunity(
          s,
          { companyName: "Northwind Traders", roleTitle: "Design Lead", ats: { kind: "lever", org: "northwind-traders", region: "us" } },
          NOW,
        ),
      );
      const opportunity = await s.opportunity.getById(second.id);
      const company = await s.company.getById(opportunity!.companyId);
      expect(company).toMatchObject({ atsKind: "greenhouse", atsOrg: "northwindtraders" });
    } finally {
      await close();
    }
  });

  it("a new job gets one stage per visible kind labeled from the active pack", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "craft@example.com");
      const s = scoped(db, user.id);
      withRegistry([craftPack()]);
      await s.profile.setPack("valid-minimal", 1);
      const created = expectOk(await createOpportunity(s, { companyName: "Acme", roleTitle: "Designer" }, NOW));
      const stages = await s.stage.listForOpportunity(created.id);
      expect(stages).toHaveLength(7);
      expect(stages.find((st) => st.kind === "portfolio_case")!.label).toBe("Craft review");
    } finally {
      await close();
    }
  });

  it("a hidden kind gets no stage in the default template", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "hidden@example.com");
      const s = scoped(db, user.id);
      withRegistry([load(hiddenKind)]);
      await s.profile.setPack("hidden-kind", 1);
      const created = expectOk(await createOpportunity(s, { companyName: "Acme", roleTitle: "Designer" }, NOW));
      const stages = await s.stage.listForOpportunity(created.id);
      expect(stages.map((st) => st.kind)).toEqual([
        "saved",
        "applied",
        "recruiter_screen",
        "hiring_manager",
        "panel_final",
        "offer",
      ]);
    } finally {
      await close();
    }
  });

  it("after setPack to the fixture, new jobs use the new label and older stages keep theirs", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "switch@example.com");
      const s = scoped(db, user.id);
      withRegistry([craftPack()]);
      const older = expectOk(await createOpportunity(s, { companyName: "Acme", roleTitle: "Designer" }, NOW));
      await s.profile.setPack("valid-minimal", 1);
      const newer = expectOk(await createOpportunity(s, { companyName: "Northwind", roleTitle: "Designer" }, NOW));
      const label = async (id: string) =>
        (await s.stage.listForOpportunity(id)).find((st) => st.kind === "portfolio_case")!.label;
      expect(await label(older.id)).toBe("Portfolio review");
      expect(await label(newer.id)).toBe("Craft review");
    } finally {
      await close();
    }
  });
});

describe("createOpportunity through an alias", () => {
  it("createOpportunity for 'Northwind Labs' after the company was renamed from that name lands on the renamed company and creates no second company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "alias-create@example.com")).id);
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Product Designer" }, NOW));
      expect((await s.opportunity.getById(created.id))?.companyId).toBe(nw.id);
      expect((await s.company.list()).map((c) => c.id)).toEqual([nw.id]);
      expect(created.slug.startsWith("northwind-")).toBe(true);
    } finally {
      await close();
    }
  });

  it("createOpportunity creates a company only when neither table matches", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "alias-none@example.com")).id);
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      const created = expectOk(await createOpportunity(s, { companyName: "Contoso", roleTitle: "Product Designer" }, NOW));
      const companies = await s.company.list();
      expect(companies.map((c) => c.name).sort()).toEqual(["Contoso", "Northwind"]);
      expect((await s.opportunity.getById(created.id))?.companyId).not.toBe(nw.id);
    } finally {
      await close();
    }
  });

  it("duplicate check through an alias: an active 'Product Designer' at Northwind and a new add for 'Northwind Labs' / 'Product Designer' returns duplicate, and the stored dedupe_hash uses the resolved name", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "alias-dup@example.com")).id);
      const first = expectOk(await createOpportunity(s, { companyName: "Northwind", roleTitle: "Product Designer" }, NOW));
      const nw = (await s.company.list())[0];
      await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      expectFail(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Product Designer" }, NOW), "duplicate");
      const second = expectOk(
        await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Product Designer" }, NOW, { allowDuplicate: true }),
      );
      const row = await s.opportunity.getById(second.id);
      expect(row?.dedupeHash).toBe(dedupeHash({ companyName: "Northwind", roleTitle: "Product Designer" }));
      expect(row?.dedupeHash).toBe((await s.opportunity.getById(first.id))?.dedupeHash);
    } finally {
      await close();
    }
  });
});
