import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { handleLogoDelete, handleLogoUpload } from "@/lib/companies/logo-upload";
import { getStorage } from "@/lib/storage";

// The logo is served from /api/assets/[id] like every other stored file.
export async function POST(request: Request, ctx: RouteContext<"/api/companies/[id]/logo">) {
  const user = await requireUser();
  const { id } = await ctx.params;
  return handleLogoUpload(scopedFor(user.id), { storage: getStorage() }, id, request);
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/companies/[id]/logo">) {
  const user = await requireUser();
  const { id } = await ctx.params;
  return handleLogoDelete(scopedFor(user.id), { storage: getStorage() }, id);
}
