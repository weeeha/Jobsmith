import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts, type IncomingArtifact } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { writeManualVersion } from "@/lib/artifacts/manual";
import * as ingest from "@/lib/debrief/ingest";
import type { Result } from "@/lib/result";
import { expectOk } from "../helpers/result";

const FIXTURES = path.resolve(__dirname, "../fixtures");
const BANK_V1 = readFileSync(path.join(FIXTURES, "prep/nwt-answers-full.md"), "utf8");
const BANK_V2 = readFileSync(path.join(FIXTURES, "prep/v2/nwt-answers-full.md"), "utf8");
const DEBRIEF = "# Debrief\n\nWent fine.";
const NOW = new Date("2026-01-05T00:00:00Z");

const item = (over: Partial<IncomingArtifact>): IncomingArtifact => ({
  key: "answers-full",
  kind: "question_bank",
  title: null,
  scope: "opportunity",
  stage: null,
  bodyMd: BANK_V1,
  ...over,
});
const push = (s: Scoped, id: string, inputs: IncomingArtifact[], day = 1) =>
  upsertArtifacts(s, id, inputs, { origin: "pushed", now: new Date(`2026-01-0${day}T00:00:00Z`) });
const manual = (s: Scoped, id: string, input: Parameters<typeof writeManualVersion>[2], now = NOW) =>
  s.transaction((tx) => writeManualVersion(tx, id, input, now));
const bankInput = (bodyMd: string, over = {}) => ({
  key: "answers-full",
  kind: "question_bank" as const,
  title: "Answers",
  stageId: null,
  bodyMd,
  ...over,
});

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  return { s, close, opportunityId: created.id };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("writeManualVersion", () => {
  it("creates version 1 as origin manual with edited_at set", async () => {
    const { s, close, opportunityId } = await setup("man1@example.com");
    try {
      const out = expectOk(await manual(s, opportunityId, bankInput(BANK_V1)));
      expect(out).toMatchObject({ status: "created", version: 1 });
      const row = await s.artifact.getLatest({ opportunityId }, "answers-full");
      expect(row).toMatchObject({ origin: "manual", editedAt: NOW, sourceHash: null, id: out.artifactId });
    } finally {
      await close();
    }
  });

  it("a fork writes source_body_md as the body it started from", async () => {
    const { s, close, opportunityId } = await setup("man2@example.com");
    try {
      expectOk(await push(s, opportunityId, [item({})]));
      const out = expectOk(await manual(s, opportunityId, bankInput(`${BANK_V1}\n\n## Added\n1. A new question?\n`, { fork: true })));
      expect(out).toMatchObject({ status: "versioned", version: 2 });
      const v2 = await s.artifact.getVersion({ opportunityId }, "answers-full", 2);
      const v1 = await s.artifact.getVersion({ opportunityId }, "answers-full", 1);
      expect(v2?.sourceBodyMd).toBe(v1?.bodyMd);
      expect(v2?.origin).toBe("manual");
    } finally {
      await close();
    }
  });

  it("a push of the old bank text after a fork reports unchanged; a changed push versions and carries versionNotice", async () => {
    const { s, close, opportunityId } = await setup("man3@example.com");
    try {
      expectOk(await push(s, opportunityId, [item({})]));
      const { title } = (await s.artifact.getLatest({ opportunityId }, "answers-full"))!;
      expectOk(await manual(s, opportunityId, bankInput(`${BANK_V1}\n\nExtra line.\n`, { fork: true, title })));
      const same = expectOk(await push(s, opportunityId, [item({})], 3));
      expect(same.results[0].status).toBe("unchanged");
      const changed = expectOk(await push(s, opportunityId, [item({ bodyMd: BANK_V2 })], 4));
      expect(changed.results[0]).toMatchObject({ status: "versioned", version: 3 });
      const { versionNotice } = await import("@/lib/artifacts/plan");
      const versions = await s.artifact.listVersions({ opportunityId }, "answers-full");
      expect(versionNotice(versions, 3)).toBe("Pushed after you edited version 2.");
    } finally {
      await close();
    }
  });

  it("a forked question bank is reparsed by Prep in the same transaction and keeps its marks", async () => {
    const { s, close, opportunityId } = await setup("man4@example.com");
    try {
      expectOk(await push(s, opportunityId, [item({})]));
      const [first] = await s.prepQuestion.listForJob(opportunityId);
      await s.prepMark.applyMark({
        scope: "job",
        opportunityId,
        questionKey: first.questionKey,
        level: "solid",
        markedAt: new Date("2026-01-01T12:00:00Z"),
        drilled: false,
      });
      expectOk(await manual(s, opportunityId, bankInput(BANK_V2, { fork: true })));
      const latest = await s.artifact.getLatest({ opportunityId }, "answers-full");
      const rows = await s.prepQuestion.listForJob(opportunityId);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.artifactId === latest!.id)).toBe(true);
      expect((await s.prepMark.find("job", opportunityId, first.questionKey))?.level).toBe("solid");
    } finally {
      await close();
    }
  });
});

