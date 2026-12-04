import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { pasteArtifact } from "@/lib/artifacts/paste";
import type { ArtifactKind } from "@/lib/artifacts/kinds";
import type { BridgeDeps } from "@/lib/bridge/auth";
import { writeDocument } from "@/lib/mcp/tools/write-document";
import type { ToolContext } from "@/lib/mcp/registry";
import { speakItemKey } from "@/lib/speak/keys";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const V1 = "## Words\n- suite | SWEET\n- colleague | COL-league\n- hierarchy | HI-er-ar-chy\n";
const V2 = "## Words\n- suite | SWEET\n- colleague | COL-league | Two beats.\n- hierarchies | HI-er-ar-chies\n";

async function setup() {
  const { db, close } = await makeTestDb();
  const u = await createTestUser(db, "speak-rebuild@example.com");
  const s = scoped(db, u.id);
  const company = await s.company.insert({ name: "Quartzline Energy", nameKey: "quartzline energy" });
  const opp = await s.opportunity.insert({ companyId: company.id, slug: "quartzline-staff", roleTitle: "Staff Designer", postingMd: "B" });
  return { db, close, u, s, opp };
}

async function paste(s: Scoped, opportunityId: string, kind: ArtifactKind, bodyMd: string, first: boolean) {
  const target = first ? { mode: "new" as const } : { mode: "version" as const, scope: "opportunity" as const, key: "speaking-sheet" };
  const out = await pasteArtifact(s, opportunityId, { target, title: "Speaking sheet", kind, stageId: null, bodyMd }, NOW);
  if (!out.ok) throw new Error(out.message);
}

describe("speaking sheet rebuild", () => {
  it("a new sheet version keeps checks on unchanged lines", async () => {
    const { close, s, opp } = await setup();
    try {
      await paste(s, opp.id, "speaking_sheet", V1, true);
      expect((await s.speakItem.listAll()).map((r) => r.text)).toEqual(["suite", "colleague", "hierarchy"]);
      await s.speakCheck.set(speakItemKey("word", "colleague"), true, NOW);
      await s.speakCheck.set(speakItemKey("word", "hierarchy"), true, NOW);
      await paste(s, opp.id, "speaking_sheet", V2, false);
      const rows = await s.speakItem.listAll();
      expect(rows.map((r) => r.text)).toEqual(["suite", "colleague", "hierarchies"]);
      expect(rows.every((r) => r.artifactVersion === 2)).toBe(true);
      const checks = await s.speakCheck.listKeys();
      const checked = rows.filter((r) => checks.has(r.itemKey)).map((r) => r.text);
      expect(checked).toEqual(["colleague"]);
    } finally {
      await close();
    }
  });

  it("pushing a question bank writes no speak items", async () => {
    const { close, s, opp } = await setup();
    try {
      await paste(s, opp.id, "question_bank", '### 1. "Tell me about yourself"\n\n**Say:** I design tools for grid operators.\n', true);
      expect(await s.speakItem.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("write_document with kind speaking_sheet stores its items", async () => {
    const { db, close, u, s } = await setup();
    try {
      const deps: BridgeDeps = { db, now: () => NOW, revalidate: () => {}, requestId: () => "req" };
      const ctx: ToolContext = { s, deps, requestId: "req-t", now: NOW };
      const out = await writeDocument.handler(
        ctx,
        writeDocument.input.parse({ slug: "quartzline-staff", key: "speaking-sheet", kind: "speaking_sheet", body_md: "## Fixes\n- Um, we kind of shipped -> We shipped.\n" }),
      );
      expect(out).toMatchObject({ ok: true, structured: { status: "created", warnings: [] } });
      expect((await scoped(db, u.id).speakItem.listAll()).map((r) => [r.kind, r.detail, r.text])).toEqual([["fix", "Um, we kind of shipped", "We shipped."]]);
    } finally {
      await close();
    }
  });
});
