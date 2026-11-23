import { fitBand, type FitBand } from "@/lib/fit/bands";
import { FIT_PENDING_STALE_MS } from "@/lib/fit/card";
import { parseStoredFit, type StoredFit } from "@/lib/fit/stored";
import type { FeedItemRow } from "@/lib/db/scoped/feed-item";
import { FEED_COPY } from "./messages";

// What the sheet shows where the fit card would be (spec 5.6).
export type FeedFitView = "scored" | "scoring" | "unscored" | "capped" | "failed" | "ai_off" | "no_resume" | "no_body";

export type FeedFitModel = {
  view: FeedFitView;
  fit: StoredFit | null;
  band: FitBand | null;
  // The line shown instead of a fit card; null when scored or scoring.
  message: string | null;
  // True when the sheet offers "Score this job".
  canScore: boolean;
};

export function feedFitView(input: {
  item: Pick<FeedItemRow, "fitStatus" | "fit" | "updatedAt">;
  aiOn: boolean;
  hasBody: boolean;
  hasResume: boolean;
  threshold: number;
  now: Date;
}): FeedFitModel {
  const { item } = input;
  const fit = parseStoredFit(item.fit);
  const model = (view: FeedFitView, message: string | null, canScore: boolean, withFit = false): FeedFitModel => ({
    view,
    fit: withFit ? fit : null,
    band: withFit && fit ? fitBand(fit.score, input.threshold) : null,
    message,
    canScore,
  });

  if (item.fitStatus === "done" && fit) return model("scored", null, false, true);
  if (item.fitStatus === "pending") {
    const stale = input.now.getTime() - item.updatedAt.getTime() > FIT_PENDING_STALE_MS;
    if (!stale) return model("scoring", FEED_COPY.scoring, false);
  }
  if (!input.aiOn) return model("ai_off", FEED_COPY.aiOff, false);
  if (!input.hasBody) return model("no_body", FEED_COPY.noBody, false);
  if (!input.hasResume) return model("no_resume", FEED_COPY.noResume, false);
  if (item.fitStatus === "capped") return model("capped", FEED_COPY.scoringResumes, false);
  if (item.fitStatus === "failed" || item.fitStatus === "pending") return model("failed", FEED_COPY.scoreFailed, true);
  return model("unscored", null, true);
}
