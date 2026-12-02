import { DrizzleQueryError } from "drizzle-orm";

// Ids and the failure's class and Postgres code only. Never body text, file
// names or people's names: a drizzle error message carries the whole SQL
// statement with its bound parameters, which here would be a debrief.
export function logIngestFailed(artifactId: string, error: unknown): void {
  const name = error instanceof Error ? error.constructor.name : "UnknownError";
  const source = error instanceof DrizzleQueryError ? error.cause : error;
  const code = (source as { code?: string } | null | undefined)?.code;
  console.error("[debrief] ingest_failed", artifactId, name, { code });
}
