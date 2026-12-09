import type { Scoped } from "@/lib/db/scoped";
import type { ApplyCounts, ApplyOutcome } from "@/lib/debrief/values";

// The one event an applied debrief leaves on the job's timeline. It lives in
// lib/pipeline, the one write path for events.
export async function recordDebriefApplied(
  tx: Scoped,
  args: {
    opportunityId: string;
    stageId: string;
    stageLabel: string;
    debriefId: string;
    counts: ApplyCounts;
    added: ApplyOutcome["added"];
    nextActionSet: boolean;
    notesAdded: boolean;
    extras: { movedTo?: string; closedAs?: string };
    now: Date;
  },
): Promise<void> {
  await tx.event.insert({
    opportunityId: args.opportunityId,
    stageId: args.stageId,
    kind: "debrief_applied",
    occurredAt: args.now,
    meta: {
      debriefId: args.debriefId,
      stageId: args.stageId,
      stageLabel: args.stageLabel,
      counts: args.counts,
      added: args.added,
      nextActionSet: args.nextActionSet,
      notesAdded: args.notesAdded,
      ...args.extras,
    },
  });
}
