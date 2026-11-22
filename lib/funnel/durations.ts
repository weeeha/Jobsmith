import type { StageKind } from "@/lib/pipeline/kinds";
import { funnelStages } from "@/lib/funnel/labels";
import { medianOrFew, wholeDays } from "./median";
import type { JobFacts } from "./types";

export { MIN_MEDIAN_VALUES, median, wholeDays } from "./median";

export type StageDaysRow = {
  kind: StageKind;
  label: string;
  median: number | null;
  count: number;
  stillHere: number;
  text: string;
};

/**
 * Median whole days spent in each stage kind. A stage ends at its completion,
 * else at the close of a job that closed there. An active job's current stage
 * is "still here" and adds no value; any other stage with no end adds nothing.
 */
export function stageDays(facts: JobFacts[]): StageDaysRow[] {
  const values = new Map<StageKind, number[]>(funnelStages().map((k) => [k.kind, []]));
  const stillHere = new Map<StageKind, number>(funnelStages().map((k) => [k.kind, 0]));

  for (const { job, stages } of facts) {
    for (const st of stages) {
      if (!st.enteredAt) continue;
      let end: Date | null = st.completedAt;
      if (!end && job.status === "closed" && job.closedStageId === st.id) end = job.closedAt;
      if (end) {
        values.get(st.kind)!.push(wholeDays(st.enteredAt, end));
      } else if (job.status === "active" && job.currentStageId === st.id) {
        stillHere.set(st.kind, stillHere.get(st.kind)! + 1);
      }
    }
  }

  return funnelStages().map(({ kind, label: defaultLabel }) => {
    const list = values.get(kind)!;
    const { median: m, text } = medianOrFew(list);
    return { kind, label: defaultLabel, median: m, count: list.length, stillHere: stillHere.get(kind)!, text };
  });
}
