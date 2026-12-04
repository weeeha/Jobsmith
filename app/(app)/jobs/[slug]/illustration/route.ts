import { getUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { handleJobIllustration } from "@/lib/illustrate/image-route";

export async function GET(request: Request, ctx: RouteContext<"/jobs/[slug]/illustration">) {
  const { slug } = await ctx.params;
  const user = await getUser();
  return handleJobIllustration({ s: user ? scopedFor(user.id) : null }, slug, new URL(request.url));
}
