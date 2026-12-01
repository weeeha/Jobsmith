import type { GenerationRow } from "@/lib/db/scoped/generation";
import type { Scoped } from "@/lib/db/scoped";
import { RUN_MESSAGES } from "./messages";
import { settleStalled } from "./run";
import type { GenerateDeps } from "./start";
import {
  ARTIFACT_KEYS,
  type GenerationStatus,
  type GenerationTask,
  type GenWarning,
  type RunErrorCode,
} from "./values";

export type GenerationView = {
  id: string;
  task: GenerationTask;
  status: GenerationStatus;
  startedAt: Date;
  finishedAt: Date | null;
  errorCode: RunErrorCode | null;
  message: string | null;
  warnings: GenWarning[];
  artifactKey: string | null;
  version: number | null;
  fromNote: string | null;
  stageId: string | null;
  credits: number;
};

/** "Generated from fit brief version 2", from the references the run was started with. */
export function fromNoteOf(inputs: unknown): string | null {
  const artifacts = (inputs as { artifacts?: { key: string; version: number }[] } | null)?.artifacts;
  const brief = artifacts?.find((a) => a.key === ARTIFACT_KEYS.fit_brief);
  return brief ? `Generated from fit brief version ${brief.version}` : null;
}

function toView(row: GenerationRow, version: number | null): GenerationView {
  const code = row.errorCode as RunErrorCode | null;
  return {
    id: row.id,
    task: row.task,
    status: row.status,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    errorCode: code,
    message: code === null ? null : (RUN_MESSAGES[code] ?? RUN_MESSAGES.ai_error),
    warnings: Array.isArray(row.warnings) ? (row.warnings as GenWarning[]) : [],
    artifactKey: row.artifactKey,
    version,
    fromNote: fromNoteOf(row.inputs),
    stageId: row.stageId,
    credits: row.credits,
  };
}

/**
 * The newest ten runs of one job. A run that has sat `running` past six minutes
 * lost its instance, so this settles it (and refunds it) before listing.
 */
export async function loadGenerations(
  s: Scoped,
  opportunityId: string,
  deps: GenerateDeps,
  now: Date,
): Promise<GenerationView[]> {
  void now;
  await settleStalled(s, deps);
  const rows = await s.generation.listForOpportunity(opportunityId, 10);
  const views: GenerationView[] = [];
  for (const row of rows) {
    let version: number | null = null;
    if (row.artifactId && row.artifactKey) {
      const versions = await s.artifact.listVersions({ opportunityId }, row.artifactKey);
      version = versions.find((v) => v.id === row.artifactId)?.version ?? null;
    }
    views.push(toView(row, version));
  }
  return views;
}
