import type { ArtifactMeta, ArtifactRow } from "@/lib/db/scoped";
import { refreshRequestOf } from "@/lib/research/refresh";
import type { WireDocumentEntry, WireScope } from "./wire";

function entry(meta: ArtifactMeta, scope: WireScope): WireDocumentEntry {
  const request = refreshRequestOf(meta);
  return {
    key: meta.key,
    kind: meta.kind,
    scope,
    version: meta.version,
    updated_at: meta.updatedAt.toISOString(),
    refresh_request: request ? { requested_at: request.at.toISOString(), note: request.note } : null,
  };
}

const byKey = (a: ArtifactMeta, b: ArtifactMeta) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

// The job's documents, then the company's, each by key, latest versions only.
export function buildDocumentIndex(input: {
  jobDocuments: ArtifactMeta[];
  companyDocuments: ArtifactMeta[];
}): WireDocumentEntry[] {
  return [
    ...[...input.jobDocuments].sort(byKey).map((m) => entry(m, "opportunity")),
    ...[...input.companyDocuments].sort(byKey).map((m) => entry(m, "company")),
  ];
}

// Frontmatter then body. Strings are JSON-quoted so the CLI parser restores
// a title that holds a double quote; stage is omitted when there is none.
export function buildDocumentFile(input: { row: ArtifactRow; scope: WireScope; stageLabel: string | null }): string {
  const { row, scope, stageLabel } = input;
  const lines = [
    "---",
    "jobsmith: document/v1",
    `key: ${JSON.stringify(row.key)}`,
    `kind: ${row.kind}`,
    `scope: ${scope}`,
    `title: ${JSON.stringify(row.title)}`,
  ];
  if (stageLabel) lines.push(`stage: ${JSON.stringify(stageLabel)}`);
  lines.push(`version: ${row.version}`, `updated: ${row.updatedAt.toISOString()}`, "---", "");
  return `${lines.join("\n")}\n${row.bodyMd}`;
}
