import { DEBRIEF_COPY } from "./copy";
import type { AskedPayload, FollowUpPayload, LibraryPayload, OutcomePayload, PipelinePayload } from "./payload";
import type { SuggestionView } from "./review";
import type { ApplyCounts, MarkLevel } from "./values";

const R = DEBRIEF_COPY.review;

// One labelled line under a suggestion's title: "Mark  Okay to Shaky".
export type RowLine =
  | { kind: "text"; label: string | null; text: string; muted?: boolean }
  | { kind: "mark"; label: string; from: MarkLevel | null; to: MarkLevel | null; already: boolean }
  | { kind: "warning"; text: string }
  | { kind: "bank"; text: string };

export type RowModel = {
  title: string;
  badge: string | null;
  lines: RowLine[];
};

export type ViewContext = {
  bankTitles: Record<string, string>;
  stageLabels: Partial<Record<string, string>>;
  // Where a question not in any bank goes: the next interview's bank.
  nextBank: { key: string; title: string } | null;
  formatDate(isoDay: string): string;
};

export const MARK_WORDS: Record<MarkLevel, string> = { shaky: "Shaky", okay: "Okay", solid: "Solid" };

// The edit wins over what was proposed, in display as in Apply.
export function effectivePayload<T>(row: SuggestionView): T {
  return (row.edited ?? row.payload) as T;
}

function askedModel(row: SuggestionView, ctx: ViewContext): RowModel {
  const p = effectivePayload<AskedPayload>(row);
  const lines: RowLine[] = [];
  if (p.match) {
    const bank = p.match.artifactKey ? ctx.bankTitles[p.match.artifactKey] : undefined;
    lines.push({
      kind: "text",
      label: null,
      text: p.match.number !== null && bank ? R.matchIn(p.match.number, bank) : p.match.questionText,
      muted: true,
    });
  } else {
    lines.push({ kind: "text", label: null, text: R.notInBank, muted: true });
  }
  if (row.warnings.includes("low_match")) lines.push({ kind: "warning", text: R.checkMatch });
  if (p.reason) lines.push({ kind: "text", label: R.why, text: p.reason });
  if (p.match && p.markTo) {
    const from = row.live.mark;
    lines.push({ kind: "mark", label: R.mark, from, to: p.markTo, already: from === p.markTo });
  }
  if (!p.match && p.newQuestion) {
    const title = ctx.bankTitles[p.newQuestion.bankKey] ?? ctx.nextBank?.title ?? p.newQuestion.bankKey;
    lines.push({ kind: "text", label: R.adds, text: R.addsQuestion(null, title) });
  }
  return { title: p.askedText, badge: R.outcomes[p.outcome], lines };
}

function libraryModel(row: SuggestionView): RowModel {
  const p = effectivePayload<LibraryPayload>(row);
  const title = p.mode === "append" ? R.appendTo(p.title) : p.kind === "story" ? R.newStory(p.title) : R.newAnswer(p.title);
  const lines: RowLine[] = [];
  if (p.bodyMd.trim() !== "") lines.push({ kind: "text", label: R.says, text: p.bodyMd.trim() });
  return { title, badge: null, lines };
}

function followUpModel(row: SuggestionView, ctx: ViewContext): RowModel {
  const p = effectivePayload<FollowUpPayload>(row);
  const due = p.dueOn ? ctx.formatDate(p.dueOn) : null;
  const lines: RowLine[] = [];
  if (due) lines.push({ kind: "text", label: R.due, text: due });
  lines.push({ kind: "text", label: R.nextAction, text: R.becomesNextAction(due, row.live.nextAction) });
  return { title: p.text, badge: null, lines };
}

function outcomeModel(row: SuggestionView, stageLabel: string): RowModel {
  const p = effectivePayload<OutcomePayload>(row);
  const lines: RowLine[] = [];
  if (p.summaryMd.trim() !== "") lines.push({ kind: "text", label: R.adds, text: p.summaryMd.trim() });
  lines.push({ kind: "text", label: R.to, text: R.stageNotesTarget(stageLabel) });
  const title = p.rating !== null ? R.ratingOf(p.rating, DEBRIEF_COPY.entry.ratings[p.rating - 1].split(" ").slice(1).join(" ")) : R.groups.outcome;
  return { title, badge: null, lines };
}

function pipelineModel(row: SuggestionView, ctx: ViewContext): RowModel {
  const p = effectivePayload<PipelinePayload>(row);
  if (p.action === "close") return { title: R.closeAs((R.closeReasons[p.reason ?? ""] ?? p.reason ?? "").toLowerCase()), badge: null, lines: [] };
  const label = (p.kind && ctx.stageLabels[p.kind]) ?? p.kind ?? "";
  return { title: R.moveTo(label), badge: null, lines: [] };
}

export function rowModel(row: SuggestionView, ctx: ViewContext & { stageLabel: string }): RowModel {
  switch (row.kind) {
    case "asked":
      return askedModel(row, ctx);
    case "library":
      return libraryModel(row);
    case "follow_up":
      return followUpModel(row, ctx);
    case "outcome":
      return outcomeModel(row, ctx.stageLabel);
    case "pipeline":
      return pipelineModel(row, ctx);
  }
}

// The line under "Applied 7 changes": what moved, in the order of the review.
export function appliedSummary(counts: ApplyCounts, nextActionSet: boolean, movedTo: string | null): string {
  const parts: string[] = [];
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  if (counts.marks > 0) parts.push(n(counts.marks, "mark changed", "marks changed"));
  if (counts.newQuestions > 0) parts.push(n(counts.newQuestions, "new question", "new questions"));
  if (counts.library > 0) parts.push(n(counts.library, "library item", "library items"));
  if (nextActionSet) parts.push("next action set");
  if (counts.notes > 0) parts.push("stage notes added");
  if (counts.moves > 0) parts.push(movedTo ? `moved to ${movedTo}` : "job moved");
  if (counts.closes > 0) parts.push("job closed");
  if (parts.length === 0) return "";
  const text = parts.join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

export function appliedTotal(counts: ApplyCounts): number {
  return counts.asked + counts.library + counts.followUps + counts.notes + counts.moves + counts.closes;
}
