import type { ArtifactMeta, Scoped } from "@/lib/db/scoped";
import { parseSpeakingSheet, type SpeakWarning } from "./parse";

export type JobSheet = { key: string; title: string; words: number; phrases: number; fixes: number; warnings: SpeakWarning[] };

/** The speaking sheets on one job, with line counts and the warnings the Prep tab shows. */
export async function loadJobSheets(s: Scoped, opportunityId: string, docs: ArtifactMeta[]): Promise<JobSheet[]> {
  const metas = docs.filter((d) => d.kind === "speaking_sheet");
  const out: JobSheet[] = [];
  for (const meta of metas) {
    const row = await s.artifact.getLatest({ opportunityId }, meta.key);
    if (!row) continue;
    const { items, warnings } = parseSpeakingSheet(row.bodyMd);
    const count = (kind: string) => items.filter((i) => i.kind === kind).length;
    out.push({ key: meta.key, title: meta.title, words: count("word"), phrases: count("phrase"), fixes: count("fix"), warnings });
  }
  return out;
}
