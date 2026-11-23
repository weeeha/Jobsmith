import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createTelegramDriver } from "@/lib/notify/channels/telegram";
import { pollTelegramUpdates, telegramConflictSeen, telegramPollStep } from "@/lib/notify/telegram/updates";
import { createLinkCode, resetWrongCodeCounter } from "@/lib/notify/telegram/link";
import type { ScheduleDeps } from "@/lib/feed/schedule";
import { FULL_LIMITS } from "@/lib/feed/schedule";

const NOW = new Date("2026-12-01T10:00:00Z");
const TOKEN = `${"2".repeat(9)}:${"B".repeat(20)}`;
beforeEach(() => resetWrongCodeCounter());

type Call = { method: string; body: Record<string, unknown> };
function telegram(updates: unknown[], status = 200) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    const method = url.split("/").pop()!;
    const body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
    calls.push({ method, body });
    if (method === "getUpdates") {
      const confirmed = body.offset !== undefined;
      return new Response(JSON.stringify({ ok: status === 200, result: confirmed ? [] : updates }), { status });
    }
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  };
  return { calls, driver: createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never }) };
}

describe("pollTelegramUpdates", () => {
  it("reads updates with timeout 0 and allowed_updates ['message'], handles them, then confirms with offset = last + 1", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "poll@example.com")).id);
      const code = await createLinkCode(s, NOW, () => new Uint8Array([3, 4, 5, 6, 7, 8, 9, 10]));
      const { calls, driver } = telegram([
        { update_id: 40, message: { chat: { id: 321 }, text: `/start ${code.display}` } },
        { update_id: 41, message: { chat: { id: 321 }, text: "hello" } },
      ]);
      const result = await pollTelegramUpdates(db, { driver, now: () => NOW, configured: ["telegram"] });
      expect(result).toEqual({ handled: 2, conflict: false });
      expect(calls.map((c) => c.method)).toEqual(["getUpdates", "sendMessage", "sendMessage", "getUpdates"]);
      expect(calls[0]!.body).toEqual({ timeout: 0, allowed_updates: ["message"] });
      expect(calls[3]!.body).toMatchObject({ offset: 42 });
      expect((await s.telegramLink.get())!.chatId).toBe("321");
      expect(await s.notifyChannel.get("telegram")).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("stores no offset: a second poll starts from nothing again", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { calls, driver } = telegram([]);
      await pollTelegramUpdates(db, { driver, now: () => NOW, configured: ["telegram"] });
      await pollTelegramUpdates(db, { driver, now: () => NOW, configured: ["telegram"] });
      expect(calls.every((c) => c.body.offset === undefined)).toBe(true);
      expect(calls).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("a 409 answer returns conflict true and is remembered for Settings", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { driver } = telegram([], 409);
      expect(await pollTelegramUpdates(db, { driver, now: () => NOW, configured: ["telegram"] })).toEqual({ handled: 0, conflict: true });
      expect(telegramConflictSeen()?.toISOString()).toBe(NOW.toISOString());
      const fine = telegram([]);
      await pollTelegramUpdates(db, { driver: fine.driver, now: () => NOW, configured: ["telegram"] });
      expect(telegramConflictSeen()).toBeNull();
    } finally {
      await close();
    }
  });

  it("logs nothing that carries the token, a code or a chat id", async () => {
    const { db, close } = await makeTestDb();
    try {
      const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
      const { driver } = telegram([{ update_id: 1, message: { chat: { id: 555 }, text: "/start ABCD-EFGH" } }]);
      await pollTelegramUpdates(db, { driver, now: () => NOW, configured: ["telegram"] });
      for (const spy of spies) {
        const text = JSON.stringify(spy.mock.calls);
        expect(text).not.toContain(TOKEN);
        expect(text).not.toContain("ABCDEFGH");
        expect(text).not.toContain("555");
      }
      vi.restoreAllMocks();
    } finally {
      await close();
    }
  });
});

describe("telegramPollStep", () => {
  const input = { now: NOW, budgetMs: 1000, trigger: "cron" as const, limits: FULL_LIMITS };
  it("runs only when telegram is configured in poll mode", async () => {
    const { db, close } = await makeTestDb();
    try {
      const run = async (config: { channels: ("telegram" | "email" | "fake")[]; telegram: { token: string; updates: "poll" | "webhook"; webhookSecret: string | null } | null }) => {
        const t = telegram([]);
        await telegramPollStep(db, input, { notify: { config, drivers: { telegram: t.driver }, now: () => NOW, appUrl: "https://app.test" } } as unknown as ScheduleDeps);
        return t.calls.length;
      };
      expect(await run({ channels: [], telegram: null })).toBe(0);
      expect(await run({ channels: ["telegram"], telegram: { token: TOKEN, updates: "webhook", webhookSecret: "s".repeat(32) } })).toBe(0);
      expect(await run({ channels: ["telegram"], telegram: { token: TOKEN, updates: "poll", webhookSecret: null } })).toBe(1);
    } finally {
      await close();
    }
  });
});
