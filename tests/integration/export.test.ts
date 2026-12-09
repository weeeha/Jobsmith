import { startTrial } from "@/lib/billing/state";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { makeTestDb, createTestUser, seedOneOfEach } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { EMPTY_ME } from "@/lib/me/doc";
import { collectExport, exportFileName } from "@/lib/export/collect";
import { seedOpportunity } from "../helpers/opportunity-fixture";

const NOW = new Date("2026-10-16T09:00:00.000Z");
const ACCOUNT = { email: "export-alice@example.com", name: "Alice", createdAt: new Date("2026-09-20T10:00:00.000Z") };

describe("collectExport", () => {
  it("holds every kind of row the user owns, with all document versions", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      const ids = await seedOneOfEach(s);
      await s.artifact.insert({
        opportunityId: ids.opportunityId, companyId: null, stageId: null, key: "cv", version: 2, kind: "cv",
        title: "CV", bodyMd: "# CV v2", contentHash: "seed-hash-2", sourceHash: "seed-hash-2", origin: "pushed",
      });
      await s.profile.upsert({ headline: "Designer", resumeMd: "# Resume", timezone: "Europe/Berlin", searchStartedOn: "2026-09-01" });
      await s.profile.setMeKeys({ name: "Alice", about: "Designer." });

      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.format).toBe("jobsmith-export");
      expect(doc.exportedAt).toBe("2026-10-16T09:00:00.000Z");
      expect(doc.account.email).toBe(ACCOUNT.email);
      expect(doc.profile?.headline).toBe("Designer");
      expect(doc.profile?.searchStartedOn).toBe("2026-09-01");
      expect(doc.profile?.me).toEqual({ ...EMPTY_ME, name: "Alice", about: "Designer." });
      expect(doc.profile?.preferences.scoreThreshold).toBe(70);
      expect(doc.companies.map((c) => c.id)).toEqual([ids.companyId]);
      expect(doc.opportunities.map((o) => o.id)).toEqual([ids.opportunityId]);
      expect(doc.stages.map((st) => st.id)).toEqual([ids.stageId]);
      expect(doc.people.map((p) => p.id)).toEqual([ids.personId]);
      expect(doc.opportunityPeople.map((l) => l.id)).toEqual([ids.linkId]);
      expect(doc.events.map((e) => e.id)).toEqual([ids.eventId]);
      expect(doc.artifacts.map((a) => a.version)).toEqual([1, 2]);
      expect(doc.apiTokens).toEqual([
        expect.objectContaining({ name: "Laptop", prefix: "jsm_AAAA", lastUsedAt: null, revokedAt: null }),
      ]);
    } finally {
      await close();
    }
  });

  it("never holds another user's rows or any secret field", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const bob = await createTestUser(db, "export-bob@example.com");
      await seedOneOfEach(scoped(db, alice.id));
      const bobIds = await seedOneOfEach(scoped(db, bob.id));

      const doc = await collectExport(scoped(db, alice.id), ACCOUNT, NOW);
      const json = JSON.stringify(doc);
      for (const id of Object.values(bobIds)) expect(json).not.toContain(id);
      expect(json).not.toContain(bob.id);
      expect(json).not.toContain(alice.id);
      for (const secret of ["tokenHash", "token_hash", "rateCount", "rateWindowStart", "password"]) {
        expect(json).not.toContain(secret);
      }
    } finally {
      await close();
    }
  });

  it("holds the six new row kinds with every column and no user id", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      const ids = await seedOneOfEach(s);

      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.prepQuestions.map((r) => r.id)).toEqual([ids.prepQuestionId]);
      expect(doc.prepMarks.map((r) => r.id)).toEqual([ids.prepMarkId]);
      expect(doc.libraryItems.map((r) => r.id)).toEqual([ids.libraryItemId]);
      expect(doc.prepSessions.map((r) => r.id)).toEqual([ids.prepSessionId]);
      expect(doc.assets.map((r) => r.id)).toEqual([ids.assetId]);
      expect(doc.ttsSegments.map((r) => r.id)).toEqual([ids.ttsSegmentId]);

      const columns = (table: Parameters<typeof getTableColumns>[0]) =>
        Object.keys(getTableColumns(table)).filter((k) => k !== "userId").sort();
      expect(Object.keys(doc.prepQuestions[0]).sort()).toEqual(columns(schema.prepQuestion));
      expect(Object.keys(doc.prepMarks[0]).sort()).toEqual(columns(schema.prepMark));
      expect(Object.keys(doc.libraryItems[0]).sort()).toEqual(columns(schema.libraryItem));
      expect(Object.keys(doc.prepSessions[0]).sort()).toEqual(columns(schema.prepSession));
      expect(Object.keys(doc.assets[0]).sort()).toEqual(columns(schema.asset));
      expect(Object.keys(doc.ttsSegments[0]).sort()).toEqual(columns(schema.ttsSegment));
      for (const rows of [doc.prepQuestions, doc.prepMarks, doc.libraryItems, doc.prepSessions, doc.assets, doc.ttsSegments]) {
        expect(JSON.stringify(rows)).not.toContain(alice.id);
        expect("userId" in rows[0]).toBe(false);
      }
      expect(doc.messages.map((r) => r.id)).toEqual([ids.messageId]);
      expect(Object.keys(doc.messages[0]).sort()).toEqual(columns(schema.message));
      expect(JSON.stringify(doc.messages)).not.toContain(alice.id);
      // 3 once the credit tables joined the export, 4 once company aliases did
      // (Milestone 24), 5 once messages did (Communications tab).
      expect(doc.version).toBe(8);
    } finally {
      await close();
    }
  });

  it("assets are metadata only: no bytes, no base64, no storage payload", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      await seedOneOfEach(s);

      const doc = await collectExport(s, ACCOUNT, NOW);
      // The columns are a size count, a hash and a storage key: no column holds content.
      expect(Object.keys(doc.assets[0]).sort()).toEqual(
        ["bytes", "contentType", "createdAt", "durationMs", "id", "kind", "opportunityId", "sha256", "storageKey", "updatedAt"],
      );
      expect(typeof doc.assets[0].bytes).toBe("number");
      for (const value of Object.values(doc.assets[0])) {
        if (typeof value === "string") expect(value.length).toBeLessThan(200);
        expect(Buffer.isBuffer(value) || value instanceof Uint8Array).toBe(false);
      }
      expect(JSON.stringify(doc.assets)).not.toMatch(/base64|data:audio/i);
    } finally {
      await close();
    }
  });

  it("never holds another user's prep rows, marks, items, sessions, assets or segments", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const bob = await createTestUser(db, "export-bob@example.com");
      const aliceIds = await seedOneOfEach(scoped(db, alice.id));
      const bobIds = await seedOneOfEach(scoped(db, bob.id));

      const doc = await collectExport(scoped(db, alice.id), ACCOUNT, NOW);
      expect(doc.prepQuestions.map((r) => r.id)).toEqual([aliceIds.prepQuestionId]);
      expect(doc.prepMarks.map((r) => r.id)).toEqual([aliceIds.prepMarkId]);
      expect(doc.libraryItems.map((r) => r.id)).toEqual([aliceIds.libraryItemId]);
      expect(doc.prepSessions.map((r) => r.id)).toEqual([aliceIds.prepSessionId]);
      expect(doc.assets.map((r) => r.id)).toEqual([aliceIds.assetId]);
      expect(doc.ttsSegments.map((r) => r.id)).toEqual([aliceIds.ttsSegmentId]);
      const json = JSON.stringify([doc.prepQuestions, doc.prepMarks, doc.libraryItems, doc.prepSessions, doc.assets, doc.ttsSegments]);
      for (const id of [bobIds.prepQuestionId, bobIds.prepMarkId, bobIds.libraryItemId, bobIds.prepSessionId, bobIds.assetId, bobIds.ttsSegmentId]) {
        expect(json).not.toContain(id);
      }
      expect(json).not.toContain(bob.id);
    } finally {
      await close();
    }
  });

  it("names the file after the export date", () => {
    expect(exportFileName(NOW)).toBe("jobsmith-export-2026-10-16.json");
  });

  it("export profile.pack is { id: 'product-design', version: 1 } for a default account", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "pack-default@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({});
      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.profile?.pack).toEqual({ id: "product-design", version: 1 });
    } finally {
      await close();
    }
  });

  it("carries the stored pack id and version, even when the pack is not installed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "pack-stored@example.com");
      const s = scoped(db, user.id);
      await s.profile.setPack("sales-team", 3);
      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.profile?.pack).toEqual({ id: "sales-team", version: 3 });
    } finally {
      await close();
    }
  });

  it("holds the user's speak checks, and none of another user's", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "speak-export-a@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "speak-export-b@example.com")).id);
      await a.speakCheck.set("word:0123456789abcdef", true, NOW);
      await b.speakCheck.set("fix:fedcba9876543210", true, NOW);
      const doc = await collectExport(a, ACCOUNT, NOW);
      expect(doc.version).toBe(8);
      expect(doc.speakChecks).toEqual([{ itemKey: "word:0123456789abcdef", checkedAt: NOW }]);
    } finally {
      await close();
    }
  });

  it("keeps a missing profile as null", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "pack-none@example.com");
      const doc = await collectExport(scoped(db, user.id), ACCOUNT, NOW);
      expect(doc.profile).toBeNull();
    } finally {
      await close();
    }
  });

  describe("subscription, ledger and generation metadata", () => {
    it("holds the plan without provider ids, the ledger without a user id and runs without text", async () => {
      const { db, close } = await makeTestDb();
      try {
        const user = await createTestUser(db, "export-credits@example.com");
        const s = scoped(db, user.id);
        await startTrial(db, user.id, new Date("2026-11-01T10:00:00Z"));
        await s.subscription.update({ customerId: "cus_123", subscriptionId: "sub_456" });
        await s.generation.insert({
          task: "fit_brief",
          status: "done",
          credits: 4,
          modelId: "fake-writer",
          inputs: { note: "private note text" },
          output: { text: "stored draft text" },
          warnings: [{ code: "letter_too_long", detail: "x" }],
        });
        const doc = await collectExport(s, { email: "export-credits@example.com", name: "E", createdAt: new Date() }, new Date());
        expect(doc.subscription).toMatchObject({ plan: "trial", status: "trialing", cancelAtPeriodEnd: false });
        expect(Object.keys(doc.subscription!)).not.toContain("customerId");
        expect(JSON.stringify(doc.subscription)).not.toMatch(/cus_123|sub_456/);
        expect(doc.creditLedger).toHaveLength(1);
        expect("userId" in doc.creditLedger[0]).toBe(false);
        expect(doc.creditLedger[0]).toMatchObject({ kind: "grant", delta: 100, balanceAfter: 100 });
        expect(doc.generations).toHaveLength(1);
        expect(Object.keys(doc.generations[0])).not.toContain("output");
        expect(Object.keys(doc.generations[0])).not.toContain("inputs");
        expect(JSON.stringify(doc.generations)).not.toMatch(/private note text|stored draft text/);
        expect(doc.generations[0]).toMatchObject({ task: "fit_brief", credits: 4, modelId: "fake-writer" });
      } finally {
        await close();
      }
    });

    it("an account with none of them exports an empty subscription and empty lists", async () => {
      const { db, close } = await makeTestDb();
      try {
        const user = await createTestUser(db, "export-none@example.com");
        const doc = await collectExport(scoped(db, user.id), { email: "export-none@example.com", name: "E", createdAt: new Date() }, new Date());
        expect(doc.subscription).toBeNull();
        expect(doc.creditLedger).toEqual([]);
        expect(doc.generations).toEqual([]);
      } finally {
        await close();
      }
    });
  });
});

