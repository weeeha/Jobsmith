import { describe, expect, it } from "vitest";
import { selectCohort } from "@/lib/funnel/cohort";
import { classifyResponse, responseSummary } from "@/lib/funnel/response";
import type { FunnelJobRow, FunnelStageRow, JobFacts } from "@/lib/funnel/types";
import { buildFunnelInput, FUNNEL_NOW } from "../fixtures/funnel/search";

const DAY = 86_400_000;
const input = buildFunnelInput("all");
const facts = selectCohort(input);
const cls = (id: string) => classifyResponse(facts.find((f) => f.job.id === id)!, FUNNEL_NOW, input.lastEventAt);

function appliedJob(over: Partial<FunnelJobRow>): JobFacts {
  const entered = new Date(FUNNEL_NOW.getTime() - 60 * DAY);
  const stage = (kind: FunnelStageRow["kind"], position: number, enteredAt: Date | null): FunnelStageRow => ({
    id: `s-${kind}`, opportunityId: "x", kind, position, status: "upcoming", enteredAt, completedAt: null,
  });
  return {
    job: {
      id: "x", companyId: "c", companyName: "Co", source: "manual", createdAt: entered, status: "active", closedReason: null,
      closedAt: null, closedStageId: null, currentStageId: "s-applied", ...over,
    },
    stages: [stage("saved", 0, entered), stage("applied", 1, entered)],
    startedAt: entered,
    rank: 1,
  };
}

describe("responseSummary", () => {
  it("responded, no response and waiting match the fixture: 7, 2 and 1, rate '7 of 9'", () => {
    const sum = responseSummary(facts, FUNNEL_NOW, input.lastEventAt);
    expect([sum.responded, sum.noResponse, sum.waiting]).toEqual([7, 2, 1]);
    expect(sum.rate.label).toBe("7 of 9");
    expect(["j1", "j2", "j3", "j7", "j8", "j11", "j12"].map(cls)).toEqual(Array(7).fill("responded"));
    expect(["j4", "j5"].map(cls)).toEqual(["no_response", "no_response"]);
    expect(cls("j6")).toBe("waiting");
  });
  it("median days to first response is 7 over 7 values on the fixture", () => {
    const sum = responseSummary(facts, FUNNEL_NOW, input.lastEventAt);
    expect(sum.medianDays).toBe(7);
    expect(sum.medianCount).toBe(7);
    expect(sum.medianText).toBe("7 days");
  });
  it("a job that never reached Applied is not classified", () => {
    expect(cls("j9")).toBeNull();
    expect(cls("j10")).toBeNull();
  });
});

describe("classifyResponse", () => {
  it("an active job at Applied with an event 19 days ago is waiting and with an event 31 days ago is no response; exactly 30 days is no response", () => {
    const f = appliedJob({});
    const at = (days: number) => new Map([["x", new Date(FUNNEL_NOW.getTime() - days * DAY)]]);
    expect(classifyResponse(f, FUNNEL_NOW, at(19))).toBe("waiting");
    expect(classifyResponse(f, FUNNEL_NOW, at(29))).toBe("waiting");
    expect(classifyResponse(f, FUNNEL_NOW, at(30))).toBe("no_response");
    expect(classifyResponse(f, FUNNEL_NOW, at(31))).toBe("no_response");
  });
  it("falls back to the Applied entry when the job has no events", () => {
    expect(classifyResponse(appliedJob({}), FUNNEL_NOW, new Map())).toBe("no_response");
  });
  it("rejected at Applied is responded; ghosted at Applied is no response; withdrawn at Applied is waiting", () => {
    const closed = (reason: FunnelJobRow["closedReason"]) =>
      appliedJob({ status: "closed", closedReason: reason, closedAt: new Date(FUNNEL_NOW.getTime() - 5 * DAY), closedStageId: "s-applied" });
    const recent = new Map([["x", new Date(FUNNEL_NOW.getTime() - 5 * DAY)]]);
    expect(classifyResponse(closed("rejected"), FUNNEL_NOW, recent)).toBe("responded");
    expect(classifyResponse(closed("ghosted"), FUNNEL_NOW, recent)).toBe("no_response");
    expect(classifyResponse(closed("withdrawn"), FUNNEL_NOW, recent)).toBe("waiting");
  });
  it("a rejection at Applied counts days from applying to the close", () => {
    const f = appliedJob({ status: "closed", closedReason: "rejected", closedAt: new Date(FUNNEL_NOW.getTime() - 50 * DAY), closedStageId: "s-applied" });
    const sum = responseSummary([f, f, f], FUNNEL_NOW, new Map());
    expect(sum.medianDays).toBe(10);
    expect(sum.responded).toBe(3);
  });
});
