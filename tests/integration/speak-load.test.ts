import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { pasteArtifact } from "@/lib/artifacts/paste";
import type { ArtifactKind } from "@/lib/artifacts/kinds";
import { loadHabits, loadListenTracks, loadPractice, loadSpeakCounts } from "@/lib/speak/load";
import { speakItemKey } from "@/lib/speak/keys";
import { setSpeakCheck } from "@/lib/speak/checks";
import { loadJobSheets } from "@/lib/speak/job-sheets";

const NOW = new Date("2026-12-01T12:00:00.000Z");

async function job(s: Scoped, company: string, slug: string) {
  const c = await s.company.insert({ name: company, nameKey: company.toLowerCase() });
  return s.opportunity.insert({ companyId: c.id, slug, roleTitle: "Staff Designer", postingMd: "B" });
}

async function paste(s: Scoped, opportunityId: string, kind: ArtifactKind, title: string, bodyMd: string) {
  const out = await pasteArtifact(s, opportunityId, { target: { mode: "new" }, title, kind, stageId: null, bodyMd }, NOW);
  if (!out.ok) throw new Error(out.message);
}

const BANK = [
  '### 1. "Tell me about yourself"',
  "",
  "**Say:** I design tools for grid operators. Before that I ran a small studio.",
  "",
  "**Long version:** I design tools for grid operators and lead a team of three. We rebuilt the outage map in one quarter.",
  "",
  '### 2. "Why this team"',
  "",
  "**If they ask about scale:** We served 40 control rooms.",
  "",
].join("\n");

async function setup() {
  const { db, close } = await makeTestDb();
  const u = await createTestUser(db, "speak-load@example.com");
  const s = scoped(db, u.id);
  const open = await job(s, "Quartzline Energy", "quartzline-staff");
  const closed = await job(s, "Harborview Transit", "harborview-staff");
  return { db, close, s, open, closed };
}

describe("speak read model", () => {
  it("items from two sheets merge by key and open jobs' sheets come first", async () => {
    const { db, close, s, open, closed } = await setup();
    try {
      await paste(s, closed.id, "speaking_sheet", "Speaking sheet", "## Words\n- suite | SWEET | From the closed job.\n- colleague | COL-league\n");
      await paste(s, open.id, "speaking_sheet", "Speaking sheet", "## Words\n- iterate | IT-er-ate\n- suite | SWEET | From the open job.\n");
      await db.update(schema.opportunity).set({ status: "closed", closedAt: NOW, closedReason: "withdrawn" }).where(eq(schema.opportunity.id, closed.id));
      const { items, source } = await loadPractice(s, "words");
      expect(items.map((i) => [i.text, i.note])).toEqual([
        ["iterate", null],
        ["suite", "From the open job."],
        ["colleague", null],
      ]);
      expect(source).toMatchObject({ roleTitle: "Staff Designer", companyName: "Quartzline Energy", slug: "quartzline-staff", sheets: 2 });
    } finally {
      await close();
    }
  });

  it("sentences come from the Say block or the first spoken block", async () => {
    const { close, s, open } = await setup();
    try {
      await paste(s, open.id, "question_bank", "Screen answers", BANK);
      const { items } = await loadPractice(s, "sentences");
      expect(items.map((i) => i.text)).toEqual([
        "I design tools for grid operators.",
        "Before that I ran a small studio.",
        "We served 40 control rooms.",
      ]);
      expect(items[0].group).toBe("Screen answers, Staff Designer at Quartzline Energy");
      expect(items[0].key).toBe(speakItemKey("sentence", "I design tools for grid operators."));
    } finally {
      await close();
    }
  });

  it("long answers carry the question and a target", async () => {
    const { close, s, open } = await setup();
    try {
      await paste(s, open.id, "question_bank", "Screen answers", BANK);
      const { items } = await loadPractice(s, "long");
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ detail: "Tell me about yourself", targetSeconds: 15 });
      expect(items[0].key).toMatch(/^long:[0-9a-f]{16}$/);
    } finally {
      await close();
    }
  });

  it("counts reflect checks, listen counts tracks and habits list fixes", async () => {
    const { close, s, open } = await setup();
    try {
      await paste(s, open.id, "speaking_sheet", "Speaking sheet", "## Words\n- suite | SWEET\n- iterate | IT-er-ate\n## Fixes\n- Um, so -> So.\n- I was, like, leading -> I led.\n");
      await paste(s, open.id, "question_bank", "Screen answers", BANK);
      expect((await setSpeakCheck(s, speakItemKey("word", "suite"), true, NOW)).ok).toBe(true);
      const counts = await loadSpeakCounts(s);
      expect(counts.words).toEqual({ total: 2, clean: 1 });
      expect(counts.fixes).toEqual({ total: 2, clean: 0 });
      expect(counts.sentences.total).toBe(3);
      expect(counts.long.total).toBe(1);
      expect(counts.listen.total).toBe(1);
      expect(await loadHabits(s, 1)).toEqual([{ said: "Um, so", clean: "So." }]);
      const tracks = await loadListenTracks(s);
      expect(tracks).toEqual([{ title: "Screen answers", job: "Staff Designer at Quartzline Energy", href: "/jobs/quartzline-staff/listen?doc=job%3Ascreen-answers", questions: 2 }]);
    } finally {
      await close();
    }
  });

  it("the check refuses a bad key", async () => {
    const { close, s } = await setup();
    try {
      const out = await setSpeakCheck(s, "word:not-a-key", true, NOW);
      expect(out.ok).toBe(false);
      expect((await s.speakCheck.listKeys()).size).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("a job's sheets on its Prep tab", () => {
  it("counts each sheet's lines and keeps its warnings", async () => {
    const { close, s, open } = await setup();
    try {
      await paste(s, open.id, "speaking_sheet", "Speaking sheet", "## Words\n- iterate | IT-er-ate\n- suite\n## Phrases\n- Here is what I would do first.\n## Fixes\n- we was -> we were\n");
      await paste(s, open.id, "question_bank", "Screen answers", BANK);
      const docs = await s.artifact.listLatestForOpportunity(open.id);
      const sheets = await loadJobSheets(s, open.id, docs);
      expect(sheets).toHaveLength(1);
      expect(sheets[0]).toMatchObject({ title: "Speaking sheet", words: 1, phrases: 1, fixes: 1 });
      expect(sheets[0].warnings.map((w) => w.code)).toEqual(["bad_word_line"]);
    } finally {
      await close();
    }
  });
});
