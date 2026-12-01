import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { debitCredits } from "@/lib/credits/ledger";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { generateMissingMetered, segmentHash, type SegmentNeed } from "@/lib/audio/segments";
import type { AudioDeps } from "@/lib/audio/deps";
import { createFakeTtsDriver, silentMp3 } from "@/lib/tts/fake";
import { createMemoryStorage } from "@/lib/storage/memory";
import { TTS_STYLE_ID } from "@/lib/tts/driver";
import { handleAudioPlan, handleAudioUpload } from "@/lib/bridge/audio-handlers";
import type { BridgeDeps } from "@/lib/bridge/handlers";
import { createApiToken } from "@/lib/auth/api-token";
import { defaultStages } from "@/lib/pipeline/rules";
import { productDesignVocab } from "../helpers/packs";

const NOW = new Date("2026-11-22T10:00:00Z");
const identity = { provider: "fake", model: "fake-tts" };
const voices = { interviewer: "Vivian", candidate: "Ryan" };
let counter = 0;

function audioDeps(over: Partial<AudioDeps> = {}): AudioDeps {
  return {
    tts: createFakeTtsDriver({ sleep: async () => {} }),
    storage: createMemoryStorage(new Map()),
    now: () => NOW,
    randomHex: (bytes) => (++counter).toString(16).padStart(bytes * 2, "0"),
    meter: dbMeter({ globalCap: () => 100_000 }),
    ...over,
  };
}

// 500 characters each; a failing clip carries a driver error line inside them.
function needs(count: number, failing: number[] = []): SegmentNeed[] {
  return Array.from({ length: count }, (_, i) => {
    const marker = failing.includes(i) ? "\nFake error: tts_error\n" : "";
    const text = `${"w".repeat(10 + i)}${marker}`.padEnd(500, "x").slice(0, 500);
    return {
      hash: segmentHash({ ...identity, voice: voices.candidate, style: TTS_STYLE_ID, spokenText: `${text}${i}` }),
      speaker: "candidate" as const,
      text,
    };
  });
}

async function setup(credits: Parameters<typeof seedCreditsFor>[2]) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "tts-metered@example.com");
  await seedCreditsFor(db, user.id, { now: NOW, ...credits });
  return { db, close, s: scoped(db, user.id) };
}

