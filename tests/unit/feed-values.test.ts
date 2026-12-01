import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import { PgDialect } from "drizzle-orm/pg-core";
import * as schema from "@/lib/db/schema";
import * as values from "@/lib/feed/values";

describe("feed values", () => {
  it("feedUserAgent has the documented shape", () => {
    expect(values.feedUserAgent("0.1.0")).toBe("Jobsmith/0.1.0 (job feed; +https://github.com/weeeha/Jobsmith)");
    expect(values.FEED_USER_AGENT).toMatch(/^Jobsmith\/\d+\.\d+\.\d+ \(job feed; \+https:\/\/github\.com\/weeeha\/Jobsmith\)$/);
  });

  it("the value lists match the check constraints written in the schema", () => {
    const dialect = new PgDialect();
    const checkText = (table: Parameters<typeof getTableConfig>[0], name: string): string => {
      const check = getTableConfig(table).checks.find((c) => c.name === name);
      if (!check) throw new Error(`missing ${name}`);
      return dialect.sqlToQuery(check.value).sql;
    };
    const listOf = (text: string) => [...text.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(listOf(checkText(schema.feedSource, "feed_source_kind_check"))).toEqual([...values.FEED_SOURCE_KINDS].sort());
    expect(listOf(checkText(schema.feedSource, "feed_source_health_check"))).toEqual([...values.FEED_HEALTH].sort());
    expect(listOf(checkText(schema.feedItem, "feed_item_state_check"))).toEqual([...values.FEED_ITEM_STATES].sort());
    expect(listOf(checkText(schema.feedItem, "feed_item_fit_status_check"))).toEqual([...values.FEED_FIT_STATUSES].sort());
    expect(listOf(checkText(schema.scanRun, "scan_run_trigger_check"))).toEqual([...values.SCAN_TRIGGERS].sort());
    expect(listOf(checkText(schema.scanRun, "scan_run_outcome_check"))).toEqual([...values.SCAN_OUTCOMES].sort());
  });

  it("intervals match the check and the default is one of them", () => {
    expect(values.SCAN_INTERVALS).toContain(values.DEFAULT_INTERVAL_HOURS);
    expect(values.SCAN_INTERVALS).toContain(values.PRESET_MIN_INTERVAL_HOURS);
  });

  it("every nav word is lower case", () => {
    for (const word of values.NAV_WORDS) expect(word).toBe(word.toLowerCase());
  });
});
