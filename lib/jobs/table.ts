import { daysInStage } from "@/lib/board/days";
import { payText } from "@/lib/feed/row-model";
import { STAGE_KIND_LIST, type StageKind } from "@/lib/pipeline/kinds";
import type { BoardCard, ClosedCard } from "@/lib/db/scoped";
import type { CardFit } from "@/lib/fit/board";
import type { ClosedReason } from "@/lib/pipeline/values";

// The Table view: one row per job, built from the same query as the Board,
// sorted on the client. Rows carry plain values only (dates as ISO strings),
// so the server can hand them to the client table as props.

export type ActiveRow = {
  id: string;
  slug: string;
  role: string;
  companyId: string;
  company: string;
  logoUrl: string | null;
  stageLabel: string;
  /** The stage's kind, so the row's Move menu can disable the current column. */
  stageKind: StageKind;
  stageOrder: number;
  fit: CardFit | null;
  /** Whole days in the current stage, or null when the stage has no entered date. */
  daysInStage: number | null;
  nextAction: string | null;
  nextActionAt: string | null;
  location: string | null;
  pay: string | null;
  /** The larger pay figure, for sorting; mixed currencies sort by the number alone. */
  payValue: number | null;
};

export type ClosedRow = {
  id: string;
  slug: string;
  role: string;
  companyId: string;
  company: string;
  logoUrl: string | null;
  closedStage: string | null;
  reason: ClosedReason;
  closedAt: string;
};

export function activeRow(card: BoardCard, fit: CardFit | undefined, logoUrl: string | null, now: Date): ActiveRow {
  return {
    id: card.id,
    slug: card.slug,
    role: card.roleTitle,
    companyId: card.companyId,
    company: card.companyName,
    logoUrl,
    stageLabel: card.stage.label,
    stageKind: card.stage.kind,
    stageOrder: STAGE_KIND_LIST.indexOf(card.stage.kind),
    fit: fit ?? null,
    daysInStage: daysInStage(card.stage.enteredAt, now),
    nextAction: card.nextAction,
    nextActionAt: card.nextActionAt ? card.nextActionAt.toISOString() : null,
    location: card.location,
    pay: payText(card),
    payValue: card.compMax ?? card.compMin,
  };
}

export function closedRow(card: ClosedCard, logoUrl: string | null): ClosedRow {
  return {
    id: card.id,
    slug: card.slug,
    role: card.roleTitle,
    companyId: card.companyId,
    company: card.companyName,
    logoUrl,
    closedStage: card.closedStageLabel,
    reason: card.closedReason,
    closedAt: card.closedAt.toISOString(),
  };
}

export type SortDir = "ascending" | "descending";
export type Sort<K extends string> = { key: K; dir: SortDir };

type SortValue = string | number | null;

export type Column<R, K extends string> = {
  key: K;
  label: string;
  /** What the column sorts by; null means "nothing here" and always sorts last. */
  value: (row: R) => SortValue;
};

export type ActiveKey = "role" | "company" | "stage" | "fit" | "days" | "next" | "location" | "pay";
export type ClosedKey = "role" | "company" | "closedStage" | "reason" | "closedAt";

export const ACTIVE_COLUMNS: readonly Column<ActiveRow, ActiveKey>[] = [
  { key: "role", label: "Role", value: (r) => r.role },
  { key: "company", label: "Company", value: (r) => r.company },
  { key: "stage", label: "Stage", value: (r) => r.stageOrder },
  { key: "fit", label: "Fit", value: (r) => r.fit?.score ?? null },
  { key: "days", label: "In stage", value: (r) => r.daysInStage },
  { key: "next", label: "Next action", value: (r) => r.nextActionAt },
  { key: "location", label: "Location", value: (r) => r.location },
  { key: "pay", label: "Pay", value: (r) => r.payValue },
];

export const CLOSED_COLUMNS: readonly Column<ClosedRow, ClosedKey>[] = [
  { key: "role", label: "Role", value: (r) => r.role },
  { key: "company", label: "Company", value: (r) => r.company },
  { key: "closedStage", label: "Closed at", value: (r) => r.closedStage },
  { key: "reason", label: "Reason", value: (r) => r.reason },
  { key: "closedAt", label: "Closed on", value: (r) => r.closedAt },
];

/** Soonest next action first: the question the Table answers first is "what is next". */
export const DEFAULT_ACTIVE_SORT: Sort<ActiveKey> = { key: "next", dir: "ascending" };
export const DEFAULT_CLOSED_SORT: Sort<ClosedKey> = { key: "closedAt", dir: "descending" };

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Rows sorted by one column. Empty values (no next action, not scored, no
 * pay) stay at the bottom in both directions, so reversing a column never
 * puts a block of blanks on top. Ties keep the order the rows came in.
 */
export function sortRows<R, K extends string>(rows: readonly R[], columns: readonly Column<R, K>[], sort: Sort<K>): R[] {
  const column = columns.find((c) => c.key === sort.key) ?? columns[0]!;
  const sign = sort.dir === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: column.value(row) }))
    .sort((x, y) => {
      if (x.value === null || y.value === null) {
        if (x.value === y.value) return x.index - y.index;
        return x.value === null ? 1 : -1;
      }
      return compareValues(x.value, y.value) * sign || x.index - y.index;
    })
    .map((entry) => entry.row);
}

/** Selecting the sorted column reverses it; selecting another sorts it ascending. */
export function nextSort<K extends string>(current: Sort<K>, key: K): Sort<K> {
  if (current.key === key) return { key, dir: current.dir === "ascending" ? "descending" : "ascending" };
  return { key, dir: "ascending" };
}

export function daysText(days: number | null): string {
  if (days === null) return "";
  if (days === 0) return "Today";
  return days === 1 ? "1 day" : `${days} days`;
}

export function countLine(count: number, set: "active" | "closed", sortedBy: string): string {
  const noun = count === 1 ? "job" : "jobs";
  return `${count} ${set} ${noun}. Sorted by ${sortedBy.toLowerCase()}.`;
}
