import { handleGetDocument } from "@/lib/bridge/handlers";
import { productionDeps } from "@/lib/bridge/deps";

export async function GET(request: Request, ctx: RouteContext<"/api/bridge/opportunities/[slug]/artifacts/[key]">) {
  const { slug, key } = await ctx.params;
  return handleGetDocument(productionDeps(), request, slug, key);
}
