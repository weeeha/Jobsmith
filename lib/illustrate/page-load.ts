import type { Scoped } from "@/lib/db/scoped";
import { getPreferences } from "@/lib/preferences/save";
import type { JobIllustrationData } from "@/components/job/job-illustration";
import type { IllustrateDeps } from "./deps";
import { logIllustrationError } from "./log";
import { illustrateSafely, queueIllustration } from "./run";
import { sceneSchema } from "./scene";
import { DEFAULT_STYLE, ILLUSTRATION_STYLES, isStalePending, type IllustrationStyle } from "./values";

function resolveStyle(own: string | null, fallback: string): IllustrationStyle {
  for (const value of [own, fallback]) {
    if ((ILLUSTRATION_STYLES as readonly string[]).includes(value ?? "")) return value as IllustrationStyle;
  }
  return DEFAULT_STYLE;
}

/**
 * What the job header's band needs. The style shown is the job's own choice,
 * else the user's default. The scene is the shown row's, or the one any other
 * style of the job drew (one scene belongs to all styles).
 *
 * A job with no row for the shown style, still open, with drawing on and under
 * the cap, starts drawing here: the row is claimed as pending before the page
 * renders and the run is handed to `schedule` (the page passes `after`). The
 * unique key makes a second open find the first one's row.
 *
 * Never throws: any error is logged by name and the header falls back to its
 * text-only form (undefined).
 */
export async function loadJobIllustration(
  s: Scoped,
  slug: string,
  opportunity: { id: string; status: string; illustrationStyle: string | null },
  deps: IllustrateDeps,
  schedule: (task: () => Promise<void>) => void,
): Promise<JobIllustrationData | undefined> {
  let style: IllustrationStyle = DEFAULT_STYLE;
  try {
    style = resolveStyle(opportunity.illustrationStyle, (await getPreferences(s)).illustrationStyle);
    let row = await s.illustration.get(opportunity.id, style);
    if (!row && opportunity.status !== "closed") {
      const queued = await queueIllustration(s, opportunity.id, style, deps);
      if (queued === "queued") schedule(() => illustrateSafely(s, opportunity.id, style, deps));
      if (queued === "queued" || queued === "exists") row = await s.illustration.get(opportunity.id, style);
    }
    const stored = row?.scene ?? (await s.illustration.anyScene(opportunity.id));
    const parsed = sceneSchema.safeParse(stored);
    return {
      opportunitySlug: slug,
      style,
      status: row?.status ?? null,
      startedAt: row?.startedAt.getTime() ?? null,
      stale: row?.status === "pending" && isStalePending(row.startedAt, deps.now()),
      imageVersion: row?.image ? row.updatedAt.getTime() : null,
      scene: parsed.success ? parsed.data : null,
    };
  } catch (error) {
    logIllustrationError(opportunity.id, style, error);
    return undefined;
  }
}
