import type { EventRow } from "@/lib/db/scoped";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import type { ClosedReason } from "@/lib/pipeline/values";

function metaRecord(meta: unknown): Record<string, unknown> {
  return meta !== null && typeof meta === "object" ? (meta as Record<string, unknown>) : {};
}

function metaString(meta: Record<string, unknown>, key: string): string {
  const value = meta[key];
  return typeof value === "string" ? value : "";
}

export function eventText(event: EventRow): string {
  switch (event.kind) {
    case "created":
      return "Added to the board.";
    case "stage_moved": {
      const meta = metaRecord(event.meta);
      const from = metaRecord(meta.from);
      const to = metaRecord(meta.to);
      return `Moved from ${metaString(from, "label")} to ${metaString(to, "label")}.`;
    }
    case "closed": {
      const meta = metaRecord(event.meta);
      const reason = metaString(meta, "reason") as ClosedReason;
      return `Closed: ${CLOSED_REASON_LABELS[reason] ?? reason}.`;
    }
    case "reopened":
      return "Reopened.";
    case "note":
      return event.body ?? "";
    case "interview_scheduled": {
      const meta = metaRecord(event.meta);
      const stageLabel = metaString(meta, "stageLabel");
      return stageLabel ? `${stageLabel} scheduled.` : "Scheduled.";
    }
    case "document_sent":
      return "Document sent.";
    case "artifact_pushed":
      return "Documents updated.";
    case "next_action_done":
      return `Done: ${event.body ?? ""}.`;
    case "prep_drilled":
      return event.body ?? "";
    case "artifact_generated":
      return event.body ?? "Generated a document.";
    case "research_acknowledged":
      return "Marked as researched.";
    case "posting_gone":
      return "The posting is no longer listed.";
    case "company_merged":
      return mergedText(metaRecord(event.meta));
    case "debrief_applied":
      return debriefText(metaRecord(event.meta));
  }
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// "Merged Northwind Labs into Northwind: 3 jobs, 4 people and 2 documents moved. research became research-2."
function mergedText(meta: Record<string, unknown>): string {
  const counts = metaRecord(meta.counts);
  const num = (key: string) => (typeof counts[key] === "number" ? (counts[key] as number) : 0);
  const moved = joinAnd([
    count(num("jobs"), "job", "jobs"),
    count(num("people"), "person", "people"),
    count(num("documents"), "document", "documents"),
  ]);
  const renamed = Array.isArray(meta.renamedKeys)
    ? meta.renamedKeys.map(metaRecord).map((r) => `${metaString(r, "from")} became ${metaString(r, "to")}`)
    : [];
  const head = `Merged ${metaString(meta, "fromName")} into ${metaString(meta, "toName")}: ${moved} moved.`;
  return renamed.length > 0 ? `${head} ${joinAnd(renamed)}.` : head;
}

// "Debrief of Recruiter screen: 3 marks, 2 new questions, next action set."
function debriefText(meta: Record<string, unknown>): string {
  const counts = metaRecord(meta.counts);
  const num = (key: string) => (typeof counts[key] === "number" ? (counts[key] as number) : 0);
  const parts: string[] = [];
  if (num("marks") > 0) parts.push(count(num("marks"), "mark", "marks"));
  if (num("newQuestions") > 0) parts.push(count(num("newQuestions"), "new question", "new questions"));
  if (num("library") > 0) parts.push(count(num("library"), "library item", "library items"));
  if (meta.nextActionSet === true) parts.push("next action set");
  if (meta.notesAdded === true) parts.push("stage notes added");
  const movedTo = metaString(meta, "movedTo");
  if (movedTo) parts.push(`moved to ${movedTo}`);
  const closedAs = metaString(meta, "closedAs");
  if (closedAs) parts.push(`closed as ${closedAs}`);
  const head = `Debrief of ${metaString(meta, "stageLabel")}`;
  return parts.length > 0 ? `${head}: ${parts.join(", ")}.` : `${head}.`;
}
