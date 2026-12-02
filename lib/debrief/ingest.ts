import type { ArtifactMeta, ArtifactRow, DebriefRow, Scoped, StageRow } from "@/lib/db/scoped";
import type { DebriefSuggestionFields } from "@/lib/db/scoped";
import { parsePreferences } from "@/lib/preferences/schema";
import { addZonedDays, zonedDate } from "@/lib/time/zone";
import { LIBRARY_BODY_MAX, LIBRARY_TITLE_MAX } from "@/lib/library/items";
import { fingerprintOf } from "./fingerprint";
import { parseDebrief, type ParsedAsk, type ParsedDebrief } from "./grammar";
import { questionKeyOf } from "./keys";
import { logDebrief } from "./log";
import { LIBRARY_APPEND_MIN, dice, matchAsk, type MatchCandidate, type MatchResult } from "./match";
import { proposeMark } from "./marks-map";
import {
  parsePayload,
  type AskedPayload,
  type FollowUpPayload,
  type LibraryPayload,
  type OutcomePayload,
  type PipelinePayload,
  type SuggestionPayload,
} from "./payload";
import {
  currentMarks,
  listBankQuestions,
  listLibraryItems,
  type BankQuestion,
  type LibraryItemLite,
} from "./prep-port";
import {
  ASKED_BANK_KEY,
  INTERVIEW_KINDS,
  type DebriefAnalyzer,
  type DebriefInput,
  type DebriefVia,
  type MarkLevel,
  type SuggestionKind,
  type SuggestionWarning,
} from "./values";

export type IngestResult = { debriefId: string; created: number; dropped: number; superseded: number };

const INPUT_BY_VIA: Record<DebriefVia, DebriefInput> = {
  form: "form",
  paste: "text",
  transcript: "audio",
  push: "push",
  edit: "text",
};

type Candidate = {
  kind: SuggestionKind;
  payload: SuggestionPayload;
  target: string;
  quote?: string | null;
  warnings?: SuggestionWarning[];
  questionKey?: string | null;
};

type PrepContext = {
  bank: BankQuestion[];
  library: LibraryItemLite[];
  metas: ArtifactMeta[];
  marks: Map<string, MarkLevel>;
};

const collapse = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max).trimEnd() : text);

async function readPrepContext(tx: Scoped, opportunityId: string): Promise<PrepContext> {
  const bank = await listBankQuestions(tx, opportunityId);
  const library = await listLibraryItems(tx);
  const metas = await tx.artifact.listLatestForOpportunity(opportunityId);
  const marks = await currentMarks(tx, opportunityId, bank.map((q) => q.questionKey));
  return { bank, library, metas, marks };
}

function askCandidates(ctx: PrepContext): MatchCandidate[] {
  const fromBank = ctx.bank.map<MatchCandidate>((q) => ({
    questionKey: q.questionKey,
    text: q.text,
    source: "bank",
    artifactKey: q.artifactKey,
    number: q.number,
    section: q.section,
    bankTitle: q.bankTitle,
    stageId: q.stageId,
  }));
  const fromLibrary = ctx.library
    .filter((item) => item.questionKey !== null)
    .map<MatchCandidate>((item) => ({
      questionKey: item.questionKey!,
      text: item.title,
      source: "library",
      artifactKey: null,
      number: null,
      section: null,
      bankTitle: null,
      stageId: null,
    }));
  return [...fromBank, ...fromLibrary];
}

// Equal normalized text is the same question, whatever the word overlap says.
function matchOne(text: string, candidates: MatchCandidate[]): MatchResult {
  const key = questionKeyOf(text);
  const same = candidates.find((c) => c.questionKey === key);
  if (same) return { questionKey: key, candidate: same, similarity: 1, lowMatch: false, candidates: [] };
  return matchAsk(text, candidates);
}

