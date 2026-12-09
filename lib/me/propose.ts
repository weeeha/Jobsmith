import type { AiDriver } from "@/lib/ai/driver";
import type { Meter } from "@/lib/credits/meter";
import { refundFor, reserveFor } from "@/lib/credits/metered";
import { assertNotSuspended } from "@/lib/credits/suspension";
import type { Scoped } from "@/lib/db/scoped";
import type { DraftReason } from "@/lib/onboarding/draft-types";
import { fail, ok, type Result } from "@/lib/result";
import { extractMe } from "./extract";
import { readMeFromMarkdown, type MeProposalSections } from "./from-markdown";

export type { MeProposalSections };
export type MeProposal = { sections: MeProposalSections; source: "model" | "headings"; reason: DraftReason | null };

const SECTION_KEYS = ["name", "location", "about", "links", "experience", "skills", "education"] as const;

function log(proposal: MeProposal) {
  const s = proposal.sections;
  // Counts and source only: no resume text.
  console.info(
    "[me] proposed",
    JSON.stringify({
      source: proposal.source,
      reason: proposal.reason,
      sections: SECTION_KEYS.filter((k) => s[k] !== undefined).length,
      roles: s.experience?.length ?? 0,
      skillGroups: s.skills?.length ?? 0,
      education: s.education?.length ?? 0,
      links: s.links?.length ?? 0,
    }),
  );
}

/**
 * Reads the saved resume into proposed sections. Nothing is stored. With a model and
 * credits it goes through the onboarding path, billed as extract_resume and refunded
 * when the call fails; otherwise the headings reader answers without a charge.
 */
export async function proposeMe(
  s: Scoped,
  deps: { ai: AiDriver | null; meter?: Meter; user: { id: string }; now: Date },
): Promise<Result<MeProposal, "no_resume" | "nothing_found">> {
  const row = await s.profile.get();
  const md = row?.resumeMd ?? null;
  if (md === null || md.trim() === "") return fail("no_resume", "Save a resume in Settings first.");

  const metering = { meter: deps.meter, db: s.db };
  let reason: DraftReason = "ai_off";

  // A suspended account is not charged and gets the free headings answer.
  if (deps.ai && (await assertNotSuspended(s)).ok) {
    const reserved = await reserveFor(metering, { userId: deps.user.id, task: "extract_resume", now: deps.now });
    if (reserved.kind === "refused") {
      reason = "no_credits";
    } else {
      let outcome: Awaited<ReturnType<typeof extractMe>>;
      try {
        outcome = await extractMe(deps.ai, md, { userId: deps.user.id });
      } catch (error) {
        await refundFor(metering, reserved.reservation, { userId: deps.user.id, now: deps.now });
        throw error;
      }
      if (outcome.status === "extracted") {
        const proposal: MeProposal = { sections: outcome.sections, source: "model", reason: null };
        log(proposal);
        return ok(proposal);
      }
      if (outcome.status === "ai_failed") {
        await refundFor(metering, reserved.reservation, { userId: deps.user.id, now: deps.now });
        reason = "ai_failed";
      }
    }
  }

  const sections = readMeFromMarkdown(md);
  if (Object.keys(sections).length === 0) return fail("nothing_found", "No known sections were found in the resume.");
  const proposal: MeProposal = { sections, source: "headings", reason };
  log(proposal);
  return ok(proposal);
}
