import type { Scoped, StageRow } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { writeManualVersion } from "@/lib/artifacts/manual";
import { applyUpserts, type UpsertContext } from "@/lib/artifacts/upsert";
import { utf8Bytes } from "@/lib/artifacts/normalize";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { StageStatus } from "@/lib/pipeline/values";
import { debriefKeyFor } from "./keys";
import { fingerprintOf, targetOf } from "./fingerprint";
import { composeBody, quickFormSchema, renderDebrief, type QuickForm } from "./render";
import { MAX_DEBRIEF_TEXT_BYTES, type DebriefInput, type DebriefVia } from "./values";

export type SaveDebriefInput = {
  stageId: string | null;
  form: QuickForm | null;
  text: string | null;
  // Put the form's sections above the text the document already holds.
  formAbove?: boolean;
};

const NOT_OFFERED: readonly StageKind[] = ["saved", "applied"];
const TRANSCRIBED = " (transcribed)";
const TRANSCRIPT_HEADING = /^##[ \t]+transcript[ \t]*$/im;
// The title line a rendered form carries; a form added above existing text brings its own.
const OWN_TITLE = /^# Debrief:[^\n]*\n+/;
const NOT_READ = "The debrief was saved, but it could not be read into suggestions. Open the document to retry.";

const VIA_BY_INPUT: Record<DebriefInput, DebriefVia> = { form: "form", text: "paste", audio: "transcript", push: "push" };

const titleFor = (label: string, transcribed = false) =>
  `Debrief: ${label.replace(/\s+/g, " ").trim()}${transcribed ? TRANSCRIBED : ""}`;

async function contextFor(
  tx: Scoped,
  opportunityId: string,
): Promise<{ context: UpsertContext; stages: StageRow[] } | null> {
  const opportunity = await tx.opportunity.lockById(opportunityId);
  if (!opportunity) return null;
  const stages = await tx.stage.listForOpportunity(opportunityId);
  return { context: { opportunity, companyId: opportunity.companyId, stages }, stages };
}

function checkStage(
  stages: StageRow[],
  stageId: string | null,
): Result<StageRow, "stage_not_found" | "stage_not_allowed"> {
  const stage = stageId ? stages.find((st) => st.id === stageId) : undefined;
  if (!stage) return fail("stage_not_found", "That interview is not on this job.");
  if (NOT_OFFERED.includes(stage.kind)) return fail("stage_not_allowed", "Saved and Applied have no interview to debrief.");
  return ok(stage);
}

async function debriefIdOf(tx: Scoped, opportunityId: string, key: string, artifactId: string): Promise<string | null> {
  const byArtifact = await tx.debrief.findByArtifactId(artifactId);
  if (byArtifact) return byArtifact.id;
  const rows = await tx.debrief.listForDocument(opportunityId, key);
  return rows.length > 0 ? rows[rows.length - 1].id : null;
}

export async function saveDebriefDocument(
  s: Scoped,
  opportunityId: string,
  input: SaveDebriefInput,
  now: Date = new Date(),
): Promise<
  Result<
    { debriefId: string; key: string; version: number },
    "not_found" | "stage_not_found" | "stage_not_allowed" | "empty" | "too_large" | "invalid"
  >
> {
  const text = (input.text ?? "").trim();
  if (utf8Bytes(text) > MAX_DEBRIEF_TEXT_BYTES) return fail("too_large", "Keep the notes under 1 MiB.");

  let form: QuickForm | null = null;
  if (input.form) {
    const parsed = quickFormSchema.safeParse(input.form);
    if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "The form is not valid.");
    form = parsed.data;
  }
  // The label does not change whether the form renders anything.
  const hasForm = form !== null && renderDebrief(form, { stageLabel: "x" }) !== "";
  if (!hasForm && text === "") return fail("empty", "Fill in the form or add notes first.");

  return s.transaction(async (tx) => {
    const loaded = await contextFor(tx, opportunityId);
    if (!loaded) return fail("not_found", "This job no longer exists.");
    const checked = checkStage(loaded.stages, input.stageId);
    if (!checked.ok) return checked;
    const stage = checked.data;

    const latestDocs = await tx.artifact.listLatestForOpportunity(opportunityId);
    // One document per stage: a document already on this stage keeps its key.
    const existingMeta = latestDocs.find((d) => d.kind === "debrief" && d.stageId === stage.id);
    const key = existingMeta?.key ?? debriefKeyFor(stage, latestDocs);
    const ref = { opportunityId };
    const existing = existingMeta ? await tx.artifact.getLatest(ref, key) : null;
    const title = titleFor(stage.label);

    if (!hasForm) {
      const outcome = await applyUpserts(
        tx,
        loaded.context,
        [{ key, kind: "debrief", title, scope: "opportunity", stage: { id: stage.id }, bodyMd: composeBody({ formMd: null, text }) }],
        { origin: "pasted", dryRun: false, now },
      );
      const result = outcome.results[0];
      const row = await tx.artifact.getLatest(ref, key);
      if (!result || !row) return fail("invalid", "The notes could not be saved.");
      const debriefId = await debriefIdOf(tx, opportunityId, key, row.id);
      return debriefId ? ok({ debriefId, key, version: result.version }) : fail("invalid", NOT_READ);
    }

    const formMd = renderDebrief(form!, { stageLabel: stage.label });
    // Only a version the form itself wrote is edited in place. Pasted or
    // pushed text is kept: the form goes above it as a new version.
    const above = existing !== null && (input.formAbove === true || existing.origin !== "manual");
    const textPart = above
      ? [existing!.bodyMd.replace(OWN_TITLE, "").trim(), text].filter((p) => p !== "").join("\n\n")
      : text;
    const written = await writeManualVersion(
      tx,
      opportunityId,
      {
        key,
        kind: "debrief",
        title,
        stageId: stage.id,
        bodyMd: composeBody({ formMd, text: textPart }),
        fork: above,
        via: "form",
      },
      now,
    );
    if (!written.ok) return fail(written.code, written.message);
    const debriefId = await debriefIdOf(tx, opportunityId, key, written.data.artifactId);
    return debriefId ? ok({ debriefId, key, version: written.data.version }) : fail("invalid", NOT_READ);
  });
}