// Where a new question would go: the bank on the next interview stage, else
// the debriefed stage's, else the newest bank, else the shared document.
function chooseBankKey(stages: StageRow[], stage: StageRow | null, metas: ArtifactMeta[]): string {
  const banks = metas.filter((m) => m.kind === "question_bank");
  const newest = (list: ArtifactMeta[]) =>
    [...list].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.key.localeCompare(b.key))[0];
  const next = stage
    ? stages.find(
        (st) =>
          st.position > stage.position &&
          st.status !== "skipped" &&
          (INTERVIEW_KINDS as readonly string[]).includes(st.kind),
      )
    : undefined;
  const onNext = next ? banks.filter((b) => b.stageId === next.id) : [];
  const onThis = stage ? banks.filter((b) => b.stageId === stage.id) : [];
  const pick = [onNext, onThis, banks].map(newest).find((m) => m !== undefined);
  return pick?.key ?? ASKED_BANK_KEY;
}

function summaryOf(parsed: ParsedDebrief): string {
  const notes = parsed.notes
    .split("\n")
    .filter((line) => !/^##\s+Anything else\s*$/i.test(line.trim()))
    .join("\n")
    .trim();
  const missed = parsed.didNotLand.length > 0 ? `Did not land:\n${parsed.didNotLand.map((l) => `- ${l}`).join("\n")}` : "";
  return [notes, missed].filter((part) => part !== "").join("\n\n");
}

function buildCandidates(input: {
  parsed: ParsedDebrief;
  ctx: PrepContext;
  stages: StageRow[];
  stage: StageRow | null;
  occurredAt: Date;
  timeZone: string;
  followUpDays: number;
}): Candidate[] {
  const { parsed, ctx, stages, stage, occurredAt, timeZone, followUpDays } = input;
  const candidates = askCandidates(ctx);
  const bankByPlace = new Map(ctx.bank.map((q) => [`${q.artifactKey}#${q.number}`, q]));
  const bankKey = chooseBankKey(stages, stage, ctx.metas);
  const transcript = parsed.transcript && parsed.transcript !== "" ? collapse(parsed.transcript) : null;

  const asked: Candidate[] = [];
  const answers: Candidate[] = [];
  for (const ask of parsed.asked) {
    const m = matchOne(ask.text, candidates);
    const hit = m.candidate;
    const inBank = hit?.source === "bank" ? hit : null;
    const warnings: SuggestionWarning[] = [...ask.warnings];
    if (m.lowMatch) warnings.push("low_match");

    let quote: string | null = null;
    if (ask.quote && transcript !== null) {
      if (transcript.includes(collapse(ask.quote))) quote = ask.quote;
      else warnings.push("quote_not_found");
    }

    // Prep's marks writer rejects a key that is not in a bank.
    const current = inBank ? (ctx.marks.get(inBank.questionKey) ?? null) : null;
    const payload: AskedPayload = {
      v: 1,
      askedText: ask.text,
      outcome: ask.outcome,
      reason: ask.why ? clip(ask.why, 2000) : null,
      match: hit
        ? { questionKey: hit.questionKey, artifactKey: hit.artifactKey, number: hit.number, questionText: hit.text, similarity: m.similarity }
        : null,
      candidates: m.candidates.map(({ candidate, similarity }) => ({
        questionKey: candidate.questionKey,
        questionText: candidate.text,
        number: candidate.number,
        similarity,
      })),
      markTo: inBank ? proposeMark(ask.outcome, current) : null,
      newQuestion: hit
        ? null
        : { question: ask.text, spine: ask.spine ? clip(ask.spine, 500) : null, say: ask.said ? clip(ask.said, LIBRARY_BODY_MAX) : null, bankKey },
    };
    asked.push({ kind: "asked", payload, target: m.questionKey, quote, warnings, questionKey: m.questionKey });

    const place = inBank ? bankByPlace.get(`${inBank.artifactKey}#${inBank.number}`) : undefined;
    if (place?.unfilled && ask.outcome === "held" && ask.said) {
      answers.push(answerFor(place, ask));
    }
  }

  const stories = parsed.landed
    .filter((item) => item.title !== "")
    .map<Candidate>((item) => {
      const title = clip(item.title, LIBRARY_TITLE_MAX);
      const body = clip(item.text !== "" ? item.text : title, LIBRARY_BODY_MAX);
      const match = bestLibraryMatch(title, ctx.library);
      const payload: LibraryPayload = match
        ? { v: 1, mode: "append", itemId: match.id, kind: "story", title, bodyMd: body, questionKey: null, tags: [] }
        : { v: 1, mode: "create", itemId: null, kind: "story", title, bodyMd: body, questionKey: null, tags: [] };
      return { kind: "library", payload, target: title };
    });

  const followUps = parsed.followUps.map<Candidate>((f) => {
    const payload: FollowUpPayload = { v: 1, text: clip(f.text, 500), dueOn: f.dueOn };
    return { kind: "follow_up", payload, target: payload.text, warnings: f.warnings };
  });
  if (parsed.next?.kind === "waiting") {
    const dueOn = zonedDate(addZonedDays(occurredAt, followUpDays, timeZone), timeZone);
    const text = stage ? `Follow up on ${stage.label}` : "Follow up after the interview";
    followUps.push({ kind: "follow_up", payload: { v: 1, text, dueOn } satisfies FollowUpPayload, target: text });
  }

  const summaryMd = clip(summaryOf(parsed), 8000);
  const outcome: Candidate[] =
    parsed.rating !== null || summaryMd !== ""
      ? [
          {
            kind: "outcome",
            payload: { v: 1, rating: parsed.rating, summaryMd } satisfies OutcomePayload,
            target: summaryMd !== "" ? summaryMd : `rating ${parsed.rating}`,
          },
        ]
      : [];

  return [...asked, ...answers, ...stories, ...followUps, ...outcome, ...pipelineFor(parsed, stages, stage)];
}

function answerFor(question: BankQuestion, ask: ParsedAsk): Candidate {
  const payload: LibraryPayload = {
    v: 1,
    mode: "create",
    itemId: null,
    kind: "answer",
    title: clip(question.text, LIBRARY_TITLE_MAX),
    bodyMd: ask.said!,
    questionKey: question.questionKey,
    tags: [],
  };
  return { kind: "library", payload, target: payload.title, questionKey: question.questionKey };
}

function bestLibraryMatch(title: string, items: LibraryItemLite[]): LibraryItemLite | null {
  let best: { item: LibraryItemLite; score: number } | null = null;
  for (const item of items) {
    const score = dice(title, item.title);
    if (score >= LIBRARY_APPEND_MIN && (best === null || score > best.score)) best = { item, score };
  }
  return best?.item ?? null;
}

function pipelineFor(parsed: ParsedDebrief, stages: StageRow[], stage: StageRow | null): Candidate[] {
  const next = parsed.next;
  if (!next) return [];
  if (next.kind === "next_round") {
    if (!stage) return [];
    const following = stages.find((st) => st.position > stage.position && st.status !== "skipped");
    if (!following) return [];
    const payload: PipelinePayload = { v: 1, action: "move", kind: following.kind, reason: null };
    return [{ kind: "pipeline", payload, target: `move:${following.kind}` }];
  }
  if (next.kind === "rejected" || next.kind === "withdrawn") {
    const payload: PipelinePayload = { v: 1, action: "close", kind: null, reason: next.kind };
    return [{ kind: "pipeline", payload, target: `close:${next.kind}` }];
  }
  return [];
}

async function findOrWriteRow(
  tx: Scoped,
  row: ArtifactRow,
  opportunityId: string,
  via: DebriefVia,
  now: Date,
  stage: StageRow | null,
  fields: Pick<DebriefRow, "analyzer" | "rating" | "notesChars" | "transcriptChars">,
): Promise<DebriefRow> {
  const existing =
    (await tx.debrief.findByArtifactId(row.id)) ?? (await tx.debrief.findOpenForUpload(opportunityId, row.key));
  const shared = {
    stageId: row.stageId,
    artifactKey: row.key,
    artifactId: row.id,
    artifactVersion: row.version,
    status: "ready" as const,
    errorCode: null,
    occurredAt: stage?.scheduledAt ?? existing?.occurredAt ?? now,
    ...fields,
  };
  if (existing) {
    const updated = await tx.debrief.update(existing.id, shared);
    return updated ?? existing;
  }
  return tx.debrief.insert({ opportunityId, input: INPUT_BY_VIA[via], ...shared });
}

// Reads one version of a debrief document into suggestions. It runs on the
// caller's transaction and does not catch: the version hook holds the one
// savepoint and the one failure log, so a failed ingest never undoes a write.
// Prep is read before the first write, so a failed read changes nothing.
export async function ingestDebrief(
  tx: Scoped,
  row: ArtifactRow,
  via: DebriefVia,
  now: Date,
): Promise<IngestResult> {
  const opportunityId = row.opportunityId;
  if (!opportunityId) throw new Error("A debrief belongs to a job.");

  const stages = await tx.stage.listForOpportunity(opportunityId);
  const stage = stages.find((st) => st.id === row.stageId) ?? null;
  const parsed = parseDebrief(row.bodyMd);
  const previous = await tx.debrief.findByArtifactId(row.id);
  const analyzer: DebriefAnalyzer | null = parsed.hasGrammar ? "parser" : previous?.analyzer === "model" ? "model" : null;
  // Read Prep before anything is written: a failure here leaves no trace.
  const ctx = await readPrepContext(tx, opportunityId);
  const debrief = await findOrWriteRow(tx, row, opportunityId, via, now, stage, {
    analyzer,
    rating: parsed.rating,
    notesChars: parsed.notes.length,
    transcriptChars: parsed.transcript?.length ?? 0,
  });
  const codes = new Set<string>(parsed.problems.map((p) => p.code));
  const counts: Partial<Record<SuggestionKind, number>> = {};
  const finish = (result: IngestResult): IngestResult => {
    logDebrief({ debriefId: debrief.id, counts, analyzer, codes: [...codes].sort() });
    return result;
  };

  const profile = await tx.profile.get();
  const candidates = parsed.hasGrammar
    ? buildCandidates({
        parsed,
        ctx,
        stages,
        stage,
        occurredAt: debrief.occurredAt,
        timeZone: profile?.timezone ?? "UTC",
        followUpDays: parsePreferences(profile?.preferences).attention.followUpDays,
      })
    : [];

  // Supersede before reading decisions: a replaced row is no decision.
  const documentIds = (await tx.debrief.listForDocument(opportunityId, row.key)).map((d) => d.id);
  let superseded = await tx.debriefSuggestion.supersedePendingForDebriefs(documentIds);
  if (via === "form") superseded += await tx.debriefSuggestion.supersedeUnappliedForm(documentIds);
  if (row.stageId) superseded += await tx.debriefSuggestion.supersedePendingForStage(opportunityId, row.stageId);

  const decided = await tx.debriefSuggestion.listDecidedFingerprints(opportunityId);
  const seen = new Set<string>();
  const analyzerOfRows = via === "form" ? "form" : "parser";
  const startAt = (await tx.debriefSuggestion.maxPosition(debrief.id)) + 1;
  const rows: DebriefSuggestionFields[] = [];
  let dropped = 0;
  for (const candidate of candidates) {
    const checked = parsePayload(candidate.kind, candidate.payload);
    if (!checked.ok) {
      codes.add("invalid_payload");
      dropped += 1;
      continue;
    }
    const fingerprint = fingerprintOf({ kind: candidate.kind, stageId: row.stageId, target: candidate.target });
    if (decided.has(fingerprint) || seen.has(fingerprint)) {
      dropped += 1;
      continue;
    }
    seen.add(fingerprint);
    const warnings = [...new Set(candidate.warnings ?? [])];
    for (const w of warnings) codes.add(w);
    counts[candidate.kind] = (counts[candidate.kind] ?? 0) + 1;
    rows.push({
      debriefId: debrief.id,
      opportunityId,
      stageId: row.stageId,
      position: startAt + rows.length,
      kind: candidate.kind,
      analyzer: analyzerOfRows,
      payload: checked.data,
      quote: candidate.quote ?? null,
      warnings,
      questionKey: candidate.questionKey ?? null,
      fingerprint,
      status: via === "form" ? "accepted" : "pending",
      decidedAt: via === "form" ? now : null,
    });
  }
  const inserted = await tx.debriefSuggestion.insertMany(rows);
  return finish({ debriefId: debrief.id, created: inserted.length, dropped, superseded });
}
