import type { Scoped } from "@/lib/db/scoped";
import { getProfile } from "@/lib/profile";
import type { MeDoc } from "./doc";
import { prepBySection, recentFitGaps, skillMentions, type FitGapJob, type PrepSectionRow } from "./strengths";

export type MePageData = {
  me: MeDoc;
  headline: string | null;
  hasResume: boolean;
  strengths: {
    prep: PrepSectionRow[];
    marked: number;
    questions: number;
    postings: { rows: { skill: string; count: number }[]; none: string[]; jobs: number };
    fit: FitGapJob[];
  };
};

/** The Me page's read model: the profile document and the three strengths and gaps blocks. No model call, nothing stored. */
export async function loadMePage(s: Scoped): Promise<MePageData> {
  const [profile, questions, levels, jobs, companies] = await Promise.all([
    getProfile(s),
    s.prepQuestion.listAllWithSource(),
    s.prepMark.levelsByOpportunity(),
    s.opportunity.listAll(),
    s.company.list(),
  ]);
  const companyName = new Map(companies.map((c) => [c.id, c.name]));

  const marked = questions.filter((q) => levels.get(q.opportunityId)?.has(q.questionKey)).length;
  const postingTexts = jobs.map((j) => j.postingMd ?? "").filter((p) => p.trim() !== "");
  const mentions = skillMentions(
    profile.me.skills.flatMap((g) => g.skills),
    postingTexts,
  );

  return {
    me: profile.me,
    headline: profile.headline,
    hasResume: (profile.resumeMd ?? "").trim() !== "",
    strengths: {
      prep: prepBySection(questions, levels),
      marked,
      questions: questions.length,
      postings: {
        rows: mentions.filter((m) => m.count > 0),
        none: mentions.filter((m) => m.count === 0).map((m) => m.skill),
        jobs: postingTexts.length,
      },
      fit: recentFitGaps(
        jobs.map((j) => ({ slug: j.slug, roleTitle: j.roleTitle, companyName: companyName.get(j.companyId) ?? "", fit: j.fit })),
      ),
    },
  };
}
