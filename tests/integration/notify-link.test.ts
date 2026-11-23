import { beforeEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { createLinkCode, handleTelegramUpdate, resetWrongCodeCounter } from "@/lib/notify/telegram/link";
import { BOT_REPLIES } from "@/lib/notify/messages";
import { linkByChatId, linkByCodeHash } from "@/lib/db/system";
import { hashCode } from "@/lib/notify/telegram/link";

const NOW = new Date("2026-12-01T10:00:00Z");
beforeEach(() => resetWrongCodeCounter());

function bot(now: Date = NOW) {
  const replies: { chatId: string; text: string }[] = [];
  return {
    replies,
    deps: { reply: async (chatId: string, text: string) => void replies.push({ chatId, text }), now: () => now, configured: ["fake"] as ("fake")[] },
  };
}
const start = (chatId: number | string, text: string) => ({ update_id: 1, message: { chat: { id: chatId, type: "private" }, text } });

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `link-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const code = await createLinkCode(s, NOW, () => new Uint8Array([10, 11, 12, 13, 14, 15, 16, 17]));
  return { db, close, s, code };
}
const other = async (db: Db) => scoped(db, (await createTestUser(db, `link-o-${Math.random().toString(36).slice(2)}@example.com`)).id);

describe("handleTelegramUpdate", () => {
  it("/start <valid code> links the chat, clears the code, sets linked and linked_at, creates the channel row and replies", async () => {
    const { db, s, code, close } = await setup();
    try {
      const { replies, deps } = bot();
      await handleTelegramUpdate(db, start(4242, `/start ${code.display}`), deps);
      expect(replies).toEqual([{ chatId: "4242", text: BOT_REPLIES.linked }]);
      const row = (await s.telegramLink.get())!;
      expect(row).toMatchObject({ status: "linked", chatId: "4242", codeHash: null, codeExpiresAt: null });
      expect(row.linkedAt?.toISOString()).toBe(NOW.toISOString());
      expect(await s.notifyChannel.get("fake")).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("reads a lowercase code typed without the dash, and the /start@bot form", async () => {
    const { db, s, code, close } = await setup();
    try {
      const { deps } = bot();
      await handleTelegramUpdate(db, start(7, `/start@jobsmith_bot ${code.code.toLowerCase()}`), deps);
      expect((await s.telegramLink.get())!.status).toBe("linked");
    } finally {
      await close();
    }
  });

  it("a wrong code gets one reply naming Settings", async () => {
    const { db, s, close } = await setup();
    try {
      const { replies, deps } = bot();
      await handleTelegramUpdate(db, start(1, "/start ZZZZ-ZZZZ"), deps);
      await handleTelegramUpdate(db, start(1, "/start"), deps);
      expect(replies.map((r) => r.text)).toEqual([BOT_REPLIES.wrongCode, BOT_REPLIES.wrongCode]);
      expect(BOT_REPLIES.wrongCode).toContain("Settings");
      expect((await s.telegramLink.get())!.status).toBe("pending");
    } finally {
      await close();
    }
  });

  it("an expired code (15 minutes and 1 second) gets the same reply; at 14 minutes it works", async () => {
    const { db, s, code, close } = await setup();
    try {
      const late = bot(new Date(NOW.getTime() + 15 * 60_000 + 1000));
      await handleTelegramUpdate(db, start(1, `/start ${code.display}`), late.deps);
      expect(late.replies[0]!.text).toBe(BOT_REPLIES.wrongCode);
      expect((await s.telegramLink.get())!.status).toBe("pending");
      const ok = bot(new Date(NOW.getTime() + 14 * 60_000));
      await handleTelegramUpdate(db, start(1, `/start ${code.display}`), ok.deps);
      expect(ok.replies[0]!.text).toBe(BOT_REPLIES.linked);
    } finally {
      await close();
    }
  });

  it("a used code cannot be used twice", async () => {
    const { db, code, close } = await setup();
    try {
      const { replies, deps } = bot();
      await handleTelegramUpdate(db, start(1, `/start ${code.display}`), deps);
      await handleTelegramUpdate(db, start(2, `/start ${code.display}`), deps);
      expect(replies.map((r) => r.text)).toEqual([BOT_REPLIES.linked, BOT_REPLIES.wrongCode]);
    } finally {
      await close();
    }
  });

  it("a chat already linked to another account is refused", async () => {
    const { db, s, code, close } = await setup();
    try {
      const rival = await other(db);
      const rivalCode = await createLinkCode(rival, NOW, () => new Uint8Array([20, 21, 22, 23, 24, 25, 26, 27]));
      const { replies, deps } = bot();
      await handleTelegramUpdate(db, start(99, `/start ${rivalCode.display}`), deps);
      await handleTelegramUpdate(db, start(99, `/start ${code.display}`), deps);
      expect(replies.map((r) => r.text)).toEqual([BOT_REPLIES.linked, BOT_REPLIES.linkedElsewhere]);
      expect((await s.telegramLink.get())!.status).toBe("pending");
    } finally {
      await close();
    }
  });

  it("10 wrong codes in an hour from one chat: the 11th gets no reply and nothing is read", async () => {
    const { db, s, code, close } = await setup();
    try {
      const { replies, deps } = bot();
      for (let n = 0; n < 10; n++) await handleTelegramUpdate(db, start(5, `/start BAD${n}BAD${n}`), deps);
      expect(replies).toHaveLength(10);
      // Even the right code is ignored for the rest of the hour.
      await handleTelegramUpdate(db, start(5, `/start ${code.display}`), deps);
      expect(replies).toHaveLength(10);
      expect((await s.telegramLink.get())!.status).toBe("pending");
      // Another chat is not affected.
      await handleTelegramUpdate(db, start(6, `/start ${code.display}`), deps);
      expect(replies[10]!.text).toBe(BOT_REPLIES.linked);
    } finally {
      await close();
    }
  });

  it("/stop unlinks, clears chat_id and removes the channel row", async () => {
    const { db, s, code, close } = await setup();
    try {
      const { replies, deps } = bot();
      await handleTelegramUpdate(db, start(8, `/start ${code.display}`), deps);
      await handleTelegramUpdate(db, start(8, "/stop"), deps);
      expect(replies[1]!.text).toBe(BOT_REPLIES.unlinked);
      expect(await s.telegramLink.get()).toMatchObject({ status: "unlinked", chatId: null });
      expect(await s.notifyChannel.get("fake")).toBeNull();
    } finally {
      await close();
    }
  });

  it("any other text gets one line saying the bot only sends alerts, and takes no settings commands", async () => {
    const { db, s, close } = await setup();
    try {
      const { replies, deps } = bot();
      for (const text of ["hello", "/settings", "/stop", "/threshold 90"]) await handleTelegramUpdate(db, start(3, text), deps);
      expect(replies.map((r) => r.text)).toEqual(Array(4).fill(BOT_REPLIES.other));
      expect(await s.profile.get()).toBeNull();
    } finally {
      await close();
    }
  });

  it("a user id never comes from the update, and malformed updates are ignored", async () => {
    const { db, s, code, close } = await setup();
    try {
      const { replies, deps } = bot();
      const forged = { update_id: 1, message: { chat: { id: 11 }, text: `/start ${code.display}`, from: { id: s.userId }, user_id: s.userId } };
      await handleTelegramUpdate(db, forged, deps);
      expect((await s.telegramLink.get())!.chatId).toBe("11");
      for (const junk of [null, {}, { message: {} }, { message: { chat: {} } }, "x", { message: { chat: { id: "" }, text: "/stop" } }]) {
        await handleTelegramUpdate(db, junk, deps);
      }
      expect(replies).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("the system readers answer ids only", async () => {
    const { db, s, code, close } = await setup();
    try {
      expect(await linkByCodeHash(db, hashCode(code.code), NOW)).toEqual({ userId: s.userId });
      expect(await linkByCodeHash(db, hashCode(code.code), new Date(NOW.getTime() + 16 * 60_000))).toBeNull();
      expect(await linkByChatId(db, "nope")).toBeNull();
    } finally {
      await close();
    }
  });
});
