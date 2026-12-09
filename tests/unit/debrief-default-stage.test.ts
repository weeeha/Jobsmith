import { describe, expect, it } from "vitest";
import { defaultDebriefStage } from "@/lib/debrief/save";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { StageStatus } from "@/lib/pipeline/values";

const NOW = new Date("2026-11-12T12:00:00Z");

function stage(id: string, kind: StageKind, scheduledAt: string | null, status: StageStatus = "scheduled") {
  return { id, kind, scheduledAt: scheduledAt ? new Date(scheduledAt) : null, status };
}

describe("defaultDebriefStage", () => {
  const stages = [
    stage("saved", "saved", null, "done"),
    stage("applied", "applied", "2026-10-01T10:00:00Z", "done"),
    stage("screen", "recruiter_screen", "2026-11-03T15:00:00Z"),
    stage("manager", "hiring_manager", "2026-11-10T15:00:00Z"),
    stage("case", "portfolio_case", "2026-11-20T15:00:00Z", "upcoming"),
  ];

  it("picks the latest stage whose scheduled_at has passed with no debrief", () => {
    expect(defaultDebriefStage(stages, "case", new Set(), NOW)).toBe("manager");
    expect(defaultDebriefStage(stages, "case", new Set(["manager"]), NOW)).toBe("screen");
  });

  it("falls back to the current stage and never offers Saved or Applied", () => {
    expect(defaultDebriefStage(stages, "case", new Set(["screen", "manager"]), NOW)).toBe("case");
    // Applied has a past date but is never offered.
    expect(defaultDebriefStage(stages.slice(0, 2).concat(stages[4]), "case", new Set(), NOW)).toBe("case");
  });

  it("returns null when only Saved and Applied qualify", () => {
    expect(defaultDebriefStage(stages.slice(0, 2), "applied", new Set(), NOW)).toBeNull();
    expect(defaultDebriefStage(stages.slice(0, 2), "saved", new Set(), NOW)).toBeNull();
  });
});
