import { env } from "@/lib/env";
import { bearerMatches } from "@/lib/jobs/auth";
import { runTickNow } from "@/lib/jobs/run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// No session cookie is read: proxy.ts leaves this path out of its matcher, so
// the bearer check below is the only guard.
async function handle(request: Request): Promise<Response> {
  const secret = env().CRON_SECRET;
  if (!secret) return new Response(null, { status: 404 });
  if (!bearerMatches(request.headers.get("authorization"), secret)) {
    return Response.json({ code: "unauthorized", message: "A bearer secret is required." }, { status: 401 });
  }
  const steps = await runTickNow();
  return Response.json({ steps }, { headers: { "Cache-Control": "no-store" } });
}

export const POST = handle;
// Vercel's scheduler calls a cron path with GET and the same bearer header.
export const GET = handle;
