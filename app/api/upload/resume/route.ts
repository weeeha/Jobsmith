import { getUser } from "@/lib/auth/session";
import { getAiDriver } from "@/lib/ai";
import { scopedFor } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import { getMeter } from "@/lib/credits/meter";
import { handleResumeUpload } from "@/lib/onboarding/upload";

export const dynamic = "force-dynamic";
// Parsing a ten page PDF and one model call fit well inside a minute.
export const maxDuration = 60;

// getUser, not requireUser: a fetch from the welcome page needs a 401 it can
// show, not a redirect to a sign-in page it would try to parse as JSON.
export async function POST(request: Request): Promise<Response> {
  const outcome = await handleResumeUpload(request, {
    user: await getUser(),
    scope: scopedFor,
    ai: getAiDriver(),
    trustedOrigins: env().TRUSTED_ORIGINS,
    meter: getMeter(),
    now: () => new Date(),
  });
  return Response.json(outcome.body, {
    status: outcome.status,
    headers: { "Cache-Control": "no-store" },
  });
}
