import { DrizzleQueryError } from "drizzle-orm";
import type { DebriefAnalyzer, SuggestionKind } from "./values";

// Ids and the failure's class and Postgres code only. Never body text, file
// names or people's names: a drizzle error message carries the whole SQL
// statement with its bound parameters, which here would be a debrief.
function failureFields(error: unknown): { name: string; code: string | undefined } {
  const name = error instanceof Error ? error.constructor.name : "UnknownError";
  const source = error instanceof DrizzleQueryError ? error.cause : error;
  return { name, code: (source as { code?: string } | null | undefined)?.code };
}

export function logIngestFailed(artifactId: string, error: unknown): void {
  const { name, code } = failureFields(error);
  console.error("[debrief] ingest_failed", artifactId, name, { code });
}

// Prep could not be read, so the debrief row is kept and nothing is proposed.
export function logPrepUnavailable(debriefId: string, error: unknown): void {
  const { name, code } = failureFields(error);
  console.warn("[debrief] prep_unavailable", debriefId, name, { code });
}

export type DebriefLogFields = {
  debriefId: string;
  counts: Partial<Record<SuggestionKind, number>>;
  analyzer: DebriefAnalyzer | null;
  codes: string[];
};

// One line per ingest: ids, counts per kind, analyzer and warning codes.
// Nothing read from the debrief itself ever goes in here.
export function logDebrief(fields: DebriefLogFields): void {
  console.info("[debrief] ingested", fields.debriefId, { counts: fields.counts, analyzer: fields.analyzer, codes: fields.codes });
}
