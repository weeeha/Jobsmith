import { describe, expect, it } from "vitest";
import { packNotices, type ActivePack } from "@/lib/packs/active";
import { builtinPacks } from "@/lib/packs/builtin";

const base = builtinPacks()[0]!;
const active = (over: Partial<ActivePack> & { version?: number; name?: string }): ActivePack => ({
  pack: { ...base, version: over.version ?? base.version, name: over.name ?? base.name },
  storedId: over.storedId ?? base.id,
  storedVersion: over.storedVersion ?? base.version,
  fallback: over.fallback ?? false,
});

describe("packNotices", () => {
  it("says \"The role pack 'sales' is not installed here. Using Product design until it is.\"", () => {
    const notices = packNotices(active({ storedId: "sales", fallback: true }));
    expect(notices).toEqual([
      {
        kind: "missing",
        packId: "sales",
        message: "The role pack 'sales' is not installed here. Using Product design until it is.",
      },
    ]);
  });

  it("says 'The Software engineering pack was updated to version 2.' when the loaded version is above the stored one", () => {
    const notices = packNotices(active({ name: "Software engineering", version: 2, storedVersion: 1 }));
    expect(notices).toEqual([
      {
        kind: "updated",
        packId: base.id,
        version: 2,
        message: "The Software engineering pack was updated to version 2.",
      },
    ]);
  });

  it("returns no notice when versions match or the loaded version is lower", () => {
    expect(packNotices(active({ version: 2, storedVersion: 2 }))).toEqual([]);
    expect(packNotices(active({ version: 1, storedVersion: 3 }))).toEqual([]);
  });
});