describe("metered audio batches", () => {
  it("reserves 15 credits for 5,000 characters and returns 3 for the two clips that failed", async () => {
    const { db, close, s } = await setup({ allowance: 10, bonus: 10, plan: "plus" });
    try {
      const list = needs(10, [3, 7]);
      const result = await generateMissingMetered(s, audioDeps(), { needs: list, limit: 20, identity, voices });
      expect(result).toMatchObject({ generated: 8, failed: 2, refused: null, chars: 4000, credits: 12 });
      const account = await s.creditAccount.get();
      // 20 held, 15 reserved, 3 back: 8 left; the bonus part came back first.
      expect([account?.allowance, account?.bonus]).toEqual([0, 8]);
      const rows = await s.creditLedger.listAll();
      const refund = rows.filter((r) => r.kind === "refund");
      expect(refund.reduce((n, r) => n + r.delta, 0)).toBe(3);
      expect(refund[0]?.bucket).toBe("bonus");
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("at zero credits synthesizes nothing and says refused no_credits", async () => {
    const { db, close, s } = await setup({ plan: "plus" });
    try {
      const tts = createFakeTtsDriver({ sleep: async () => {} });
      const spy = vi.spyOn(tts, "synthesize");
      const result = await generateMissingMetered(s, audioDeps({ tts }), { needs: needs(3), limit: 20, identity, voices });
      expect(result).toMatchObject({ generated: 0, failed: 0, refused: "no_credits" });
      expect(spy).not.toHaveBeenCalled();
      expect(await s.ttsSegment.listAll()).toEqual([]);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("refuses with cap_task_day past 120,000 characters of net spend today", async () => {
    const { db, close, s } = await setup({ allowance: 1000, plan: "plus" });
    try {
      // 361 credits is 120,333 characters.
      await debitCredits(s, { task: "tts", generationId: null, reservationId: crypto.randomUUID(), amount: 361, now: NOW });
      const result = await generateMissingMetered(s, audioDeps(), { needs: needs(1), limit: 20, identity, voices });
      expect(result.refused).toBe("cap_task_day");
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("returns everything when the driver throws for every clip", async () => {
    const { db, close, s } = await setup({ allowance: 10, plan: "plus" });
    try {
      const tts = { ...createFakeTtsDriver({ sleep: async () => {} }), synthesize: async () => { throw new Error("boom"); } };
      const storage = createMemoryStorage(new Map());
      const deps = audioDeps({ tts, storage });
      const result = await generateMissingMetered(s, deps, { needs: needs(2), limit: 20, identity, voices });
      // The driver's throw is caught per clip, so both fail and everything returns.
      expect(result).toMatchObject({ generated: 0, failed: 2 });
      expect((await s.creditAccount.get())?.allowance).toBe(10);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("a deps with no meter is free", async () => {
    const { db, close, s } = await setup({ allowance: 5, plan: "plus" });
    try {
      const result = await generateMissingMetered(s, audioDeps({ meter: undefined }), { needs: needs(2), limit: 20, identity, voices });
      expect(result).toMatchObject({ generated: 2, refused: null, credits: 0 });
      expect((await s.creditAccount.get())?.allowance).toBe(5);
      void db;
    } finally {
      await close();
    }
  });
});

describe("the CLI upload", () => {
  it("spends no credits", async () => {
    const { db, close, s } = await setup({ allowance: 7, plan: "plus" });
    try {
      const company = await s.company.insert({ name: "Acme Robotics", nameKey: "acme-cli" });
      const opportunity = await s.opportunity.insert({ companyId: company.id, slug: "acme-cli", roleTitle: "Product Designer" });
      const stages = await s.stage.insertMany(
        defaultStages(productDesignVocab()).map((d, i) => ({ opportunityId: opportunity.id, kind: d.kind, label: d.label, position: i })),
      );
      await s.opportunity.update(opportunity.id, { currentStageId: stages[0]!.id });
      const artifact = await s.artifact.insert({
        opportunityId: opportunity.id,
        companyId: null,
        stageId: null,
        key: "bank",
        version: 1,
        kind: "question_bank",
        title: "bank",
        bodyMd: "x",
        contentHash: "h",
        sourceHash: "h",
        origin: "pushed",
      });
      await s.prepQuestion.replaceForArtifactKey(opportunity.id, "bank", [
        {
          opportunityId: opportunity.id,
          artifactId: artifact.id,
          artifactVersion: 1,
          artifactKey: "bank",
          number: 1,
          position: 0,
          question: "Question number 1",
          questionKey: "qk-1",
          blocks: [{ label: "Say", spoken: true, text: "Answer number 1" }],
        },
      ]);
      const created = await createApiToken(s, "Test");
      if (!created.ok) throw new Error("token setup failed");
      const token = created.data.token;
      let keys = 0;
      const deps: BridgeDeps = {
        db: db as Db,
        now: () => NOW,
        revalidate: () => {},
        requestId: () => "req-1",
        audio: {
          storage: createMemoryStorage(new Map()),
          ttsConfig: { provider: "fake", model: "fake-tts", baseUrl: null, apiKey: null },
          randomHex: (bytes) => (++keys).toString(16).padStart(bytes * 2, "0"),
        },
      };
      const base = "http://test.local/api/bridge/opportunities/acme-cli";
      const planRes = await handleAudioPlan(deps, new Request(`${base}/audio/plan`, { headers: { authorization: `Bearer ${token}` } }), "acme-cli");
      const planned = (await planRes.json()) as { segments: { hash: string }[] };
      expect(planned.segments.length).toBeGreaterThan(0);
      const res = await handleAudioUpload(
        deps,
        new Request(`${base}/audio`, {
          method: "PUT",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({
            segments: planned.segments.map((p) => ({
              hash: p.hash,
              contentType: "audio/mpeg",
              durationMs: 900,
              base64: Buffer.from(silentMp3(900)).toString("base64"),
            })),
          }),
        }),
        "acme-cli",
      );
      expect(res.status).toBe(200);
      expect((await res.json()).stored).toBeGreaterThan(0);
      expect((await s.creditAccount.get())?.allowance).toBe(7);
      expect(await s.creditLedger.listAll()).toHaveLength(1);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});
