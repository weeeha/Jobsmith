import { describe, expect, it } from "vitest";
import { scoped } from "@/lib/db/scoped";
import { addMessage, deleteMessage, messageInputSchema, updateMessage, type MessageInput } from "@/lib/messages";
import { createTestUser, makeTestDb, seedOneOfEach } from "../helpers/db";

const input = (over: Partial<MessageInput> = {}) =>
  messageInputSchema.parse({
    direction: "in",
    channel: "email",
    subject: "Interview times",
    bodyMd: "Does Thursday work?",
    sentAt: "2026-11-20T09:00:00.000Z",
    ...over,
  });

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const u = await createTestUser(db, email);
  const s = scoped(db, u.id);
  const ids = await seedOneOfEach(s);
  return { db, close, s, ids };
}

describe("messages", () => {
  it("addMessage links a person on the job by name and sets counterpart", async () => {
    const { close, s, ids } = await setup("m1@example.com");
    try {
      const r = await addMessage(s, ids.opportunityId, input({ personName: "priya raman" }), "manual");
      expect(r.ok && r.data.status).toBe("created");
      expect(r.ok && r.data.message.personId).toBe(ids.personId);
      expect(r.ok && r.data.message.counterpart).toBe("Priya Raman");
    } finally {
      await close();
    }
  });

  it("addMessage with an unknown name keeps it as counterpart and personId null", async () => {
    const { close, s, ids } = await setup("m2@example.com");
    try {
      const r = await addMessage(s, ids.opportunityId, input({ personName: "Tomas Okafor" }), "manual");
      expect(r.ok && r.data.message.personId).toBeNull();
      expect(r.ok && r.data.message.counterpart).toBe("Tomas Okafor");
      const none = await addMessage(s, ids.opportunityId, input(), "manual");
      expect(none.ok && none.data.message.counterpart).toBe("Unknown");
    } finally {
      await close();
    }
  });

  it("addMessage twice with one externalId returns unchanged", async () => {
    const { close, s, ids } = await setup("m3@example.com");
    try {
      const first = await addMessage(s, ids.opportunityId, input({ externalId: "<x1@mail.example>" }), "claude");
      const second = await addMessage(s, ids.opportunityId, input({ externalId: "<x1@mail.example>", bodyMd: "Other" }), "claude");
      expect(second.ok && second.data.status).toBe("unchanged");
      expect(second.ok && first.ok && second.data.message.id).toBe(first.ok && first.data.message.id);
      expect(await s.message.countForOpportunity(ids.opportunityId)).toBe(2);
    } finally {
      await close();
    }
  });

  it("updateMessage edits a manual row and refuses a claude row", async () => {
    const { close, s, ids } = await setup("m4@example.com");
    try {
      const edited = await updateMessage(s, ids.opportunityId, ids.messageId, input({ subject: "New subject" }));
      expect(edited.ok && edited.data.subject).toBe("New subject");
      const filed = await addMessage(s, ids.opportunityId, input(), "claude");
      const id = filed.ok ? filed.data.message.id : "";
      const refused = await updateMessage(s, ids.opportunityId, id, input({ subject: "Nope" }));
      expect(refused).toMatchObject({ ok: false, code: "not_editable" });
      expect((await s.message.getById(id))?.subject).toBe("Interview times");
    } finally {
      await close();
    }
  });

  it("deleteMessage removes a claude row", async () => {
    const { close, s, ids } = await setup("m5@example.com");
    try {
      const filed = await addMessage(s, ids.opportunityId, input(), "claude");
      const id = filed.ok ? filed.data.message.id : "";
      expect(await deleteMessage(s, ids.opportunityId, id)).toEqual({ ok: true, data: null });
      expect(await s.message.getById(id)).toBeNull();
      expect(await deleteMessage(s, ids.opportunityId, id)).toMatchObject({ ok: false, code: "message_not_found" });
    } finally {
      await close();
    }
  });

  it("addMessage on another user's job is not_found, and B cannot edit or delete A's message", async () => {
    const { db, close, s, ids } = await setup("m6@example.com");
    try {
      const b = scoped(db, (await createTestUser(db, "m6-b@example.com")).id);
      expect(await addMessage(b, ids.opportunityId, input(), "manual")).toMatchObject({ ok: false, code: "not_found" });
      expect(await updateMessage(b, ids.opportunityId, ids.messageId, input())).toMatchObject({ ok: false, code: "message_not_found" });
      expect(await deleteMessage(b, ids.opportunityId, ids.messageId)).toMatchObject({ ok: false, code: "message_not_found" });
      expect(await s.message.getById(ids.messageId)).not.toBeNull();
    } finally {
      await close();
    }
  });
});
