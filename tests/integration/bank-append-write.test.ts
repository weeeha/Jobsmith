import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts, type IncomingArtifact } from "@/lib/artifacts/upsert";
import { writeManualVersion } from "@/lib/artifacts/manual";
import { appendAskedToBank, chooseBank, type NewBankQuestion } from "@/lib/prep/bank-append";
import { ASKED_BANK_KEY, ASKED_BANK_TITLE } from "@/lib/debrief/values";
import { expectFail, expectOk } from "../helpers/result";

const NOW = new Date("2026-11-04T12:00:00Z");
const BANK = [
  "# Recruiter answers",
  "",
  "## Warm up",
  "",
  '### 1. "Why this company?"',
  "",
  "**Say:** Because the team ships.",
  "",
  '### 2. "Where do you see yourself?"',
  "",
  "**Say:** Leading a small team.",
  "",
].join("\n");

const NEW_Q: NewBankQuestion[] = [
  { question: "How do you decide what not to build?", spine: "evidence first", say: "I cut by evidence.", stageLabel: "Recruiter screen" },
  { question: "What is your notice period?", spine: null, say: null, stageLabel: "Recruiter screen" },
];

const item = (over: Partial<IncomingArtifact> = {}): IncomingArtifact => ({
  key: "answers-recruiter",
  kind: "question_bank",
  title: "Recruiter answers",
  scope: "opportunity",
  stage: null,
  bodyMd: BANK,
  ...over,
});
const push = (s: Scoped, id: string, inputs: IncomingArtifact[], day = 1) =>
  upsertArtifacts(s, id, inputs, { origin: "pushed", now: new Date(`2026-11-0${day}T00:00:00Z`) });
const append = (s: Scoped, id: string, bankKey: string, questions = NEW_Q, at = NOW) =>
  s.transaction((tx) => appendAskedToBank(tx, id, { bankKey, questions, at, timeZone: "UTC", stageLabel: "Recruiter screen" }));
const manual = (s: Scoped, id: string, key: string, bodyMd: string, title: string) =>
  s.transaction((tx) => writeManualVersion(tx, id, { key, kind: "question_bank", title, stageId: null, bodyMd, fork: true }, NOW));

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  return { s, close, oppId: created.id, stages };
}
const latest = (s: Scoped, oppId: string, key: string) => s.artifact.getLatest({ opportunityId: oppId }, key);

