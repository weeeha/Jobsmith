import type { Scoped, ArtifactScopeRef } from "@/lib/db/scoped";
import { REFRESH_KINDS } from "@/lib/research/refresh";
import { ageDays, ageText, isStale } from "@/lib/research/stale";
import { whatsNew, WHATS_NEW_OPEN_DAYS, type WhatsNewLine } from "@/lib/compare/whats-new";

const DAY_MS = 24 * 60 * 60 * 1000;

function isResearchKind(kind: string): boolean {
  return (REFRESH_KINDS as readonly string[]).includes(kind);
}

/** True for research, fit brief and people notes; the kinds that get a panel, an age and a refresh. */
export { isResearchKind };

/** "41 days old" for a research-kind document whose newest date is over 30 days back; null otherwise. */
export function staleNote(meta: { kind: string; createdAt: Date; editedAt: Date | null }, now: Date): string | null {
  if (!isResearchKind(meta.kind) || !isStale(meta, now)) return null;
  return ageText(ageDays(meta, now));
}

/** The panel is open for 7 days after the version was created. */
export function panelOpen(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() <= WHATS_NEW_OPEN_DAYS * DAY_MS;
}

/** The company's person names, which the people rule matches against. */
export async function personNamesOf(s: Scoped, companyId: string): Promise<string[]> {
  return (await s.person.listForCompany(companyId)).map((p) => p.name);
}

/** Version n against n-1; null for version 1, a missing version or a kind that is not research. */
export async function loadWhatsNew(
  s: Scoped,
  scopeRef: ArtifactScopeRef,
  companyId: string,
  key: string,
  version: number,
): Promise<{ lines: WhatsNewLine[]; baseVersion: number } | null> {
  if (version <= 1) return null;
  const [next, previous] = await Promise.all([
    s.artifact.getVersion(scopeRef, key, version),
    s.artifact.getVersion(scopeRef, key, version - 1),
  ]);
  if (!next || !previous || !isResearchKind(next.kind)) return null;
  const lines = whatsNew({
    previousBody: previous.bodyMd,
    nextBody: next.bodyMd,
    personNames: await personNamesOf(s, companyId),
  });
  return { lines, baseVersion: previous.version };
}
