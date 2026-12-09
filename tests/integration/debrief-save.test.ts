import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { saveDebriefDocument, appendTranscript, setDebriefStage } from "@/lib/debrief/save";
import { MAX_DEBRIEF_TEXT_BYTES } from "@/lib/debrief/values";
import type { QuickForm } from "@/lib/debrief/render";
import { expectFail, expectOk } from "../helpers/result";

const NOW = new Date("2026-11-04T12:00:00Z");

const FORM: QuickForm = {
  rating: 4,
  asked: [{ text: "Why this company?", outcome: "held" }],
  followUps: [],
  next: null,
  anything: null,
};

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await seedProfile(s, { timezone: "UTC" });
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  const byKind = (k: string) => stages.find((st) => st.kind === k)!;
  return { s, close, oppId: created.id, recruiter: byKind("recruiter_screen"), manager: byKind("hiring_manager"), saved: byKind("saved") };
}

const latest = (s: Scoped, oppId: string, key: string) => s.artifact.getLatest({ opportunityId: oppId }, key);

describe("saveDebriefDocument", () => {
  it("a form save writes a manual version titled 'Debrief: Recruiter screen' under debrief-recruiter-screen and ingests as form", async () => {
    const c = await setup("form@example.com");
    try {
      const out = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      expect(out.key).toBe("debrief-recruiter-screen");
      const row = (await latest(c.s, c.oppId, out.key))!;
      expect(row).toMatchObject({ kind: "debrief", origin: "manual", title: "Debrief: Recruiter screen", stageId: c.recruiter.id });
      const debrief = (await c.s.debrief.getById(out.debriefId))!;
      expect(debrief.input).toBe("form");
      expect(debrief.artifactId).toBe(row.id);
    } finally {
      await c.close();
    }
  });

  it("a text-only save writes origin pasted; text without a grammar heading sits under ## Transcript", async () => {
    const c = await setup("paste@example.com");
    try {
      const out = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "  We talked about the team.  " }, NOW));
      const row = (await latest(c.s, c.oppId, out.key))!;
      expect(row.origin).toBe("pasted");
      expect(row.bodyMd.trim()).toBe("## Transcript\n\nWe talked about the team.");
      expect((await c.s.debrief.getById(out.debriefId))!.input).toBe("text");
    } finally {
      await c.close();
    }
  });

  it("form plus text writes one version, form first", async () => {
    const c = await setup("both@example.com");
    try {
      const out = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: "Raw notes here." }, NOW));
      expect(await c.s.artifact.listVersions({ opportunityId: c.oppId }, out.key)).toHaveLength(1);
      const body = (await latest(c.s, c.oppId, out.key))!.bodyMd;
      expect(body.indexOf("## Asked")).toBeGreaterThan(-1);
      expect(body.indexOf("## Asked")).toBeLessThan(body.indexOf("## Transcript"));
      expect(body).toContain("Raw notes here.");
      expect(out.version).toBe(1);
    } finally {
      await c.close();
    }
  });

  it("a second form save for the same stage versions the same document and keeps one debrief row", async () => {
    const c = await setup("second@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      const second = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: { ...FORM, rating: 2 }, text: null }, NOW));
      expect(second.key).toBe(first.key);
      expect(second.debriefId).toBe(first.debriefId);
      expect(await c.s.debrief.listForOpportunity(c.oppId)).toHaveLength(1);
      expect((await latest(c.s, c.oppId, first.key))!.bodyMd).toContain("2/5");
    } finally {
      await c.close();
    }
  });

  it("another stage with the same label gets key -2", async () => {
    const c = await setup("clash@example.com");
    try {
      await c.s.stage.update(c.manager.id, { label: "Recruiter screen" });
      const a = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      const b = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.manager.id, form: FORM, text: null }, NOW));
      expect(a.key).toBe("debrief-recruiter-screen");
      expect(b.key).toBe("debrief-recruiter-screen-2");
    } finally {
      await c.close();
    }
  });

  it("formAbove: true puts the form above the existing text as a forked version", async () => {
    const c = await setup("above@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "Long notes about the call." }, NOW));
      const second = expectOk(
        await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null, formAbove: true }, NOW),
      );
      expect(second.key).toBe(first.key);
      expect(second.version).toBe(2);
      const v2 = (await latest(c.s, c.oppId, first.key))!;
      expect(v2.origin).toBe("manual");
      expect(v2.bodyMd.indexOf("## Asked")).toBeLessThan(v2.bodyMd.indexOf("Long notes about the call."));
      expect(v2.bodyMd).toContain("## Transcript");
      expect(await c.s.debrief.listForOpportunity(c.oppId)).toHaveLength(2);
    } finally {
      await c.close();
    }
  });

  it("a form save over pasted notes keeps them below the form as a new version", async () => {
    const c = await setup("keep@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "Notes from the call." }, NOW));
      const second = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      expect(second.version).toBe(first.version + 1);
      const v2 = (await latest(c.s, c.oppId, first.key))!;
      expect(v2.bodyMd.indexOf("## Asked")).toBeLessThan(v2.bodyMd.indexOf("Notes from the call."));
    } finally {
      await c.close();
    }
  });

  it("empty input returns empty; text over 1 MiB returns too_large; a Saved stage returns stage_not_allowed; another job's stage returns stage_not_found", async () => {
    const c = await setup("refuse@example.com");
    try {
      expectFail(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "   " }, NOW), "empty");
      expectFail(
        await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: { rating: null, asked: [], followUps: [], next: null, anything: null }, text: null }, NOW),
        "empty",
      );
      expectFail(
        await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "a".repeat(MAX_DEBRIEF_TEXT_BYTES + 1) }, NOW),
        "too_large",
      );
      expectFail(await saveDebriefDocument(c.s, c.oppId, { stageId: c.saved.id, form: FORM, text: null }, NOW), "stage_not_allowed");
      const other = expectOk(await createOpportunity(c.s, { companyName: "Other Co", roleTitle: "Designer" }));
      const otherStage = (await c.s.stage.listForOpportunity(other.id)).find((st) => st.kind === "recruiter_screen")!;
      expectFail(await saveDebriefDocument(c.s, c.oppId, { stageId: otherStage.id, form: FORM, text: null }, NOW), "stage_not_found");
      expect(await c.s.debrief.listForOpportunity(c.oppId)).toHaveLength(0);
    } finally {
      await c.close();
    }
  });
});

