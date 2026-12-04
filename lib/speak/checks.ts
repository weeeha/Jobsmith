import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { SPEAK_CHECK_KEY } from "./keys";

/** Ticks or unticks a clean take. The key is checked here, so a hand-made request cannot store anything else. */
export async function setSpeakCheck(s: Scoped, itemKey: string, checked: boolean, now: Date): Promise<Result<null, "invalid">> {
  if (typeof itemKey !== "string" || !SPEAK_CHECK_KEY.test(itemKey) || typeof checked !== "boolean") {
    return fail("invalid", "This line cannot be ticked.");
  }
  await s.speakCheck.set(itemKey, checked, now);
  return ok(null);
}