describe("collectExport feed data", () => {
  async function feedSeed(s: ReturnType<typeof scoped>) {
    const { seedFeedSource, seedFeedItem } = await import("../helpers/feed");
    const source = await seedFeedSource(s);
    const item = await seedFeedItem(s, source.id, { postingMd: "About the job" });
    const run = await s.scanRun.insert({ sourceId: source.id, trigger: "cron", outcome: "ok", startedAt: NOW, endedAt: NOW });
    return { source, item, run };
  }

  it("exports the user's feed sources, items and scan runs without userId, with every column", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      const { source, item, run } = await feedSeed(s);
      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.feedSources.map((r) => r.id)).toEqual([source.id]);
      expect(doc.feedItems.map((r) => r.id)).toEqual([item.id]);
      expect(doc.scanRuns.map((r) => r.id)).toEqual([run.id]);
      const columns = (table: Parameters<typeof getTableColumns>[0]) => Object.keys(getTableColumns(table)).filter((k) => k !== "userId").sort();
      expect(Object.keys(doc.feedSources[0]).sort()).toEqual(columns(schema.feedSource));
      expect(Object.keys(doc.feedItems[0]).sort()).toEqual(columns(schema.feedItem));
      expect(Object.keys(doc.scanRuns[0]).sort()).toEqual(columns(schema.scanRun));
      expect(JSON.stringify(doc)).not.toContain(alice.id);
    } finally {
      await close();
    }
  });

  it("exports profile.feed as a parsed document with defaults filled", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      await s.profile.upsert({ headline: "Designer", feed: { scoresPerDay: 12, alerts: { emailMode: "digest" } } });
      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.profile?.feed).toMatchObject({ version: 1, scoresPerDay: 12, alerts: { emailMode: "digest", telegramMode: "digest", digestHours: [9, 17] } });
    } finally {
      await close();
    }
  });

  it("exports nothing of another user, and empty arrays for an account with no feed data", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const bob = await createTestUser(db, "export-bob-feed@example.com");
      const bobSeed = await feedSeed(scoped(db, bob.id));
      const doc = await collectExport(scoped(db, alice.id), ACCOUNT, NOW);
      expect(doc.feedSources).toEqual([]);
      expect(doc.feedItems).toEqual([]);
      expect(doc.scanRuns).toEqual([]);
      expect(JSON.stringify(doc)).not.toContain(bobSeed.item.id);
    } finally {
      await close();
    }
  });
});

