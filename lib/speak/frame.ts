import { requireUser } from "@/lib/auth/session";
import { scopedFor, type Scoped } from "@/lib/db/scoped";
import { isSpeakOn } from "@/lib/prep/settings";
import { safeFrom } from "./from";

type Params = Record<string, string | string[] | undefined>;

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** What every module page needs first: the user's data, whether the module is on, and where Close goes. */
export async function speakFrame(searchParams: Promise<Params>): Promise<{ s: Scoped; params: Params; from: string; on: boolean }> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const params = await searchParams;
  return { s, params, from: safeFrom(firstParam(params.from)), on: await isSpeakOn(s) };
}
