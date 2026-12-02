import type { DebriefRow, DebriefSuggestionRow, Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { upsertAsked } from "@/lib/prep/asked";
import { appendAskedToBank, chooseBank, type NewBankQuestion } from "@/lib/prep/bank-append";
import { setNextAction } from "@/lib/pipeline/next-action";
import { moveOpportunity } from "@/lib/pipeline/move";
import { closeOpportunity } from "@/lib/pipeline/close";
import { appendStageOutcome } from "@/lib/pipeline/schedule";
import { recordDebriefApplied } from "@/lib/pipeline/debrief-event";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import { getActivePack } from "@/lib/packs/active";
import { columnFor, vocabularyOf } from "@/lib/packs/vocabulary";
import { formatDebriefDate, questionKeyOf } from "./keys";
import { composeNextAction } from "./next-action";
import {
  parsePayload,
  type AskedPayload,
  type FollowUpPayload,
  type LibraryPayload,
  type OutcomePayload,
  type PipelinePayload,
} from "./payload";
import { appendLibraryItem, createLibraryItem, setJobMark } from "./prep-port";
import { ASKED_BANK_KEY, type ApplyCounts, type ApplyError, type ApplyOutcome, type SuggestionKind } from "./values";

type Item<P> = { row: DebriefSuggestionRow; debrief: DebriefRow; payload: P };

type Buckets = {
  asked: Item<AskedPayload>[];
  library: Item<LibraryPayload>[];
  follow_up: Item<FollowUpPayload>[];
  outcome: Item<OutcomePayload>[];
  pipeline: Item<PipelinePayload>[];
};

const emptyCounts = (): ApplyCounts => ({
  marks: 0,
  asked: 0,
  newQuestions: 0,
  library: 0,
  followUps: 0,
  notes: 0,
  moves: 0,
  closes: 0,
});

// Writes every accepted, unapplied suggestion of the document the debrief
// belongs to, each through its owner, in one transaction. A target that is
// gone skips its row with a code; anything unexpected throws and rolls the
// whole transaction back.
export async function applyDebrief(
  s: Scoped,
  debriefId: string,
  now: Date = new Date(),
): Promise<Result<ApplyOutcome, "not_found" | "stage_required">> {
  return s.transaction(async (tx) => {
    const target = await tx.debrief.getById(debriefId);
    if (!target) return fail("not_found", "This debrief no longer exists.");
    const opportunity = await tx.opportunity.lockById(target.opportunityId);
    if (!opportunity) return fail("not_found", "This job no longer exists.");
    const rows = await tx.debrief.lockForDocument(opportunity.id, target.artifactKey);
    const newest = rows[rows.length - 1] ?? target;
    if (!newest.stageId) return fail("stage_required", "Choose which interview this debrief was for.");
    const stageId = newest.stageId;

    const stages = await tx.stage.listForOpportunity(opportunity.id);
    const stage = stages.find((st) => st.id === stageId);
    if (!stage) return fail("stage_required", "Choose which interview this debrief was for.");

    const debriefs = new Map(rows.map((r) => [r.id, r]));
    const suggestions = await tx.debriefSuggestion.listForDebriefs(rows.map((r) => r.id));
    const pending = suggestions.filter((r) => r.status === "accepted" && r.appliedAt === null);

    const outcome: ApplyOutcome = { counts: emptyCounts(), skipped: [], nextActionSet: false, added: [] };
    if (pending.length === 0) return ok(outcome);

    const { counts } = outcome;
    const appliedIds: string[] = [];
    const skip = async (row: DebriefSuggestionRow, code: ApplyError) => {
      await tx.debriefSuggestion.update(row.id, { applyError: code });
      outcome.skipped.push({ suggestionId: row.id, code });
    };
    const done = (row: DebriefSuggestionRow) => {
      appliedIds.push(row.id);
    };

    // An edit wins over what was proposed; one that no longer validates is skipped.
    const buckets: Buckets = { asked: [], library: [], follow_up: [], outcome: [], pipeline: [] };
    for (const row of pending) {
      const raw = row.editedPayload ?? row.payload;
      const owner = debriefs.get(row.debriefId) ?? newest;
      const parsed = parsePayload(row.kind, raw);
      if (!parsed.ok) {
        await skip(row, "invalid");
        continue;
      }
      (buckets[row.kind as SuggestionKind] as Item<unknown>[]).push({ row, debrief: owner, payload: parsed.data });
    }

    const profile = await tx.profile.get();
    const timeZone = profile?.timezone ?? "UTC";
    const company = await tx.company.getById(opportunity.companyId);
    const dateOf = (d: DebriefRow) => formatDebriefDate(d.occurredAt, timeZone);

    // Asks that match a bank question: the ask row and the mark.
    const newAsks: Item<AskedPayload>[] = [];
    const recordAsk = async (item: Item<AskedPayload>, questionKey: string): Promise<boolean> => {
      const { row, debrief, payload } = item;
      const written = await upsertAsked(tx, {
        opportunityId: opportunity.id,
        stageId,
        debriefId: debrief.id,
        suggestionId: row.id,
        questionKey,
        askedText: payload.askedText,
        outcome: payload.outcome,
        askedAt: debrief.occurredAt,
      });
      if (!written.ok) {
        await skip(row, "invalid");
        return false;
      }
      counts.asked += 1;
      done(row);
      return true;
    };

    for (const item of buckets.asked) {
      const { row, payload } = item;
      if (payload.newQuestion) {
        newAsks.push(item);
        continue;
      }
      const questionKey = payload.match?.questionKey ?? row.questionKey ?? questionKeyOf(payload.askedText);
      if (payload.match && payload.markTo) {
        const marked = await setJobMark(tx, {
          opportunityId: opportunity.id,
          questionKey: payload.match.questionKey,
          level: payload.markTo,
          markedAt: now,
        });
        if (!marked.ok) {
          await skip(row, marked.code === "invalid" ? "invalid" : "bank_gone");
          continue;
        }
        if (marked.data.changed) counts.marks += 1;
      }
      await recordAsk(item, questionKey);
    }

    const stageLabel = stage.label;
    for (const item of buckets.library) {
      const { row, debrief, payload } = item;
      if (payload.mode === "create") {
        const made = await createLibraryItem(tx, {
          kind: payload.kind,
          title: payload.title,
          bodyMd: payload.bodyMd,
          tags: payload.tags,
          questionKey: payload.questionKey,
          opportunityId: opportunity.id,
          artifactId: debrief.artifactId,
        });
        if (!made.ok) {
          await skip(row, "invalid");
          continue;
        }
      } else {
        if (!payload.itemId) {
          await skip(row, "invalid");
          continue;
        }
        const blockMd = `From the ${stageLabel} at ${company?.name ?? "this company"}, ${dateOf(debrief)}:\n\n${payload.bodyMd}`;
        const appended = await appendLibraryItem(tx, { itemId: payload.itemId, blockMd });
        if (!appended.ok) {
          await skip(row, "invalid");
          continue;
        }
      }
      counts.library += 1;
      done(row);
    }

    // One new version per bank; a bank that is gone skips only its own rows.
    const byBank = new Map<string, { exists: boolean; items: Item<AskedPayload>[] }>();
    for (const item of newAsks) {
      const chosen = await chooseBank(tx, opportunity.id, stageId, item.payload.newQuestion!.bankKey);
      const group = byBank.get(chosen.key) ?? { exists: chosen.exists, items: [] };
      group.items.push(item);
      byBank.set(chosen.key, group);
    }
    for (const [bankKey, group] of byBank) {
      if (!group.exists && bankKey !== ASKED_BANK_KEY) {
        for (const item of group.items) await skip(item.row, "bank_gone");
        continue;
      }
      const questions: NewBankQuestion[] = group.items.map(({ payload }) => ({
        question: payload.newQuestion!.question,
        spine: payload.newQuestion!.spine,
        say: payload.newQuestion!.say,
        stageLabel,
      }));
      const askedOn = group.items[0].debrief.occurredAt;
      const appended = await appendAskedToBank(tx, opportunity.id, { bankKey, questions, at: now, askedOn, timeZone, stageLabel });
      if (!appended.ok) {
        for (const item of group.items) await skip(item.row, "bank_gone");
        continue;
      }
      for (const [i, item] of group.items.entries()) {
        const questionKey = questionKeyOf(questions[i].question);
        if (!(await recordAsk(item, questionKey))) continue;
        counts.newQuestions += 1;
        outcome.added.push({ bankKey, number: appended.data.numbers[i], questionKey });
      }
    }

    // The job holds one next action, so the accepted follow-ups share it.
    if (buckets.follow_up.length > 0) {
      const composed = composeNextAction({
        followUps: buckets.follow_up.map(({ payload }) => ({ text: payload.text, dueOn: payload.dueOn })),
        current: opportunity.nextAction ? { text: opportunity.nextAction, at: opportunity.nextActionAt } : null,
        timeZone,
        now,
      });
      const set = await setNextAction(tx, opportunity.id, composed);
      if (set.ok) {
        outcome.nextActionSet = true;
        for (const { row } of buckets.follow_up) {
          counts.followUps += 1;
          done(row);
        }
      } else {
        for (const { row } of buckets.follow_up) await skip(row, "invalid");
      }
    }

    for (const { row, debrief, payload } of buckets.outcome) {
      const head = payload.rating === null ? `Debrief ${dateOf(debrief)}.` : `Debrief ${dateOf(debrief)}: ${payload.rating} of 5.`;
      const summary = payload.summaryMd.trim();
      const written = await appendStageOutcome(tx, opportunity.id, stageId, summary === "" ? head : `${head}\n\n${summary}`);
      if (!written.ok) {
        await skip(row, "stage_gone");
        continue;
      }
      counts.notes += 1;
      done(row);
    }

    // The pipeline goes last, so a close or move never hides the rest.
    const extras: { movedTo?: string; closedAs?: string } = {};
    for (const { row, payload } of buckets.pipeline) {
      if (payload.action === "move") {
        if (!payload.kind) {
          await skip(row, "invalid");
          continue;
        }
        const moved = await moveOpportunity(tx, opportunity.id, { kind: payload.kind }, now);
        if (moved.ok) {
          const active = await getActivePack(tx);
          extras.movedTo = columnFor(vocabularyOf(active.pack), moved.data.to.kind);
          counts.moves += 1;
          done(row);
        } else if (moved.code === "same_stage" || moved.code === "same_column") {
          done(row);
        } else {
          await skip(row, moved.code === "closed" ? "closed" : "stage_gone");
        }
      } else {
        if (!payload.reason) {
          await skip(row, "invalid");
          continue;
        }
        const closed = await closeOpportunity(tx, opportunity.id, payload.reason, now);
        if (closed.ok) {
          extras.closedAs = CLOSED_REASON_LABELS[payload.reason];
          counts.closes += 1;
          done(row);
        } else {
          await skip(row, closed.code === "closed" ? "closed" : "stage_gone");
        }
      }
    }

    if (appliedIds.length === 0) return ok(outcome);

    await tx.debriefSuggestion.updateMany(appliedIds, { appliedAt: now, applyError: null });
    for (const row of rows) await tx.debrief.update(row.id, { appliedAt: now });
    await recordDebriefApplied(tx, {
      opportunityId: opportunity.id,
      stageId,
      stageLabel,
      debriefId,
      counts,
      added: outcome.added,
      nextActionSet: outcome.nextActionSet,
      notesAdded: counts.notes > 0,
      extras,
      now,
    });
    return ok(outcome);
  });
}