describe("runVersionHooks", () => {
  it("still rebuilds Prep rows for question banks pushed, pasted and edited", async () => {
    const { s, close, opportunityId } = await setup("man5@example.com");
    try {
      const ids = async () => (await s.prepQuestion.listForJob(opportunityId)).map((r) => r.artifactId);
      expectOk(await push(s, opportunityId, [item({})]));
      const pushed = await s.artifact.getLatest({ opportunityId }, "answers-full");
      expect((await ids()).length).toBeGreaterThan(0);
      expect(new Set(await ids())).toEqual(new Set([pushed!.id]));

      expectOk(
        await pasteArtifact(s, opportunityId, {
          target: { mode: "version", scope: "opportunity", key: "answers-full" },
          title: pushed!.title,
          kind: "question_bank",
          stageId: null,
          bodyMd: BANK_V2,
        }),
      );
      const pasted = await s.artifact.getLatest({ opportunityId }, "answers-full");
      expect(pasted!.version).toBe(2);
      expect(new Set(await ids())).toEqual(new Set([pasted!.id]));

      expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "answers-full" }, BANK_V1, 2, NOW));
      const edited = await s.artifact.getLatest({ opportunityId }, "answers-full");
      expect(edited!.bodyMd.trim()).toBe(BANK_V1.trim());
      expect(new Set(await ids())).toEqual(new Set([edited!.id]));
    } finally {
      await close();
    }
  });

  it("calls ingest for a debrief with the via picked from the origin", async () => {
    const { s, close, opportunityId } = await setup("man6@example.com");
    try {
      const spy = vi.spyOn(ingest, "ingestDebrief");
      expectOk(await push(s, opportunityId, [item({ key: "debrief-1", kind: "debrief", bodyMd: DEBRIEF })]));
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][2]).toBe("push");
      expectOk(await manual(s, opportunityId, { key: "debrief-1", kind: "debrief", title: "D", stageId: null, bodyMd: `${DEBRIEF}\nMore.`, via: "form" }));
      expect(spy.mock.calls[1][2]).toBe("form");
    } finally {
      await close();
    }
  });

  it("a debrief ingest that throws never fails the write and the Prep rebuild stays done", async () => {
    const { s, close, opportunityId } = await setup("man7@example.com");
    try {
      vi.spyOn(ingest, "ingestDebrief").mockRejectedValue(new Error("boom with Jane Doe's notes"));
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      expectOk(await push(s, opportunityId, [item({}), item({ key: "debrief-1", kind: "debrief", bodyMd: DEBRIEF })]));
      expect((await s.prepQuestion.listForJob(opportunityId)).length).toBeGreaterThan(0);
      expect(await s.artifact.getLatest({ opportunityId }, "debrief-1")).not.toBeNull();
      expect(logged).toHaveBeenCalledWith("[debrief] ingest_failed", expect.any(String), "Error", { code: undefined });
      expect(JSON.stringify(logged.mock.calls)).not.toContain("Jane");
    } finally {
      await close();
    }
  });
  it("a debrief ingest that fails inside the savepoint rolls back its own rows and keeps the write and the Prep rebuild", async () => {
    const { s, close, opportunityId } = await setup("man8@example.com");
    try {
      vi.spyOn(ingest, "ingestDebrief").mockImplementation(async (tx) => {
        // A real Postgres failure after a good write: the check constraint refuses rating 9.
        await tx.debrief.insert({ opportunityId, artifactKey: "debrief-1", input: "push", occurredAt: NOW });
        await tx.debrief.insert({ opportunityId, artifactKey: "debrief-1", input: "push", occurredAt: NOW, rating: 9 });
        return { debriefId: "unreachable", created: 0, dropped: 0, superseded: 0 };
      });
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      expectOk(await push(s, opportunityId, [item({}), item({ key: "debrief-1", kind: "debrief", bodyMd: DEBRIEF })]));
      expect((await s.prepQuestion.listForJob(opportunityId)).length).toBeGreaterThan(0);
      expect(await s.artifact.getLatest({ opportunityId }, "debrief-1")).not.toBeNull();
      // The good insert before the failure went with the savepoint.
      expect(await s.debrief.listForOpportunity(opportunityId)).toEqual([]);
      const failures = logged.mock.calls.filter((call) => call[0] === "[debrief] ingest_failed");
      expect(failures).toHaveLength(1);
      expect(failures[0].slice(2)).toEqual(["DrizzleQueryError", { code: "23514" }]);
    } finally {
      await close();
    }
  });
});