describe("appendTranscript", () => {
  it("adds ## Transcript to the latest version as a new version and each version gets its own debrief row", async () => {
    const c = await setup("append@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      const out = expectOk(await c.s.transaction((tx) => appendTranscript(tx, c.oppId, first.key, "Me: hello.", "pasted", NOW)));
      expect(out.version).toBe(2);
      const v2 = (await latest(c.s, c.oppId, first.key))!;
      expect(v2.bodyMd).toContain("## Asked");
      expect(v2.bodyMd).toMatch(/\n\n## Transcript\n\nMe: hello\.$/);
      expect(v2.title).toBe("Debrief: Recruiter screen");
      // A second transcript goes after the first, under the same heading.
      expectOk(await c.s.transaction((tx) => appendTranscript(tx, c.oppId, first.key, "Me: again.", "pasted", NOW)));
      const v3 = (await latest(c.s, c.oppId, first.key))!;
      expect(v3.bodyMd.match(/## Transcript/g)).toHaveLength(1);
      expect(v3.bodyMd).toMatch(/Me: hello\.\n\nMe: again\.$/);
      // Ingest keeps one row per version of the document; the newest one points at the newest version.
      const rows = await c.s.debrief.listForDocument(c.oppId, first.key);
      expect(rows).toHaveLength(3);
      expect(rows[rows.length - 1]).toMatchObject({ artifactId: v3.id, artifactVersion: 3 });
      expectFail(await c.s.transaction((tx) => appendTranscript(tx, c.oppId, "nope", "x", "pasted", NOW)), "artifact_not_found");
    } finally {
      await c.close();
    }
  });

  it("a generated transcript's title says transcribed", async () => {
    const c = await setup("generated@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      expectOk(await c.s.transaction((tx) => appendTranscript(tx, c.oppId, first.key, "Me: hello.", "generated", NOW)));
      const row = (await latest(c.s, c.oppId, first.key))!;
      expect(row.origin).toBe("generated");
      expect(row.title).toBe("Debrief: Recruiter screen (transcribed)");
    } finally {
      await c.close();
    }
  });
});

describe("setDebriefStage", () => {
  it("moves the document to the stage with no new version and re-ingests", async () => {
    const c = await setup("move@example.com");
    try {
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      expectOk(await setDebriefStage(c.s, c.oppId, first.debriefId, c.manager.id, NOW));
      expect(await c.s.artifact.listVersions({ opportunityId: c.oppId }, first.key)).toHaveLength(1);
      expect((await latest(c.s, c.oppId, first.key))!.stageId).toBe(c.manager.id);
      const debrief = (await c.s.debrief.getById(first.debriefId))!;
      expect(debrief.stageId).toBe(c.manager.id);
      const suggestions = await c.s.debriefSuggestion.listForDebriefs([first.debriefId]);
      // The form's accepted rows follow the document to its new stage.
      const live = suggestions.filter((x) => x.status !== "superseded");
      expect(live.length).toBeGreaterThan(0);
      expect(live.every((x) => x.stageId === c.manager.id)).toBe(true);

      expectFail(await setDebriefStage(c.s, c.oppId, first.debriefId, c.saved.id, NOW), "stage_not_allowed");
      expectFail(await setDebriefStage(c.s, c.oppId, first.debriefId, "00000000-0000-0000-0000-000000000000", NOW), "stage_not_found");
      expectFail(await setDebriefStage(c.s, c.oppId, "00000000-0000-0000-0000-000000000000", c.manager.id, NOW), "not_found");
    } finally {
      await c.close();
    }
  });

  it("moves every debrief of a document with two versions", async () => {
    const c = await setup("twoversions@example.com");
    try {
      expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: null, text: "Notes from the call." }, NOW));
      const second = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form: FORM, text: null }, NOW));
      const rows = await c.s.debrief.listForDocument(c.oppId, second.key);
      expect(rows).toHaveLength(2);
      expectOk(await setDebriefStage(c.s, c.oppId, second.debriefId, c.manager.id, NOW));
      const after = await c.s.debrief.listForDocument(c.oppId, second.key);
      expect(after.every((d) => d.stageId === c.manager.id)).toBe(true);
    } finally {
      await c.close();
    }
  });

  it("keeps the debrief's own input and its decided suggestions when it moves, with no repeats", async () => {
    const c = await setup("decided@example.com");
    try {
      const form = { ...FORM, asked: [...FORM.asked, { text: "What is your salary range?", outcome: "wobbled" as const }] };
      const first = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form, text: null }, NOW));
      const before = await c.s.debriefSuggestion.listForDebriefs([first.debriefId]);
      const asked = before.filter((r) => r.kind === "asked");
      expect(asked).toHaveLength(2);
      await c.s.debriefSuggestion.update(asked[1].id, { status: "rejected" });
      // A pending row the move must supersede.
      await c.s.debriefSuggestion.insertMany([
        { debriefId: first.debriefId, opportunityId: c.oppId, stageId: c.recruiter.id, position: 99, kind: "follow_up", analyzer: "parser", payload: { v: 1, text: "Send the deck", dueOn: null }, warnings: [], fingerprint: "abcdef0123456789", status: "pending" },
      ]);

      expectOk(await setDebriefStage(c.s, c.oppId, first.debriefId, c.manager.id, NOW));

      expect((await c.s.debrief.getById(first.debriefId))!.input).toBe("form");
      const after = await c.s.debriefSuggestion.listForDebriefs((await c.s.debrief.listForDocument(c.oppId, first.key)).map((d) => d.id));
      const live = after.filter((r) => r.status !== "superseded");
      expect(live.every((r) => r.stageId === c.manager.id)).toBe(true);
      expect(live.filter((r) => r.kind === "asked" && r.status === "accepted")).toHaveLength(1);
      expect(live.filter((r) => r.kind === "asked" && r.status === "rejected")).toHaveLength(1);
      expect(live.filter((r) => r.kind === "asked")).toHaveLength(2);
      expect(live.filter((r) => r.status === "pending")).toHaveLength(0);
      expect(after.find((r) => r.fingerprint === "abcdef0123456789")!.status).toBe("superseded");
      expect(new Set(live.map((r) => r.fingerprint)).size).toBe(live.length);
    } finally {
      await c.close();
    }
  });

  it("sets the stage of a stageless pasted debrief and keeps its accepted row", async () => {
    const c = await setup("stageless@example.com");
    try {
      const body = '# Debrief\n\n## Asked\n\n- "Why this company?"\n  - **Went:** held\n';
      const { upsertArtifacts } = await import("@/lib/artifacts/upsert");
      expectOk(await upsertArtifacts(c.s, c.oppId, [{ key: "debrief-loose", kind: "debrief", title: "Loose", scope: "opportunity", stage: null, bodyMd: body }], { origin: "pasted", now: NOW }));
      const debrief = (await c.s.debrief.listForOpportunity(c.oppId))[0];
      expect(debrief.input).toBe("text");
      const [row] = await c.s.debriefSuggestion.listForDebriefs([debrief.id]);
      await c.s.debriefSuggestion.update(row.id, { status: "accepted", decidedAt: NOW });

      expectOk(await setDebriefStage(c.s, c.oppId, debrief.id, c.recruiter.id, NOW));

      const after = await c.s.debriefSuggestion.listForDebriefs((await c.s.debrief.listForOpportunity(c.oppId)).map((d) => d.id));
      const asked = after.filter((r) => r.kind === "asked" && r.status !== "superseded");
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({ id: row.id, status: "accepted", stageId: c.recruiter.id });
      expect((await c.s.debrief.getById(debrief.id))!.stageId).toBe(c.recruiter.id);
    } finally {
      await c.close();
    }
  });

  it("retires a decided move and a decided waiting follow-up when the stage changes, and proposes them again", async () => {
    const c = await setup("bound@example.com");
    try {
      const { upsertArtifacts } = await import("@/lib/artifacts/upsert");
      const body = (next: string) => `# Debrief: Recruiter screen\n\n## Next steps\n\n**Next:** ${next}\n`;
      const put = (key: string, stageId: string, next: string) =>
        upsertArtifacts(c.s, c.oppId, [{ key, kind: "debrief", title: key, scope: "opportunity", stage: { id: stageId }, bodyMd: body(next) }], { origin: "pasted", now: NOW });
      expectOk(await put("debrief-recruiter-screen", c.recruiter.id, "next round"));
      expectOk(await put("debrief-waiting", c.recruiter.id, "waiting"));
      const rows = await c.s.debrief.listForOpportunity(c.oppId);
      const all = await c.s.debriefSuggestion.listForDebriefs(rows.map((r) => r.id));
      const move = all.find((r) => r.kind === "pipeline")!;
      const wait = all.find((r) => r.kind === "follow_up")!;
      await c.s.debriefSuggestion.update(move.id, { status: "accepted", decidedAt: NOW });
      await c.s.debriefSuggestion.update(wait.id, { status: "rejected", decidedAt: NOW });
      const moveDebrief = rows.find((r) => r.artifactKey === "debrief-recruiter-screen")!;
      const waitDebrief = rows.find((r) => r.artifactKey === "debrief-waiting")!;

      expectOk(await setDebriefStage(c.s, c.oppId, moveDebrief.id, c.manager.id, NOW));
      // Another stage, so the first move's fresh proposal is not replaced by this debrief's.
      const portfolio = (await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.kind === "portfolio_case")!;
      expectOk(await setDebriefStage(c.s, c.oppId, waitDebrief.id, portfolio.id, NOW));

      const after = await c.s.debriefSuggestion.listForDebriefs((await c.s.debrief.listForOpportunity(c.oppId)).map((r) => r.id));
      expect(after.find((r) => r.id === move.id)!.status).toBe("superseded");
      expect(after.find((r) => r.id === wait.id)!.status).toBe("superseded");
      const pendingMoves = after.filter((r) => r.kind === "pipeline" && r.status === "pending");
      expect(pendingMoves).toHaveLength(1);
      expect(pendingMoves[0]).toMatchObject({ stageId: c.manager.id });
      expect((pendingMoves[0].payload as { kind: string }).kind).toBe("portfolio_case");
      const pendingWaits = after.filter((r) => r.kind === "follow_up" && r.status === "pending");
      expect(pendingWaits).toHaveLength(1);
      expect((pendingWaits[0].payload as { text: string }).text).toBe(`Follow up on ${portfolio.label}`);
    } finally {
      await c.close();
    }
  });
});
