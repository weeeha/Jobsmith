import { eq } from "drizzle-orm";
import { getAiDriver } from "@/lib/ai";
import { getMeter } from "@/lib/credits/meter";
import * as schema from "@/lib/db/schema";
import type { Scoped } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { TERMS_VERSION } from "@/lib/legal/version";
import type { GenerateDeps } from "./start";

/**
 * Hosted only: an unverified address or out-of-date terms stop a run before it
 * costs anything. A self-hosted copy has neither, so it always passes.
 */
export async function hostedGate(s: Scoped): Promise<{ ok: true } | { ok: false; code: "terms_required" | "suspended" }> {
  if (!features().hosted) return { ok: true };
  const [user] = await s.db
    .select({ verified: schema.user.emailVerified })
    .from(schema.user)
    .where(eq(schema.user.id, s.userId));
  const profile = await s.profile.get();
  if (!user?.verified || profile?.termsVersion !== TERMS_VERSION) return { ok: false, code: "terms_required" };
  return { ok: true };
}

export function generateDeps(): GenerateDeps {
  return {
    ai: getAiDriver(),
    meter: getMeter(),
    now: () => new Date(),
    modelWrite: env().AI?.modelWrite,
    gate: hostedGate,
  };
}
