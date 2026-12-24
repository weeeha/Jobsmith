import { SCORE_DEFAULTS, FEED_LIMITS } from "./values";

// Operator variables this module reads (tests/unit/env-inventory.test.ts).
// FEED_MAX_COMPANIES is a tuning value, FEED_FETCH and FEED_FIXTURES are test
// switches; they are parsed here and kept out of the operator list on purpose.
export const ENV_NAMES = ["FEED_SCAN", "FEED_SCORES_PER_DAY_MAX", "JSEARCH_API_KEY"] as const;

export type FeedConfig = {
  scanOff: boolean;
  fetchMode: "network" | "fixtures";
  fixturesPath: string | null;
  maxCompanies: number;
  scoresPerDayMax: number;
  // The RapidAPI key for keyword search; null leaves that kind of source out.
  jsearchKey: string | null;
};

function whole(value: string | undefined, fallback: number, min: number): number | null {
  if (value === undefined || value.trim() === "") return fallback;
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= min ? n : null;
}

export function parseFeedConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: FeedConfig } | { ok: false; invalid: string[] } {
  const invalid: string[] = [];

  const scanRaw = source.FEED_SCAN?.trim();
  if (scanRaw !== undefined && scanRaw !== "" && scanRaw !== "off" && scanRaw !== "on") invalid.push("FEED_SCAN");

  const fetchRaw = source.FEED_FETCH?.trim();
  const fixturesRaw = source.FEED_FIXTURES?.trim();
  let fetchMode: FeedConfig["fetchMode"] = "network";
  if (fetchRaw === "fixtures") {
    fetchMode = "fixtures";
    if (!fixturesRaw) invalid.push("FEED_FIXTURES");
  } else if (fetchRaw !== undefined && fetchRaw !== "" && fetchRaw !== "network") {
    invalid.push("FEED_FETCH");
  }

  const maxCompanies = whole(source.FEED_MAX_COMPANIES, FEED_LIMITS.companiesPerUser, 1);
  if (maxCompanies === null) invalid.push("FEED_MAX_COMPANIES");
  const scoresPerDayMax = whole(source.FEED_SCORES_PER_DAY_MAX, SCORE_DEFAULTS.instanceCeiling, 0);
  if (scoresPerDayMax === null) invalid.push("FEED_SCORES_PER_DAY_MAX");

  if (invalid.length > 0 || maxCompanies === null || scoresPerDayMax === null) return { ok: false, invalid };
  return {
    ok: true,
    config: {
      scanOff: scanRaw === "off",
      fetchMode,
      fixturesPath: fetchMode === "fixtures" ? (fixturesRaw ?? null) : null,
      maxCompanies,
      scoresPerDayMax,
      jsearchKey: source.JSEARCH_API_KEY?.trim() || null,
    },
  };
}
