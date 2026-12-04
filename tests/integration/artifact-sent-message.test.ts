import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { markArtifactSent } from "@/lib/artifacts/sent";
import { expectOk } from "../helpers/result";

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  await upsertArtifacts(
    s,
    created.id,
    [
      { key: "thank-you", kind: "message_draft", title: "Thank you note", scope: "opportunity", stage: null, bodyMd: "Thank you for today." },
      { key: "cover", kind: "cover_letter", title: "Cover letter", scope: "opportunity", stage: null, bodyMd: "Dear team" },
    ],
    { origin: "pushed", now: new Date("2026-01-01T00:00:00Z") },
  );
  return { s, close, opportunityId: created.id };
}

describe("a sent message draft becomes a message", () => {
  it("marking a message_draft sent files one outgoing message with externalId doc:<key>@v<version>", async () => {
    const { s, close, opportunityId } = await setup("draft1@example.com");
    try {
      const at = new Date("2026-01-03T10:00:00Z");
      expectOk(await markArtifactSent(s, opportunityId, "thank-you", 1, at));
      const messages = await s.message.listForOpportunity(opportunityId);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        direction: "out",
        channel: "other",
        counterpart: "Northwind Labs",
        subject: "Thank you note",
        bodyMd: "Thank you for today.",
        source: "manual",
        externalId: "doc:thank-you@v1",
        sentAt: at,
      });
    } finally {
      await close();
    }
  });

  it("marking a cover letter sent files no message", async () => {
    const { s, close, opportunityId } = await setup("draft2@example.com");
    try {
      expectOk(await markArtifactSent(s, opportunityId, "cover", 1));
      expect(await s.message.listForOpportunity(opportunityId)).toEqual([]);
    } finally {
      await close();
    }
  });
});
