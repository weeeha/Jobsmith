import { describe, expect, it } from "vitest";
import { feedFitView } from "@/lib/feed/sheet-model";
import { FIT_VERSION } from "@/lib/fit/stored";

const NOW = new Date("2026-12-01T12:00:00Z");
const fit = { v: FIT_VERSION, score: 82, summary: "Good.", pros: [], cons: [], modelId: "fake", scoredAt: NOW.toISOString() };
const base = { aiOn: true, hasBody: true, hasResume: true, threshold: 70, now: NOW };
const item = (over: Record<string, unknown> = {}) => ({ fitStatus: "none" as const, fit: null, updatedAt: NOW, ...over });

describe("feedFitView", () => {
  it("scored shows the fit card with the band", () => {
    const view = feedFitView({ ...base, item: item({ fitStatus: "done", fit }) });
    expect(view).toMatchObject({ view: "scored", band: "good", canScore: false, message: null });
    expect(view.fit?.score).toBe(82);
  });

  it("capped says 'Scoring resumes tomorrow.'", () => {
    expect(feedFitView({ ...base, item: item({ fitStatus: "capped" }) })).toMatchObject({ view: "capped", message: "Scoring resumes tomorrow.", canScore: false });
  });

  it("unscored and eligible offers the button", () => {
    expect(feedFitView({ ...base, item: item() })).toMatchObject({ view: "unscored", canScore: true, message: null });
  });

  it("ai_off, no_resume and no_body give their reason once, not a button", () => {
    expect(feedFitView({ ...base, aiOn: false, item: item() })).toMatchObject({ view: "ai_off", canScore: false });
    expect(feedFitView({ ...base, hasResume: false, item: item() })).toMatchObject({ view: "no_resume", canScore: false });
    expect(feedFitView({ ...base, hasBody: false, item: item() })).toMatchObject({ view: "no_body", canScore: false });
  });

  it("a fresh pending run is scoring; a stale one offers the button again", () => {
    expect(feedFitView({ ...base, item: item({ fitStatus: "pending" }) })).toMatchObject({ view: "scoring", canScore: false });
    const old = new Date(NOW.getTime() - 5 * 60_000);
    expect(feedFitView({ ...base, item: item({ fitStatus: "pending", updatedAt: old }) })).toMatchObject({ view: "failed", canScore: true });
  });

  it("failed offers 'Score this job' again", () => {
    expect(feedFitView({ ...base, item: item({ fitStatus: "failed", fit: { failedAttempts: 1 } }) })).toMatchObject({ view: "failed", canScore: true });
  });
});
