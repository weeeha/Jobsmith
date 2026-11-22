import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { getRegistry } from "./registry";

// The only caller of s.profile.setPack. Both pack columns change in one statement,
// and the stored version is the installed pack's version at the moment of choosing.
export async function choosePack(
  s: Scoped,
  packId: string,
): Promise<Result<{ packId: string; packVersion: number }, "unknown_pack">> {
  const loaded = getRegistry().get(packId);
  if (!loaded) return fail("unknown_pack", "That role pack is not installed here.");
  await s.profile.setPack(loaded.pack.id, loaded.pack.version);
  return ok({ packId: loaded.pack.id, packVersion: loaded.pack.version });
}
