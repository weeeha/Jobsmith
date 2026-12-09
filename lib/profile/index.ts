import { z } from "zod";
import type { Scoped } from "@/lib/db/scoped";
import { parseMe, type MeDoc } from "@/lib/me/doc";
import { fail, ok, type Result } from "@/lib/result";
import { isTimeZone, zonedAt, zonedDayStart } from "@/lib/time/zone";

export const HEADLINE_MAX = 200;
export const RESUME_MAX = 100_000;
export const DEFAULT_TIME_ZONE = "UTC";

export type ProfileView = { headline: string | null; timezone: string; resumeMd: string | null; me: MeDoc };

// Blank headline or resume means "cleared" (null), not "left as it was".
export const profileInputSchema = z.object({
  headline: z
    .string()
    .trim()
    .max(HEADLINE_MAX, "Keep the headline under 200 characters.")
    .transform((v) => (v === "" ? null : v)),
  timezone: z
    .string()
    .trim()
    .refine(isTimeZone, "Pick a time zone from the list, like America/New_York."),
  resumeMd: z
    .string()
    .max(RESUME_MAX, "Keep the resume under 100,000 characters.")
    .transform((v) => (v.trim() === "" ? null : v)),
});

export type ProfileInput = z.infer<typeof profileInputSchema>;

export function profileFromForm(formData: FormData) {
  const read = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return { headline: read("headline"), timezone: read("timezone"), resumeMd: read("resumeMd") };
}

/** Every zone this runtime knows, for the time zone field's suggestions. */
export function timeZoneOptions(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes(DEFAULT_TIME_ZONE) ? zones : [DEFAULT_TIME_ZONE, ...zones];
}

export async function getProfile(s: Scoped): Promise<ProfileView> {
  const row = await s.profile.get();
  return {
    headline: row?.headline ?? null,
    timezone: row?.timezone && isTimeZone(row.timezone) ? row.timezone : DEFAULT_TIME_ZONE,
    resumeMd: row?.resumeMd ?? null,
    me: parseMe(row?.me),
  };
}

/** Writes headline, time zone and resume. Preferences are left as they are. */
export async function saveProfile(s: Scoped, input: ProfileInput): Promise<Result<ProfileView, never>> {
  const row = await s.profile.upsert({ headline: input.headline, timezone: input.timezone, resumeMd: input.resumeMd });
  return ok({ headline: row.headline, timezone: row.timezone, resumeMd: row.resumeMd, me: parseMe(row.me) });
}

const SEARCH_START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
export const SEARCH_START_MESSAGE = "Enter a date that is not in the future.";

/** The day the search began, as 'YYYY-MM-DD', or null when none is set. */
export async function getSearchStartedOn(s: Scoped): Promise<string | null> {
  const row = await s.profile.get();
  return row?.searchStartedOn ?? null;
}

/**
 * Saves or clears (null) the search start date. It must be a real calendar
 * date and not later than today in the profile's time zone.
 */
export async function saveSearchStartedOn(
  s: Scoped,
  value: string | null,
  now: Date = new Date(),
): Promise<Result<string | null, "invalid">> {
  if (value === null) {
    const row = await s.profile.upsert({ searchStartedOn: null });
    return ok(row.searchStartedOn ?? null);
  }
  const match = SEARCH_START_PATTERN.exec(value);
  if (!match) return fail("invalid", SEARCH_START_MESSAGE);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return fail("invalid", SEARCH_START_MESSAGE);
  }
  const { timezone } = await getProfile(s);
  if (zonedAt(year, month, day, 0, 0, timezone).getTime() > zonedDayStart(now, timezone).getTime()) {
    return fail("invalid", SEARCH_START_MESSAGE);
  }
  const row = await s.profile.upsert({ searchStartedOn: value });
  return ok(row.searchStartedOn ?? null);
}
