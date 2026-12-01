import { describe, expect, it } from "vitest";
import { buildMigrateDecision } from "@/lib/deploy/build-migrate";

describe("buildMigrateDecision", () => {
  it("migrates a production build", () => {
    expect(buildMigrateDecision({ VERCEL_ENV: "production" }).migrate).toBe(true);
  });

  it("does not migrate a preview, a development build or an unknown one", () => {
    for (const VERCEL_ENV of ["preview", "development", undefined, ""]) {
      const decision = buildMigrateDecision({ VERCEL_ENV });
      expect(decision.migrate).toBe(false);
      expect(decision.reason).toContain("MIGRATE_ON_BUILD=true");
    }
  });

  it("lets a preview with its own database opt in", () => {
    expect(buildMigrateDecision({ VERCEL_ENV: "preview", MIGRATE_ON_BUILD: "true" }).migrate).toBe(true);
    expect(buildMigrateDecision({ VERCEL_ENV: "preview", MIGRATE_ON_BUILD: " TRUE " }).migrate).toBe(true);
  });

  it("MIGRATE_ON_BUILD=false turns it off, Production included", () => {
    expect(buildMigrateDecision({ VERCEL_ENV: "production", MIGRATE_ON_BUILD: "false" }).migrate).toBe(false);
  });

  it("ignores any other MIGRATE_ON_BUILD value", () => {
    expect(buildMigrateDecision({ VERCEL_ENV: "preview", MIGRATE_ON_BUILD: "yes" }).migrate).toBe(false);
    expect(buildMigrateDecision({ VERCEL_ENV: "production", MIGRATE_ON_BUILD: "1" }).migrate).toBe(true);
  });
});
