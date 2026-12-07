import { parseStoredFit } from "@/lib/fit/stored";
import type { MarkLevel } from "@/lib/prep/values";

// Strengths and gaps for the Me page. Pure: no db, drizzle or schema imports.
export const OTHER_SECTION = "Other questions";
export const DRILL_SLOTS = 2;

export type PrepSectionRow = {
  /** The group's id: the lowercased section, or "" for the questions with no section. */
  key: string;
  section: string;
  total: number;
  solid: number;
  okay: number;
  shaky: number;
  unmarked: number;
  drillHref: string | null;
};

type PrepQuestionInput = { opportunityId: string; slug: string; section: string | null; questionKey: string };

type Group = {
  label: string;
  isOther: boolean;
  total: number;
  solid: number;
  okay: number;
  shaky: number;
  unmarked: number;
  // Per job: its slug, its own spelling of the section and its shaky count.
  jobs: Map<string, { slug: string; spelling: string; shaky: number }>;
  id: string;
};

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Questions are counted per job, because marks are per job. */
export function prepBySection(questions: PrepQuestionInput[], levels: Map<string, Map<string, MarkLevel>>): PrepSectionRow[] {
  const groups = new Map<string, Group>();
  for (const q of questions) {
    const trimmed = q.section?.trim() ?? "";
    const isOther = trimmed === "";
    const id = isOther ? "" : trimmed.toLowerCase();
    let group = groups.get(id);
    if (group === undefined) {
      group = { id, label: isOther ? OTHER_SECTION : trimmed, isOther, total: 0, solid: 0, okay: 0, shaky: 0, unmarked: 0, jobs: new Map() };
      groups.set(id, group);
    }
    const level = levels.get(q.opportunityId)?.get(q.questionKey);
    group.total += 1;
    if (level === undefined) group.unmarked += 1;
    else group[level] += 1;
    let job = group.jobs.get(q.opportunityId);
    if (job === undefined) {
      job = { slug: q.slug, spelling: q.section ?? "", shaky: 0 };
      group.jobs.set(q.opportunityId, job);
    }
    if (level === "shaky") job.shaky += 1;
  }

  const sorted = [...groups.values()].sort(
    (a, b) => b.shaky / b.total - a.shaky / a.total || b.total - a.total || compare(a.label, b.label),
  );
  let slots = DRILL_SLOTS;
  return sorted.map((g) => {
    let drillHref: string | null = null;
    if (!g.isOther && g.shaky > 0 && slots > 0) {
      slots -= 1;
      const best = [...g.jobs.values()].sort((a, b) => b.shaky - a.shaky || compare(a.slug, b.slug))[0];
      drillHref = `/jobs/${best.slug}/drill?section=${encodeURIComponent(best.spelling)}`;
    }
    return { key: g.id, section: g.label, total: g.total, solid: g.solid, okay: g.okay, shaky: g.shaky, unmarked: g.unmarked, drillHref };
  });
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** For each skill, how many postings name it as a whole word, ignoring case. A repeated skill counts once. */
export function skillMentions(skills: string[], postings: string[]): { skill: string; count: number }[] {
  const texts = postings.filter((p) => p.trim() !== "");
  const seen = new Set<string>();
  const out: { skill: string; count: number }[] = [];
  for (const raw of skills) {
    const skill = raw.trim();
    const id = skill.toLowerCase();
    if (skill === "" || seen.has(id)) continue;
    seen.add(id);
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(skill)}(?![\\p{L}\\p{N}])`, "iu");
    out.push({ skill, count: texts.filter((t) => pattern.test(t)).length });
  }
  return out.sort((a, b) => b.count - a.count || compare(a.skill, b.skill));
}

export type FitGapJob = { slug: string; roleTitle: string; companyName: string; score: number; cons: string[]; scoredAt: Date };

/** The newest scored jobs with the gaps the score recorded, as written. */
export function recentFitGaps(jobs: { slug: string; roleTitle: string; companyName: string; fit: unknown }[], n = 5): FitGapJob[] {
  const scored: FitGapJob[] = [];
  for (const job of jobs) {
    const fit = parseStoredFit(job.fit);
    if (fit === null) continue;
    scored.push({ slug: job.slug, roleTitle: job.roleTitle, companyName: job.companyName, score: fit.score, cons: fit.cons, scoredAt: new Date(fit.scoredAt) });
  }
  return scored.sort((a, b) => b.scoredAt.getTime() - a.scoredAt.getTime() || compare(a.slug, b.slug)).slice(0, n);
}
