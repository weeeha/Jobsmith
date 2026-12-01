import type { Scoped } from "@/lib/db/scoped";
import { DEFAULT_PACK_ID, getRegistry } from "./registry";
import type { Pack } from "./schema";

export type ActivePack = { pack: Pack; storedId: string; storedVersion: number; fallback: boolean };

export type PackNotice =
  | { kind: "missing"; packId: string; message: string }
  | { kind: "updated"; packId: string; version: number; message: string };

// The pack a profile points at. A profile with no row reads as product design at version 1;
// a stored pack that is not installed reads as product design too, and nothing is written.
export async function getActivePack(s: Scoped): Promise<ActivePack> {
  const row = await s.profile.get();
  const storedId = row?.packId ?? DEFAULT_PACK_ID;
  const storedVersion = row?.packVersion ?? 1;
  const registry = getRegistry();
  const stored = registry.get(storedId);
  if (stored) return { pack: stored.pack, storedId, storedVersion, fallback: false };
  const fallback = registry.get(DEFAULT_PACK_ID);
  if (!fallback) throw new Error(`the default pack '${DEFAULT_PACK_ID}' is not in the registry`);
  return { pack: fallback.pack, storedId, storedVersion, fallback: true };
}

export function packNotices(active: ActivePack): PackNotice[] {
  if (active.fallback) {
    return [
      {
        kind: "missing",
        packId: active.storedId,
        message: `The role pack '${active.storedId}' is not installed here. Using ${active.pack.name} until it is.`,
      },
    ];
  }
  if (active.pack.version > active.storedVersion) {
    return [
      {
        kind: "updated",
        packId: active.pack.id,
        version: active.pack.version,
        message: `The ${active.pack.name} pack was updated to version ${active.pack.version}.`,
      },
    ];
  }
  return [];
}
