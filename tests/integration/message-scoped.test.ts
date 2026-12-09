import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { scoped, type MessageFields } from "@/lib/db/scoped";
import { createTestUser, makeTestDb, seedOneOfEach } from "../helpers/db";

function msg(opportunityId: string, over: Partial<MessageFields> = {}): MessageFields {
  return {
    opportunityId,
    direction: "in",
    channel: "email",
    counterpart: "Ines Varga",
    subject: "Interview times",
    bodyMd: "Does Thursday work?",
    sentAt: new Date("2026-11-20T09:00:00Z"),
    source: "manual",
    ...over,
  };
}

describe("message scoped queries", () => {
  it("insert stores a row and listForOpportunity returns it newest first", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-a@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      const older = await s.message.insert(msg(ids.opportunityId, { sentAt: new Date("2026-11-21T09:00:00Z") }));
      const newer = await s.message.insert(msg(ids.opportunityId, { sentAt: new Date("2026-11-22T09:00:00Z") }));
      const rows = await s.message.listForOpportunity(ids.opportunityId);
      // The seeded message is from January, so it sorts last.
      expect(rows.map((r) => r.id)).toEqual([newer!.id, older!.id, ids.messageId]);
      expect(await s.message.countForOpportunity(ids.opportunityId)).toBe(3);
      const page = await s.message.listForOpportunity(ids.opportunityId, { limit: 1, before: { sentAt: newer!.sentAt, id: newer!.id } });
      expect(page.map((r) => r.id)).toEqual([older!.id]);
    } finally {
      await close();
    }
  });

  it("a second insert with the same externalId returns null and keeps one row", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-b@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      const first = await s.message.insert(msg(ids.opportunityId, { externalId: "<abc@mail.example>", source: "claude" }));
      const second = await s.message.insert(msg(ids.opportunityId, { externalId: "<abc@mail.example>", source: "claude", bodyMd: "Changed" }));
      expect(first).not.toBeNull();
      expect(second).toBeNull();
      expect((await s.message.findByExternalId(ids.opportunityId, "<abc@mail.example>"))?.bodyMd).toBe("Does Thursday work?");
    } finally {
      await close();
    }
  });

  it("two rows with null externalId both insert", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-c@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      expect(await s.message.insert(msg(ids.opportunityId))).not.toBeNull();
      expect(await s.message.insert(msg(ids.opportunityId))).not.toBeNull();
      expect(await s.message.countForOpportunity(ids.opportunityId)).toBe(3);
    } finally {
      await close();
    }
  });

  it("deleting the job deletes its messages", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-d@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      await db.delete(schema.opportunity).where(eq(schema.opportunity.id, ids.opportunityId));
      expect(await s.message.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("deleting a person keeps the message and nulls personId", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-e@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      expect((await s.message.getById(ids.messageId))?.personId).toBe(ids.personId);
      await db.delete(schema.person).where(eq(schema.person.id, ids.personId));
      const row = await s.message.getById(ids.messageId);
      expect(row?.personId).toBeNull();
      expect(row?.counterpart).toBe("Seed Person");
    } finally {
      await close();
    }
  });

  it("deleting the user deletes their messages", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-f@example.com");
      const s = scoped(db, u.id);
      await seedOneOfEach(s);
      await db.delete(schema.user).where(eq(schema.user.id, u.id));
      expect(await db.select().from(schema.message)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("a body over 100,000 characters is refused by the database", async () => {
    const { db, close } = await makeTestDb();
    try {
      const u = await createTestUser(db, "msg-g@example.com");
      const s = scoped(db, u.id);
      const ids = await seedOneOfEach(s);
      await expect(s.message.insert(msg(ids.opportunityId, { bodyMd: "x".repeat(100_001) }))).rejects.toThrow();
      expect(await s.message.insert(msg(ids.opportunityId, { bodyMd: "x".repeat(100_000) }))).not.toBeNull();
    } finally {
      await close();
    }
  });
});
