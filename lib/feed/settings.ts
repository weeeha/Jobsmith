import { z } from "zod";
import { SCORE_DEFAULTS } from "./values";

// The profile.feed document (spec section 4): versioned and read tolerantly, field by
// field, the way `preferences` is. A field that does not parse falls back on its own.
export const TELEGRAM_MODES = ["digest", "as_found", "off"] as const;
export const EMAIL_MODES = ["digest", "off"] as const;
export type TelegramMode = (typeof TELEGRAM_MODES)[number];
export type EmailMode = (typeof EMAIL_MODES)[number];
export type QuietHours = { start: number; end: number };

export type FeedSettings = {
  version: 1;
  scoresPerDay: number;
  alerts: {
    threshold: number | null;
    trackedWithoutScore: boolean;
    telegramMode: TelegramMode;
    emailMode: EmailMode;
    digestHours: number[];
    quietHours: QuietHours | null;
  };
};

export const DEFAULT_FEED_SETTINGS: FeedSettings = {
  version: 1,
  scoresPerDay: SCORE_DEFAULTS.scoresPerDay,
  alerts: {
    threshold: null,
    trackedWithoutScore: true,
    telegramMode: "digest",
    emailMode: "off",
    digestHours: [9, 17],
    quietHours: { start: 21, end: 8 },
  },
};

const hour = z.number().int().min(0).max(23);
const D = DEFAULT_FEED_SETTINGS;

const storedSchema = z.object({
  scoresPerDay: z.number().int().min(0).max(100_000).catch(D.scoresPerDay),
  alerts: z
    .object({
      threshold: z.number().int().min(0).max(100).nullable().catch(null),
      trackedWithoutScore: z.boolean().catch(D.alerts.trackedWithoutScore),
      telegramMode: z.enum(TELEGRAM_MODES).catch(D.alerts.telegramMode),
      emailMode: z.enum(EMAIL_MODES).catch(D.alerts.emailMode),
      digestHours: z
        .array(hour)
        .min(1)
        .max(3)
        .transform((hours) => [...new Set(hours)].sort((a, b) => a - b))
        .catch([...D.alerts.digestHours]),
      quietHours: z
        .object({ start: hour, end: hour })
        .nullable()
        .catch(D.alerts.quietHours ? { ...D.alerts.quietHours } : null),
    })
    .catch(() => structuredClone(D.alerts)),
});

// A missing or malformed document reads as the defaults; a page never fails on it.
export function parseFeedSettings(raw: unknown): FeedSettings {
  const object = raw !== null && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const parsed = storedSchema.safeParse(object);
  if (!parsed.success) return structuredClone(D);
  const { scoresPerDay, alerts } = parsed.data;
  return { version: 1, scoresPerDay, alerts };
}

// What the daily reservation may reach: the user's own number, bounded by the instance
// ceiling (FEED_SCORES_PER_DAY_MAX; 0 turns feed scoring off). Never negative.
export function effectiveScoreCap(settings: Pick<FeedSettings, "scoresPerDay">, instanceCeiling: number): number {
  return Math.max(0, Math.min(settings.scoresPerDay, instanceCeiling));
}
