// The per-plan storage quota: artifact bodies plus stored audio and recordings.
// Only writes that add bytes ask (a push, a paste, audio, a generation start);
// reading, deleting and export are never checked.
import type { Scoped } from "@/lib/db/scoped";
import { effectivePlan, PLANS } from "@/lib/billing/plans";
import { features } from "@/lib/hosted/features";
import { fail, ok, type Result } from "@/lib/result";
import { QUOTA_MESSAGE } from "./messages";

export { QUOTA_MESSAGE };

// Reads the switch without failing a caller that runs with no environment (a
// unit test); on a running server the environment is always valid, because the
// app does not boot otherwise.
function quotaOn(): boolean {
  try {
    return features().storageQuota;
  } catch {
    return false;
  }
}

/** Bytes this account holds: document bodies (octets) plus asset bytes. */
export async function storageUsed(s: Scoped): Promise<number> {
  const [artifacts, assets] = await Promise.all([s.artifact.sumBodyBytes(), s.asset.sumBytes()]);
  return artifacts + assets;
}

/**
 * Whether a write of `addBytes` fits. `addBytes` null means the size is not
 * known yet (a document about to be written), so only a full account refuses.
 * Always ok, with no query, when the quota is off (a self-hosted copy).
 */
export async function checkStorageQuota(
  s: Scoped,
  input: { addBytes: number | null; now: Date; enabled?: boolean },
): Promise<Result<{ used: number; limit: number }, "quota_storage">> {
  if (!(input.enabled ?? quotaOn())) return ok({ used: 0, limit: Number.MAX_SAFE_INTEGER });
  const plan = effectivePlan(await s.subscription.get(), input.now);
  const limit = PLANS[plan].storageBytes;
  const used = await storageUsed(s);
  const refused = input.addBytes === null ? used >= limit : used + input.addBytes > limit;
  if (refused) return fail("quota_storage", QUOTA_MESSAGE);
  return ok({ used, limit });
}
