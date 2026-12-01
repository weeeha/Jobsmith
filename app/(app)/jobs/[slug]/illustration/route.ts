import { getUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { handleJobIllustration } from "@/lib/illustrate/image-route";

export async function GET(request: Request, ctx: RouteContext<"/jobs/[slug]/illustration">) {
  const { slug } = await ctx.params;
  const user = await getUser();
  return handleJobIllustration({ db: getDb(), userId: user?.id ?? null }, slug, new URL(request.url));
}