describe("collectExport company aliases", () => {
  it("exports companyAliases without userId, with every column", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, ACCOUNT.email);
      const s = scoped(db, alice.id);
      const nw = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
      const alias = await s.companyAlias.insert({ companyId: nw.id, name: "Northwind Labs", nameKey: "northwindlabs", source: "rename" });
      const doc = await collectExport(s, ACCOUNT, NOW);
      expect(doc.companyAliases.map((r) => r.id)).toEqual([alias.id]);
      const columns = Object.keys(getTableColumns(schema.companyAlias)).filter((k) => k !== "userId").sort();
      expect(Object.keys(doc.companyAliases[0]).sort()).toEqual(columns);
      expect(JSON.stringify(doc.companyAliases)).not.toContain(alice.id);
    } finally {
      await close();
    }
  });
  it("lists debriefs, suggestions and asked questions for this user only, and its version is 8", async () => {
    const { db, close } = await makeTestDb();
    try {
      const seed = async (email: string) => {
        const user = await createTestUser(db, email);
        const s = scoped(db, user.id);
        const { id: oppId } = await seedOpportunity(s);
        const at = new Date("2026-12-01T12:00:00Z");
        const [debrief] = await db.insert(schema.debrief)
          .values({ userId: user.id, opportunityId: oppId, artifactKey: "debrief-1", input: "text", occurredAt: at }).returning();
        const [suggestion] = await db.insert(schema.debriefSuggestion)
          .values({ userId: user.id, debriefId: debrief!.id, opportunityId: oppId, position: 0, kind: "asked", analyzer: "parser", payload: {}, fingerprint: "0123456789abcdef" }).returning();
        const [asked] = await db.insert(schema.askedQuestion)
          .values({ userId: user.id, opportunityId: oppId, debriefId: debrief!.id, suggestionId: suggestion!.id, questionKey: "q1", askedText: "Why us?", outcome: "held", askedAt: at }).returning();
        return { s, user, debriefId: debrief!.id, suggestionId: suggestion!.id, askedId: asked!.id };
      };
      const alice = await seed(ACCOUNT.email);
      const bob = await seed("export-bob@example.com");

      const doc = await collectExport(alice.s, ACCOUNT, NOW);
      expect(doc.version).toBe(8);
      expect(doc.debriefs.map((r) => r.id)).toEqual([alice.debriefId]);
      expect(doc.debriefSuggestions.map((r) => r.id)).toEqual([alice.suggestionId]);
      expect(doc.askedQuestions.map((r) => r.id)).toEqual([alice.askedId]);
      const columns = (table: Parameters<typeof getTableColumns>[0]) =>
        Object.keys(getTableColumns(table)).filter((k) => k !== "userId").sort();
      expect(Object.keys(doc.debriefs[0]).sort()).toEqual(columns(schema.debrief));
      expect(Object.keys(doc.debriefSuggestions[0]).sort()).toEqual(columns(schema.debriefSuggestion));
      expect(Object.keys(doc.askedQuestions[0]).sort()).toEqual(columns(schema.askedQuestion));
      const json = JSON.stringify([doc.debriefs, doc.debriefSuggestions, doc.askedQuestions]);
      for (const id of [bob.debriefId, bob.suggestionId, bob.askedId, bob.user.id, alice.user.id]) {
        expect(json).not.toContain(id);
      }
    } finally {
      await close();
    }
  });
});
