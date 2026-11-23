import { describe, expect, it, vi } from "vitest";
import { checkStorageQuota, storageUsed, QUOTA_MESSAGE } from "@/lib/quota/storage";
import { GB, MB, PLANS } from "@/lib/billing/plans";
import type { Scoped } from "@/lib/db/scoped";
import type { SubscriptionRow } from "@/lib/db/scoped/subscription";

const NOW = new Date("2026-11-22T10:00:00Z");

function fakeScope(used: { artifacts: number; assets: number }, sub: Partial<SubscriptionRow> | null) {
  const queries = { sub: vi.fn(async () => (sub ? ({ ...sub } as SubscriptionRow) : null)) };
  const s = {
    subscription: { get: queries.sub },
    artifact: { sumBodyBytes: vi.fn(async () => used.artifacts) },
    asset: { sumBytes: vi.fn(async () => used.assets) },
  } as unknown as Scoped;
  return { s, queries };
}

const trial = { plan: "trial", status: "trialing", trialEndsAt: new Date("2026-12-01T00:00:00Z") } as const;

describe("storageUsed", () => {
  it("adds document body bytes to asset bytes", async () => {
    const { s } = fakeScope({ artifacts: 6_000, assets: 4_000 }, null);
    expect(await storageUsed(s)).toBe(10_000);
  });
});

describe("checkStorageQuota", () => {
  it("uses the limit of the effective plan", async () => {
    const limits: [Partial<SubscriptionRow> | null, number][] = [
      [trial, 250 * MB],
      [{ plan: "free", status: "none" }, 100 * MB],
      [{ plan: "standard", status: "active" }, 2 * GB],
      [{ plan: "plus", status: "active" }, 5 * GB],
      // A lapsed trial reads as free.
      [{ plan: "trial", status: "trialing", trialEndsAt: new Date("2026-11-01T00:00:00Z") }, 100 * MB],
      [null, 100 * MB],
    ];
    for (const [sub, limit] of limits) {
      const { s } = fakeScope({ artifacts: 0, assets: 0 }, sub);
      const result = await checkStorageQuota(s, { addBytes: 1, now: NOW, enabled: true });
      expect(result).toMatchObject({ ok: true, data: { limit } });
    }
    expect(PLANS.free.storageBytes).toBe(100 * MB);
  });

  it("refuses a known size that does not fit and accepts one that does", async () => {
    const { s } = fakeScope({ artifacts: 0, assets: 99.9 * MB }, { plan: "free", status: "none" });
    const tooBig = await checkStorageQuota(s, { addBytes: 200 * 1024, now: NOW, enabled: true });
    expect(tooBig).toMatchObject({ ok: false, code: "quota_storage", message: QUOTA_MESSAGE });
    expect((await checkStorageQuota(s, { addBytes: 50 * 1024, now: NOW, enabled: true })).ok).toBe(true);
  });

  it("with an unknown size refuses only at or above the limit", async () => {
    const below = fakeScope({ artifacts: 100 * MB - 1, assets: 0 }, { plan: "free", status: "none" });
    expect((await checkStorageQuota(below.s, { addBytes: null, now: NOW, enabled: true })).ok).toBe(true);
    const at = fakeScope({ artifacts: 100 * MB, assets: 0 }, { plan: "free", status: "none" });
    expect(await checkStorageQuota(at.s, { addBytes: null, now: NOW, enabled: true })).toMatchObject({ ok: false, code: "quota_storage" });
  });

  it("is always ok and queries nothing when the quota is off", async () => {
    const { s, queries } = fakeScope({ artifacts: 10 * GB, assets: 0 }, { plan: "free", status: "none" });
    expect((await checkStorageQuota(s, { addBytes: 1 * GB, now: NOW, enabled: false })).ok).toBe(true);
    expect(queries.sub).not.toHaveBeenCalled();
    expect((s.artifact.sumBodyBytes as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    expect((s.asset.sumBytes as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });
});
