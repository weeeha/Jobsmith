// POST /api/companies/[id]/logo: one image as multipart (field "file").
// DELETE removes it. The body is read under a byte cap before it is parsed,
// so a lying Content-Length cannot make the server buffer more.
import { z } from "zod";
import type { Scoped } from "@/lib/db/scoped";
import type { Storage } from "@/lib/storage/driver";
import { readCapped } from "@/lib/audio/recording-upload";
import { checkStorageQuota } from "@/lib/quota/storage";
import { LOGO_MAX_BYTES, LOGO_SIZE_MESSAGE, removeCompanyLogo, setCompanyLogo } from "./logo";

const BODY_CAP = LOGO_MAX_BYTES + 65_536;
const idSchema = z.string().uuid();

function json(body: object, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
const notFound = () => json({ error: "This company no longer exists." }, 404);

export async function handleLogoUpload(s: Scoped, deps: { storage: Storage }, companyId: string, request: Request): Promise<Response> {
  if (!idSchema.safeParse(companyId).success) return notFound();
  const raw = await readCapped(request, BODY_CAP);
  if (raw === null) return json({ error: LOGO_SIZE_MESSAGE }, 413);

  let form: FormData;
  try {
    form = await new Response(raw as BodyInit, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return json({ error: "The upload is not a form." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return json({ error: "Choose an image to upload." }, 400);
  if (file.size > LOGO_MAX_BYTES) return json({ error: LOGO_SIZE_MESSAGE }, 413);

  const quota = await checkStorageQuota(s, { addBytes: file.size, now: new Date() });
  if (!quota.ok) return json({ error: quota.message }, 403);

  const result = await setCompanyLogo(s, deps, { companyId, bytes: new Uint8Array(await file.arrayBuffer()) });
  if (result.ok) return json({ assetId: result.data.assetId }, 201);
  const status = result.code === "too_large" ? 413 : result.code === "not_found" ? 404 : 400;
  return json({ error: result.message }, status);
}

export async function handleLogoDelete(s: Scoped, deps: { storage: Storage }, companyId: string): Promise<Response> {
  if (!idSchema.safeParse(companyId).success) return notFound();
  const result = await removeCompanyLogo(s, deps, companyId);
  if (!result.ok) return notFound();
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