// Adds a transcript to the latest version of a document as a new version.
// The caller passes its transaction.
export async function appendTranscript(
  tx: Scoped,
  opportunityId: string,
  key: string,
  transcript: string,
  origin: "generated" | "pasted",
  now: Date,
): Promise<Result<{ version: number; artifactId: string }, "not_found" | "artifact_not_found">> {
  const loaded = await contextFor(tx, opportunityId);
  if (!loaded) return fail("not_found", "This job no longer exists.");
  const latest = await tx.artifact.getLatest({ opportunityId }, key);
  if (!latest || latest.kind !== "debrief") return fail("artifact_not_found", "That debrief document does not exist.");

  const text = transcript.trim();
  if (text === "") return ok({ version: latest.version, artifactId: latest.id });

  const base = latest.bodyMd.trimEnd();
  const bodyMd = TRANSCRIPT_HEADING.test(base) ? `${base}\n\n${text}\n` : `${base}\n\n## Transcript\n\n${text}\n`;
  const plain = latest.title.endsWith(TRANSCRIBED) ? latest.title.slice(0, -TRANSCRIBED.length) : latest.title;
  const title = origin === "generated" ? `${plain}${TRANSCRIBED}` : latest.title;

  await applyUpserts(
    tx,
    loaded.context,
    [{ key, kind: "debrief", title, scope: "opportunity", stage: latest.stageId ? { id: latest.stageId } : null, bodyMd }],
    { origin, dryRun: false, now },
  );
  const row = await tx.artifact.getLatest({ opportunityId }, key);
  if (!row) return fail("artifact_not_found", "That debrief document does not exist.");
  return ok({ version: row.version, artifactId: row.id });
}

// Moves a debrief to another stage without a new version: the same body goes
// through the paste path, which plans a metadata-only update and re-ingests.
export async function setDebriefStage(
  s: Scoped,
  opportunityId: string,
  debriefId: string,
  stageId: string,
  now: Date = new Date(),
): Promise<Result<null, "not_found" | "stage_not_found" | "stage_not_allowed">> {
  return s.transaction(async (tx) => {
    const loaded = await contextFor(tx, opportunityId);
    if (!loaded) return fail("not_found", "This job no longer exists.");
    const debrief = await tx.debrief.getById(debriefId);
    if (!debrief || debrief.opportunityId !== opportunityId) return fail("not_found", "This debrief no longer exists.");
    const checked = checkStage(loaded.stages, stageId);
    if (!checked.ok) return checked;
    const latest = await tx.artifact.getLatest({ opportunityId }, debrief.artifactKey);
    if (!latest) return fail("not_found", "This debrief has no document yet.");

    // Decisions follow the debrief to its new stage: the re-read dedupes on
    // fingerprints, which include the stage.
    const documentIds = (await tx.debrief.listForDocument(opportunityId, latest.key)).map((d) => d.id);
    const decided = (await tx.debriefSuggestion.listForDebriefs(documentIds)).filter(
      (r) => r.status === "accepted" || r.status === "rejected",
    );
    const newStage = checked.data;
    for (const row of decided) {
      const oldStage = loaded.stages.find((st) => st.id === row.stageId) ?? null;
      const oldTarget = targetOf(row, { stage: oldStage, stages: loaded.stages });
      const newTarget = targetOf(row, { stage: newStage, stages: loaded.stages });
      // A suggestion made for the old stage (a move to its following stage,
      // the waiting follow-up) is retired; the re-read proposes it for the new one.
      if (oldTarget !== newTarget) {
        await tx.debriefSuggestion.update(row.id, { status: "superseded" });
        continue;
      }
      await tx.debriefSuggestion.update(row.id, {
        stageId,
        fingerprint: fingerprintOf({ kind: row.kind, stageId, target: newTarget }),
      });
    }
    // Every debrief of the document moves, or the old stage would still list
    // an earlier version as its debrief.
    for (const id of documentIds) await tx.debrief.update(id, { stageId });

    await applyUpserts(
      tx,
      loaded.context,
      [
        {
          key: latest.key,
          kind: "debrief",
          title: titleFor(checked.data.label, latest.title.endsWith(TRANSCRIBED)),
          scope: "opportunity",
          stage: { id: stageId },
          bodyMd: latest.bodyMd,
        },
      ],
      { origin: "pasted", dryRun: false, now, via: VIA_BY_INPUT[debrief.input] },
    );
    return ok(null);
  });
}

// The stage a new debrief opens on: the latest interview that already
// happened and has no debrief, else the job's current stage. Saved and
// Applied are never offered.
export function defaultDebriefStage(
  stages: { id: string; kind: StageKind; scheduledAt: Date | null; status: StageStatus }[],
  currentStageId: string,
  debriefedStageIds: ReadonlySet<string>,
  now: Date,
): string | null {
  const offered = stages.filter((st) => !NOT_OFFERED.includes(st.kind));
  const passed = offered
    .filter((st) => st.status !== "skipped" && st.scheduledAt !== null && st.scheduledAt <= now && !debriefedStageIds.has(st.id))
    .sort((a, b) => b.scheduledAt!.getTime() - a.scheduledAt!.getTime());
  if (passed.length > 0) return passed[0].id;
  return offered.find((st) => st.id === currentStageId)?.id ?? null;
}
