import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import fs from "node:fs";
import { scoped } from "@/lib/db/scoped";
import path from "node:path";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";

describe("migrations", () => {
  it("apply cleanly on PGlite and create every expected table", async () => {
    const { db, close } = await makeTestDb();
    try {
      await expect(db.select().from(schema.user)).resolves.toEqual([]);
      await expect(db.select().from(schema.session)).resolves.toEqual([]);
      await expect(db.select().from(schema.account)).resolves.toEqual([]);
      await expect(db.select().from(schema.verification)).resolves.toEqual([]);
      await expect(db.select().from(schema.profile)).resolves.toEqual([]);
      await expect(db.select().from(schema.rateLimit)).resolves.toEqual([]);
    } finally {
      await close();
    }
  });

  it("creates a test user through the shared helper", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "reviewer@example.com");
      expect(user.email).toBe("reviewer@example.com");
    } finally {
      await close();
    }
  });

  it("creates the debrief, debrief_suggestion and asked_question tables", async () => {
    const { client, close } = await makeTestDb();
    try {
      const { rows } = await client.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name IN ('debrief', 'debrief_suggestion', 'asked_question')
         ORDER BY table_name`,
      );
      expect(rows.map((r) => r.table_name)).toEqual(["asked_question", "debrief", "debrief_suggestion"]);
    } finally {
      await close();
    }
  });

  it("stores every timestamp column with time zone", async () => {
    // node-postgres and Postgres both silently drop the UTC offset from a
    // "timestamp without time zone" column, so every timestamp in this
    // schema must carry a time zone. Queried through the same PGlite
    // database the other tests in this file migrate, not the schema
    // source, so this fails if a future column forgets withTimezone even
    // though the TypeScript source looks fine.
    const { client, close } = await makeTestDb();
    try {
      const { rows } = await client.query<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'`,
      );
      expect(rows).toEqual([]);
    } finally {
      await close();
    }
  });

  it("artifact.source_body_md is nullable text and profile.documents defaults to {}", async () => {
    const { db, client, close } = await makeTestDb();
    try {
      const { rows } = await client.query<{ is_nullable: string; data_type: string }>(
        `SELECT is_nullable, data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'artifact' AND column_name = 'source_body_md'`,
      );
      expect(rows).toEqual([{ is_nullable: "YES", data_type: "text" }]);
      const user = await createTestUser(db, "documents-default@example.com");
      const [row] = await db.insert(schema.profile).values({ userId: user.id }).returning();
      expect(row.documents).toEqual({});
    } finally {
      await close();
    }
  });
  describe("profile pack columns", () => {
    async function insertWith(values: Record<string, unknown>) {
      const { db, close } = await makeTestDb();
      try {
        const user = await createTestUser(db, `pack-${Math.random().toString(36).slice(2)}@example.com`);
        const [row] = await db
          .insert(schema.profile)
          .values({ userId: user.id, ...values })
          .returning();
        return row;
      } finally {
        await close();
      }
    }

    it("gives a new profile row pack_id 'product-design' and pack_version 1", async () => {
      const row = await insertWith({});
      expect(row.packId).toBe("product-design");
      expect(row.packVersion).toBe(1);
    });

    it.each(["Bad_Id", "ab", "a--b", "-ab", "a".repeat(41)])(
      "rejects pack id %s (profile_pack_id_format)",
      async (packId) => {
        await expect(insertWith({ packId })).rejects.toThrow();
      },
    );

    it.each(["sales", "data", "a".repeat(40)])("accepts pack id %s", async (packId) => {
      const row = await insertWith({ packId });
      expect(row.packId).toBe(packId);
    });

    it("rejects pack_version 0 (profile_pack_version_min)", async () => {
      await expect(insertWith({ packVersion: 0 })).rejects.toThrow();
    });
  });

  describe("hosted accounts migration", () => {
    it("adds the profile columns, the unique email_key and deletion_job", async () => {
      const { db, client, close } = await makeTestDb();
      try {
        const { rows } = await client.query<{ column_name: string; data_type: string; is_nullable: string }>(
          `SELECT column_name, data_type, is_nullable FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'profile'
             AND column_name IN ('email_key', 'terms_version', 'terms_accepted_at', 'last_seen_on')
           ORDER BY column_name`,
        );
        expect(rows).toEqual([
          { column_name: "email_key", data_type: "text", is_nullable: "YES" },
          { column_name: "last_seen_on", data_type: "date", is_nullable: "YES" },
          { column_name: "terms_accepted_at", data_type: "timestamp with time zone", is_nullable: "YES" },
          { column_name: "terms_version", data_type: "text", is_nullable: "YES" },
        ]);
        const unique = await client.query<{ conname: string }>(
          `SELECT conname FROM pg_constraint WHERE conname = 'profile_email_key_unique'`,
        );
        expect(unique.rows).toHaveLength(1);
        await expect(
          db.insert(schema.deletionJob).values({ userHash: "a".repeat(16), status: "bogus" }),
        ).rejects.toThrow();
        await db.insert(schema.deletionJob).values({ userHash: "a".repeat(16), status: "pending" });
      } finally {
        await close();
      }
    });
  });

  it("profile.onboarded_at is nullable timestamptz and the migration backfills existing rows", async () => {
    const { client, close } = await makeTestDb();
    try {
      const { rows } = await client.query<{ is_nullable: string; data_type: string }>(
        `SELECT is_nullable, data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'profile' AND column_name = 'onboarded_at'`,
      );
      expect(rows).toEqual([{ is_nullable: "YES", data_type: "timestamp with time zone" }]);
    } finally {
      await close();
    }
    const dir = path.resolve(__dirname, "../../lib/db/migrations");
    const file = fs.readdirSync(dir).find((f) => fs.readFileSync(path.join(dir, f), "utf8").includes('ADD COLUMN "onboarded_at"'));
    expect(file).toBeDefined();
    const sql = fs.readFileSync(path.join(dir, file!), "utf8");
    expect(sql.indexOf('UPDATE "profile" SET "onboarded_at"')).toBeGreaterThan(
      sql.indexOf('ADD COLUMN "onboarded_at"'),
    );
  });

  it("generation rejects an unknown task, status or runner", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "gen-check@example.com");
      const base = { userId: user.id, task: "fit_brief", status: "running", runner: "app" };
      await expect(db.insert(schema.generation).values({ ...base, task: "bogus" } as never)).rejects.toThrow();
      await expect(db.insert(schema.generation).values({ ...base, status: "bogus" } as never)).rejects.toThrow();
      await expect(db.insert(schema.generation).values({ ...base, runner: "x" } as never)).rejects.toThrow();
      const [ok] = await db.insert(schema.generation).values(base as never).returning();
      expect(ok.credits).toBe(0);
      expect(ok.warnings).toEqual([]);
      expect(ok.inputs).toEqual({});
    } finally {
      await close();
    }
  });

  it("the event check accepts every entry of EVENT_KINDS, including company_merged and debrief_applied, and rejects 'bogus'", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { EVENT_KINDS } = await import("@/lib/pipeline/values");
      expect(EVENT_KINDS).toContain("company_merged");
      expect(EVENT_KINDS).toContain("debrief_applied");
      expect(EVENT_KINDS[EVENT_KINDS.length - 1]).toBe("debrief_applied");
      const user = await createTestUser(db, "all-kinds@example.com");
      const s = scoped(db, user.id);
      const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      const opp = await s.opportunity.insert({ companyId: company.id, slug: "nw-all-kinds", roleTitle: "Designer" });
      for (const kind of EVENT_KINDS) {
        const row = await s.event.insert({ opportunityId: opp.id, kind });
        expect(row.kind).toBe(kind);
      }
      await expect(s.event.insert({ opportunityId: opp.id, kind: "bogus" as never })).rejects.toThrow();
    } finally {
      await close();
    }
  });

  it("the event kind check accepts artifact_generated and research_acknowledged and refuses others", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "kinds@example.com");
      const s = scoped(db, user.id);
      const company = await s.company.insert({ name: "Northwind Traders", nameKey: "northwindtraders" });
      const opp = await s.opportunity.insert({ companyId: company.id, slug: "nw-designer", roleTitle: "Designer" });
      for (const kind of ["artifact_generated", "research_acknowledged"] as const) {
        const row = await s.event.insert({ opportunityId: opp.id, kind });
        expect(row.kind).toBe(kind);
      }
      await expect(s.event.insert({ opportunityId: opp.id, kind: "bogus" as never })).rejects.toThrow();
    } finally {
      await close();
    }
  });

  describe("credits migration", () => {
    async function seedUser(db: import("@/lib/db/client").Db, email: string) {
      return (await createTestUser(db, email)).id;
    }
    const period = { periodStart: new Date("2026-11-01T00:00:00Z"), periodEnd: new Date("2026-11-15T00:00:00Z") };

    it("credit_account refuses a negative allowance or bonus", async () => {
      const { db, close } = await makeTestDb();
      try {
        const userId = await seedUser(db, "cm1@example.com");
        await expect(db.insert(schema.creditAccount).values({ userId, allowance: -1, ...period })).rejects.toThrow();
        await expect(db.insert(schema.creditAccount).values({ userId, bonus: -1, ...period })).rejects.toThrow();
        await db.insert(schema.creditAccount).values({ userId, allowance: 0, ...period });
      } finally {
        await close();
      }
    });

    it("credit_ledger refuses a zero delta and a repeated (user, ref); null refs repeat", async () => {
      const { db, close } = await makeTestDb();
      try {
        const userId = await seedUser(db, "cm2@example.com");
        const base = { userId, kind: "grant", bucket: "allowance", periodId: crypto.randomUUID(), balanceAfter: 1 } as const;
        await expect(db.insert(schema.creditLedger).values({ ...base, delta: 0 })).rejects.toThrow();
        await db.insert(schema.creditLedger).values({ ...base, delta: 1, ref: "r1" });
        await expect(db.insert(schema.creditLedger).values({ ...base, delta: 1, ref: "r1" })).rejects.toThrow();
        await db.insert(schema.creditLedger).values({ ...base, delta: 1 });
        await db.insert(schema.creditLedger).values({ ...base, delta: 1 });
        const other = await seedUser(db, "cm2b@example.com");
        await db.insert(schema.creditLedger).values({ ...base, userId: other, delta: 1, ref: "r1" });
        await expect(db.insert(schema.creditLedger).values({ ...base, delta: 1, kind: "bogus" } as never)).rejects.toThrow();
      } finally {
        await close();
      }
    });

    it("subscription refuses an unknown plan and a repeated customer id; usage_day.day is the key", async () => {
      const { db, close } = await makeTestDb();
      try {
        const u1 = await seedUser(db, "cm3@example.com");
        const u2 = await seedUser(db, "cm3b@example.com");
        await expect(
          db.insert(schema.subscription).values({ userId: u1, provider: "fake", plan: "gold", status: "none" } as never),
        ).rejects.toThrow();
        await db.insert(schema.subscription).values({ userId: u1, provider: "fake", plan: "free", status: "none", customerId: "cus_1" });
        await expect(
          db.insert(schema.subscription).values({ userId: u2, provider: "fake", plan: "free", status: "none", customerId: "cus_1" }),
        ).rejects.toThrow();
        await db.insert(schema.usageDay).values({ day: "2026-11-10", credits: 5 });
        await expect(db.insert(schema.usageDay).values({ day: "2026-11-10", credits: 1 })).rejects.toThrow();
      } finally {
        await close();
      }
    });
  });

  describe("billing event migration", () => {
    it("billing_event is unique on provider and event id and refuses an unknown outcome", async () => {
      const { db, close } = await makeTestDb();
      try {
        const base = { provider: "fake", eventId: "evt_1", type: "invoice_paid", providerCreatedAt: new Date("2026-11-22T10:00:00Z"), outcome: "applied" as const };
        await db.insert(schema.billingEvent).values(base);
        await expect(db.insert(schema.billingEvent).values(base)).rejects.toThrow();
        await db.insert(schema.billingEvent).values({ ...base, provider: "stripe" });
        await expect(db.insert(schema.billingEvent).values({ ...base, eventId: "evt_2", outcome: "bogus" } as never)).rejects.toThrow();
      } finally {
        await close();
      }
    });
  });
  describe("refresh columns migration", () => {
    it("refresh_requested_at and refresh_note are nullable; a 501 character note violates artifact_refresh_note_check and a 500 character note passes", async () => {
      const { db, client, close } = await makeTestDb();
      try {
        const cols = await client.query<{ column_name: string; is_nullable: string }>(
          "select column_name, is_nullable from information_schema.columns where table_name = 'artifact' and column_name in ('refresh_requested_at', 'refresh_note')",
        );
        expect(cols.rows.map((c) => c.column_name).sort()).toEqual(["refresh_note", "refresh_requested_at"]);
        expect(cols.rows.every((c) => c.is_nullable === "YES")).toBe(true);

        const user = await createTestUser(db, "rcm1@example.com");
        const s = scoped(db, user.id);
        const { createOpportunity } = await import("@/lib/pipeline/create");
        const { upsertArtifacts } = await import("@/lib/artifacts/upsert");
        const created = await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" });
        if (!created.ok) throw new Error("setup failed");
        await upsertArtifacts(
          s,
          created.data.id,
          [{ key: "research", kind: "research", title: "Research", scope: "opportunity", stage: null, bodyMd: "# R" }],
          { origin: "pushed" },
        );
        const row = (await s.artifact.getLatest({ opportunityId: created.data.id }, "research"))!;
        await expect(
          db.update(schema.artifact).set({ refreshNote: "x".repeat(501) }).where(eq(schema.artifact.id, row.id)),
        ).rejects.toThrow();
        await db.update(schema.artifact).set({ refreshNote: "x".repeat(500) }).where(eq(schema.artifact.id, row.id));
      } finally {
        await close();
      }
    });
  });
});
