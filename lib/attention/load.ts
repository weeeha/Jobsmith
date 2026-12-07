import type { RecentPush, Scoped } from "@/lib/db/scoped";
import type { StageKind } from "@/lib/pipeline/kinds";
import { getActivePack } from "@/lib/packs/active";
import { boardColumns, columnFor, vocabularyOf } from "@/lib/packs/vocabulary";
import { summarize } from "@/lib/prep/summary";
import type { MarkLevel } from "@/lib/prep/values";
import { parsePreferences } from "@/lib/preferences/schema";
import { DEFAULT_TIME_ZONE } from "@/lib/profile";
import { isTimeZone } from "@/lib/time/zone";
import { loadNewRoles, type NewRolesCard } from "./new-roles";
import { ageDays } from "@/lib/research/stale";
import { attentionItems, INTERVIEW_RESEARCH_KINDS, type AttentionItem } from "./items";

export const RECENT_PUSHES = 5;

export type ColumnCount = { kind: StageKind; title: string; count: number };
export type HomeData = { items: AttentionItem[]; columns: ColumnCount[]; pushes: RecentPush[]; timeZone: string; newRoles: NewRolesCard | null };

// Solid over total, by the job's own rows: a mark on a question the job no
// longer holds, or another job's mark on the same key, counts for nothing.
function prepCounts(keys: string[], levels: Map<string, MarkLevel> | undefined) {
  const summary = summarize(keys, levels ?? new Map());
  return { questions: summary.total, solid: summary.solid };
}

export async function loadHome(s: Scoped, now: Date): Promise<HomeData> {
  const [profile, board, scheduled, lastEvents, pushes, researchDocs, researchAt, acknowledged, questionKeys, markLevels] = await Promise.all([
    s.profile.get(),
    s.opportunity.listBoard(),
    s.stage.listScheduledForActive(),
    s.event.lastOccurredByOpportunity(),
    s.artifact.listRecentPushed(RECENT_PUSHES),
    s.artifact.opportunityIdsWithKinds(INTERVIEW_RESEARCH_KINDS),
    s.artifact.newestResearchAtByOpportunity(INTERVIEW_RESEARCH_KINDS),
    s.event.opportunityIdsWithKind("research_acknowledged"),
    s.prepQuestion.keysByOpportunity(),
    s.prepMark.levelsByOpportunity(),
  ]);
  // A research or people-notes document counts, and so does the person saying
  // they did it themselves. A fit brief alone never does.
  const researched = new Set([...researchDocs, ...acknowledged]);
  const preferences = parsePreferences(profile?.preferences);
  const newRoles = await loadNewRoles(s, now, preferences);
  const timeZone = profile?.timezone && isTimeZone(profile.timezone) ? profile.timezone : DEFAULT_TIME_ZONE;

  const items = attentionItems({
    now,
    timeZone,
    followUpDays: preferences.attention.followUpDays,
    savedDays: preferences.attention.savedDays,
    jobs: board.map((card) => ({
      id: card.id,
      slug: card.slug,
      roleTitle: card.roleTitle,
      companyId: card.companyId,
      companyName: card.companyName,
      nextAction: card.nextAction,
      nextActionAt: card.nextActionAt,
      stage: { kind: card.stage.kind, label: card.stage.label, enteredAt: card.stage.enteredAt },
      lastEventAt: lastEvents.get(card.id) ?? null,
      researched: researched.has(card.id),
      researchAgeDays: researchAt.has(card.id) ? ageDays({ createdAt: researchAt.get(card.id)!, editedAt: null }, now) : null,
      prep: prepCounts(questionKeys.get(card.id) ?? [], markLevels.get(card.id)),
    })),
    scheduled,
  });

  // The board's columns, zeros included, under the active pack's column titles.
  const vocab = vocabularyOf((await getActivePack(s)).pack);
  const columns = boardColumns(
    vocab,
    board.map((card) => card.stage.kind),
  ).map((kind) => ({
    kind,
    title: columnFor(vocab, kind),
    count: board.filter((card) => card.stage.kind === kind).length,
  }));

  return { items, columns, pushes, timeZone, newRoles };
}