describe("the version a debrief ingest is told about", () => {
  const body = (extra = "") => `${DEBRIEF}${extra}`;
  const cases: {
    name: string;
    via: string;
    act: (s: Scoped, opportunityId: string, stageId: string) => Promise<Result<unknown, string>>;
  }[] = [
    { name: "a pushed file", via: "push", act: (s, id) => push(s, id, [item({ key: "debrief-1", kind: "debrief", bodyMd: body(" Pushed.") })], 2) },
    {
      name: "pasted text",
      via: "paste",
      act: (s, id) => upsertArtifacts(s, id, [item({ key: "debrief-1", kind: "debrief", bodyMd: body(" Pasted.") })], { origin: "pasted", now: NOW }),
    },
    {
      name: "a transcript",
      via: "transcript",
      act: (s, id) => upsertArtifacts(s, id, [item({ key: "debrief-1", kind: "debrief", bodyMd: body(" Spoken.") })], { origin: "generated", now: NOW }),
    },
    {
      name: "a manual edit",
      via: "edit",
      act: (s, id) => saveArtifactEdit(s, id, { scope: "opportunity", key: "debrief-1" }, body(" Edited."), 1, NOW),
    },
    {
      name: "the quick form",
      via: "form",
      act: (s, id) => manual(s, id, { key: "debrief-1", kind: "debrief", title: "D", stageId: null, bodyMd: body(" Form."), via: "form" }),
    },
    {
      name: "a stage change with the same text (status updated)",
      via: "push",
      act: (s, id, stageId) => upsertArtifacts(s, id, [item({ key: "debrief-1", kind: "debrief", bodyMd: DEBRIEF, stage: { id: stageId } })], { origin: "pushed", now: NOW }),
    },
  ];

  it.each(cases)("$name reaches ingest with via $via", async ({ via, act }) => {
    const { s, close, opportunityId } = await setup(`via-${via}-${Math.random().toString(36).slice(2, 8)}@example.com`);
    try {
      const [stage] = await s.stage.listForOpportunity(opportunityId);
      expectOk(await push(s, opportunityId, [item({ key: "debrief-1", kind: "debrief", bodyMd: DEBRIEF })]));
      const spy = vi.spyOn(ingest, "ingestDebrief");
      expectOk(await act(s, opportunityId, stage!.id));
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][2]).toBe(via);
    } finally {
      await close();
    }
  });
});
