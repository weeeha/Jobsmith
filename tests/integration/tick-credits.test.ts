import { describe, expect, it, vi } from "vitest";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { globalUsage, takeFromGlobalDay } from "@/lib/credits/global-day";
import { compareLedgers, sendGlobalCapAlert, settleStalledGenerations, type TickDeps } from "@/lib/jobs/steps";
import { runTick, STEPS } from "@/lib/jobs/tick";
import { createMemoryStorage } from "@/lib/storage/memory";
import type { EmailDriver, EmailMessage } from "@/lib/email/driver";
import { ok } from "@/lib/result";
import * as schema from "@/lib/db/schema";

const NOW = new Date("2026-12-10T10:00:00Z");
const meter = dbMeter({ globalCap: () => 100_000 });
const deletion = { storage: createMemoryStorage(), billing: null, email: null, now: () => NOW, hosted: true };

function mailbox() {
  const sent: EmailMessage[] = [];
  const email: EmailDriver = {
    name: "fake",
    async send(message) {
      sent.push(message);
      return ok({ messageId: `m${sent.length}` });
    },
  };
  return { sent, email };
}

describe("settleStalledGenerations", () => {
  it("fails and refunds another user's run older than 6 minutes, and leaves a recent one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seedCredits(db, "t-a@example.com", { allowance: 20, plan: "plus", now: NOW });
      const old = await a.s.generation.insert({ task: "tailored_cv", startedAt: new Date(NOW.getTime() - 7 * 60_000) });
      await meter.reserve(db, { userId: a.userId, task: "tailored_cv", generationId: old.id, now: NOW });
      const recent = await a.s.generation.insert({ task: "fit_brief", startedAt: new Date(NOW.getTime() - 2 * 60_000) });
      const deps: TickDeps = { deletion, credits: { meter, email: null, adminEmails: [], globalCap: 100_000 } };
      expect(await settleStalledGenerations(db, deps, NOW)).toBe(1);
      expect(await a.s.generation.getById(old.id)).toMatchObject({ status: "failed", errorCode: "gen_stalled" });
      expect((await a.s.generation.getById(recent.id))?.status).toBe("running");
      expect((await a.s.creditAccount.get())?.allowance).toBe(20);
      expect(await settleStalledGenerations(db, deps, NOW)).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("settles at most the limit", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seedCredits(db, "t-lim@example.com", { allowance: 20, plan: "plus", now: NOW });
      for (let i = 0; i < 5; i++) await a.s.generation.insert({ task: "fit_brief", startedAt: new Date(NOW.getTime() - 9 * 60_000) });
      expect(await settleStalledGenerations(db, { deletion }, NOW, 3)).toBe(3);
    } finally {
      await close();
    }
  });
});

describe("compareLedgers", () => {
  it("logs credits_mismatch for an account edited by hand and counts it", async () => {
    const { db, close } = await makeTestDb();
    try {
      const good = await seedCredits(db, "t-good@example.com", { allowance: 10, now: NOW });
      const bad = await seedCredits(db, "t-bad@example.com", { allowance: 10, now: NOW });
      expect(await compareLedgers(db, { deletion }, NOW)).toBe(0);
      await bad.s.creditAccount.update({ allowance: 99 });
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await compareLedgers(db, { deletion }, NOW)).toBe(1);
      const line = String(log.mock.calls.at(-1)?.[1]);
      expect(line).toContain("credits_mismatch");
      expect(line).toContain(bad.userId);
      expect(line).not.toContain(good.userId);
      log.mockRestore();
    } finally {
      await close();
    }
  });

  it("looks at 50 accounts at most", async () => {
    const { db, close } = await makeTestDb();
    try {
      for (let i = 0; i < 4; i++) {
        const u = await seedCredits(db, `t-many-${i}@example.com`, { allowance: 5, now: NOW });
        await u.s.creditAccount.update({ allowance: 6 });
      }
      vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await compareLedgers(db, { deletion }, NOW, 2)).toBe(2);
      vi.restoreAllMocks();
    } finally {
      await close();
    }
  });
});

describe("sendGlobalCapAlert", () => {
  const admins = ["owner@northwind.example", "second@northwind.example"];

  it("sends one mail per admin once a day: 79 percent none, 80 percent yes, again the same day none, next day yes", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { sent, email } = mailbox();
      const deps: TickDeps = { deletion, credits: { meter, email, adminEmails: admins, globalCap: 100 } };
      await takeFromGlobalDay(db, { day: "2026-12-10", amount: 79, cap: 100 });
      expect(await sendGlobalCapAlert(db, deps, NOW)).toBe(0);
      expect(sent).toHaveLength(0);
      await takeFromGlobalDay(db, { day: "2026-12-10", amount: 1, cap: 100 });
      expect(await sendGlobalCapAlert(db, deps, NOW)).toBe(2);
      expect(sent.map((m) => m.to)).toEqual(admins);
      expect(sent[0]).toMatchObject({ template: "global_cap_alert", data: { used: 80, cap: 100 } });
      expect(await sendGlobalCapAlert(db, deps, NOW)).toBe(0);
      const tomorrow = new Date(NOW.getTime() + 86_400_000);
      await takeFromGlobalDay(db, { day: "2026-12-11", amount: 90, cap: 100 });
      expect(await sendGlobalCapAlert(db, deps, tomorrow)).toBe(2);
      expect(await globalUsage(db, "2026-12-10")).toBe(80);
    } finally {
      await close();
    }
  });

  it("sends nothing without an email driver or without admins", async () => {
    const { db, close } = await makeTestDb();
    try {
      await takeFromGlobalDay(db, { day: "2026-12-10", amount: 100, cap: 100 });
      expect(await sendGlobalCapAlert(db, { deletion }, NOW)).toBe(0);
      expect(await sendGlobalCapAlert(db, { deletion, credits: { meter, email: mailbox().email, adminEmails: [], globalCap: 100 } }, NOW)).toBe(0);
      expect(await db.select().from(schema.usageDay)).toHaveLength(1);
    } finally {
      await close();
    }
  });
});

describe("the tick lists the new steps by name", () => {
  it("runTick returns a count for each", async () => {
    const { db, close } = await makeTestDb();
    try {
      const counts = await runTick(db, { deletion }, NOW);
      for (const name of ["settleStalledGenerations", "compareLedgers", "sendGlobalCapAlert"]) {
        expect(STEPS.map((s) => s.name)).toContain(name);
        expect(counts[name]).toBe(0);
      }
    } finally {
      await close();
    }
  });
});