describe("appendAskedToBank", () => {
  it("forks a manual version, numbers from the latest highest N plus one, and Prep reparses keeping marks", async () => {
    const c = await setup("append1@example.com");
    try {
      expectOk(await push(c.s, c.oppId, [item()]));
      const before = await c.s.prepQuestion.listForJob(c.oppId);
      await c.s.prepMark.applyMark({
        scope: "job", opportunityId: c.oppId, questionKey: before[0].questionKey, level: "solid",
        markedAt: new Date("2026-11-02T12:00:00Z"), drilled: false,
      });
      const out = expectOk(await append(c.s, c.oppId, "answers-recruiter"));
      expect(out).toMatchObject({ bankKey: "answers-recruiter", version: 2, numbers: [3, 4] });
      const row = (await latest(c.s, c.oppId, "answers-recruiter"))!;
      expect(row).toMatchObject({ origin: "manual", title: "Recruiter answers", kind: "question_bank", stageId: null });
      expect(row.editedAt).not.toBeNull();
      expect(row.sourceBodyMd?.trim()).toBe(BANK.trim());
      expect(row.bodyMd).toContain("## Asked on 4 Nov 2026, add to the bank");
      const rows = await c.s.prepQuestion.listForJob(c.oppId);
      expect(rows.every((r) => r.artifactId === row.id)).toBe(true);
      expect(rows.map((r) => r.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
      expect(rows.find((r) => r.number === 4)?.unfilled).toBe(true);
      expect((await c.s.prepMark.find("job", c.oppId, before[0].questionKey))?.level).toBe("solid");
    } finally {
      await c.close();
    }
  });

  it("keeps the existing bank's own title, kind and stage on the fork", async () => {
    const c = await setup("append-meta@example.com");
    try {
      const recruiter = c.stages.find((st) => st.kind === "recruiter_screen")!;
      expectOk(await push(c.s, c.oppId, [item({ title: "Custom bank title", stage: { id: recruiter.id } })]));
      expectOk(await append(c.s, c.oppId, "answers-recruiter"));
      const row = (await latest(c.s, c.oppId, "answers-recruiter"))!;
      expect(row).toMatchObject({ title: "Custom bank title", kind: "question_bank", stageId: recruiter.id, version: 2 });
    } finally {
      await c.close();
    }
  });

  it("a later push of the old bank text reads unchanged and does not undo the append", async () => {
    const c = await setup("append-repush@example.com");
    try {
      expectOk(await push(c.s, c.oppId, [item()]));
      expectOk(await append(c.s, c.oppId, "answers-recruiter"));
      const again = expectOk(await push(c.s, c.oppId, [item()], 3));
      expect(again.results[0].status).toBe("unchanged");
      const row = (await latest(c.s, c.oppId, "answers-recruiter"))!;
      expect(row.version).toBe(2);
      expect(row.bodyMd).toContain("### 3.");
    } finally {
      await c.close();
    }
  });

  it("joins an existing section when the latest bank already ends under the same heading", async () => {
    const c = await setup("append-join@example.com");
    try {
      expectOk(await push(c.s, c.oppId, [item()]));
      expectOk(await append(c.s, c.oppId, "answers-recruiter", [NEW_Q[0]]));
      const out = expectOk(await append(c.s, c.oppId, "answers-recruiter", [NEW_Q[1]]));
      expect(out.numbers).toEqual([4]);
      const body = (await latest(c.s, c.oppId, "answers-recruiter"))!.bodyMd;
      expect(body.match(/## Asked on 4 Nov 2026, add to the bank/g)).toHaveLength(1);
      expect(body).toContain('### 4. "What is your notice period?" ⚠️');
    } finally {
      await c.close();
    }
  });

  it("starts a new section on another day", async () => {
    const c = await setup("append-day@example.com");
    try {
      expectOk(await push(c.s, c.oppId, [item()]));
      expectOk(await append(c.s, c.oppId, "answers-recruiter", [NEW_Q[0]]));
      expectOk(await append(c.s, c.oppId, "answers-recruiter", [NEW_Q[1]], new Date("2026-11-10T12:00:00Z")));
      const body = (await latest(c.s, c.oppId, "answers-recruiter"))!.bodyMd;
      expect(body).toContain("## Asked on 4 Nov 2026, add to the bank");
      expect(body).toContain("## Asked on 10 Nov 2026, add to the bank");
    } finally {
      await c.close();
    }
  });

  it("a latest version that changed a middle line and added lines at the end keeps both and puts our section last", async () => {
    const c = await setup("append-latest@example.com");
    try {
      expectOk(await push(c.s, c.oppId, [item()]));
      const edited = BANK.replace("Because the team ships.", "Because the team ships and learns.") + "\n## Later notes\n\nTheir end addition.\n";
      expectOk(await manual(c.s, c.oppId, "answers-recruiter", edited, "Recruiter answers"));
      const out = expectOk(await append(c.s, c.oppId, "answers-recruiter"));
      expect(out.version).toBe(3);
      const body = (await latest(c.s, c.oppId, "answers-recruiter"))!.bodyMd;
      expect(body).toContain("Because the team ships and learns.");
      expect(body.indexOf("Their end addition.")).toBeLessThan(body.indexOf("## Asked on"));
      expect(body.trimEnd().endsWith("**Why:** Asked in the Recruiter screen. Write the Say block.")).toBe(true);
    } finally {
      await c.close();
    }
  });

  it("creates asked-questions when no bank exists; any other missing key returns bank_gone", async () => {
    const c = await setup("append-create@example.com");
    try {
      const out = expectOk(await append(c.s, c.oppId, ASKED_BANK_KEY));
      expect(out).toMatchObject({ bankKey: ASKED_BANK_KEY, version: 1, numbers: [1, 2] });
      const row = (await latest(c.s, c.oppId, ASKED_BANK_KEY))!;
      expect(row).toMatchObject({ title: ASKED_BANK_TITLE, kind: "question_bank", stageId: null, origin: "manual" });
      expect((await c.s.prepQuestion.listForJob(c.oppId)).map((r) => r.number)).toEqual([1, 2]);
      expectFail(await append(c.s, c.oppId, "no-such-bank"), "bank_gone");
      expect(await latest(c.s, c.oppId, "no-such-bank")).toBeNull();
    } finally {
      await c.close();
    }
  });
});

describe("chooseBank", () => {
  const choose = (s: Scoped, id: string, stageId: string, preferred?: string | null) =>
    s.transaction((tx) => chooseBank(tx, id, stageId, preferred));

  it("prefers the next interview stage's bank, then the debriefed stage's, then the most recently updated, then asked-questions", async () => {
    const c = await setup("choose@example.com");
    try {
      const recruiter = c.stages.find((st) => st.kind === "recruiter_screen")!;
      const manager = c.stages.find((st) => st.kind === "hiring_manager")!;
      expect(await choose(c.s, c.oppId, recruiter.id)).toEqual({ key: ASKED_BANK_KEY, exists: false });

      expectOk(await push(c.s, c.oppId, [item({ key: "older", stage: null })], 1));
      expectOk(await push(c.s, c.oppId, [item({ key: "newer", stage: null })], 1));
      expect(await choose(c.s, c.oppId, recruiter.id)).toEqual({ key: "newer", exists: true });

      expectOk(await push(c.s, c.oppId, [item({ key: "on-recruiter", stage: { id: recruiter.id } })], 2));
      expect(await choose(c.s, c.oppId, recruiter.id)).toEqual({ key: "on-recruiter", exists: true });

      expectOk(await push(c.s, c.oppId, [item({ key: "on-manager", stage: { id: manager.id } })], 3));
      expect(await choose(c.s, c.oppId, recruiter.id)).toEqual({ key: "on-manager", exists: true });
    } finally {
      await c.close();
    }
  });

  it("skips a skipped stage, and a preferred key that exists wins", async () => {
    const c = await setup("choose2@example.com");
    try {
      const recruiter = c.stages.find((st) => st.kind === "recruiter_screen")!;
      const manager = c.stages.find((st) => st.kind === "hiring_manager")!;
      expectOk(await push(c.s, c.oppId, [
        item({ key: "on-recruiter", stage: { id: recruiter.id } }),
        item({ key: "on-manager", stage: { id: manager.id } }),
      ]));
      await c.s.stage.update(manager.id, { status: "skipped" });
      expect(await choose(c.s, c.oppId, recruiter.id)).toEqual({ key: "on-recruiter", exists: true });
      expect(await choose(c.s, c.oppId, recruiter.id, "on-manager")).toEqual({ key: "on-manager", exists: true });
      expect(await choose(c.s, c.oppId, recruiter.id, "gone-bank")).toEqual({ key: "gone-bank", exists: false });
    } finally {
      await c.close();
    }
  });
});
