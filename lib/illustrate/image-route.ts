import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { CHARACTER_FAMILIES, ILLUSTRATION_STYLES, type CharacterFamily, type IllustrationStyle } from "./values";

// Handlers behind the two private image routes. The route files resolve the
// signed-in user and pass the id in, so these stay testable with PGlite.
export type ImageRouteDeps = { db: Db; userId: string | null };

const CACHE = "private, max-age=31536000, immutable";

function notFound(): Response {
  return new Response(null, { status: 404 });
}

function webp(bytes: Uint8Array): Response {
  // Copy into a plain ArrayBuffer so the body type is a valid BodyInit.
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "image/webp", "Cache-Control": CACHE },
  });
}

const unauthorized = () => new Response(null, { status: 401 });

function oneOf<T extends string>(list: readonly T[], value: string | null): T | null {
  return value !== null && (list as readonly string[]).includes(value) ? (value as T) : null;
}

export async function handleJobIllustration(deps: ImageRouteDeps, slug: string, url: URL): Promise<Response> {
  if (!deps.userId) return unauthorized();
  const style: IllustrationStyle | null = oneOf(ILLUSTRATION_STYLES, url.searchParams.get("style"));
  if (!style) return notFound();
  const s = scoped(deps.db, deps.userId);
  const opportunity = await s.opportunity.getBySlug(slug);
  if (!opportunity) return notFound();
  const row = await s.illustration.get(opportunity.id, style);
  if (!row || row.status !== "done" || !row.image) return notFound();
  return webp(row.image);
}

export async function handleCharacterImage(deps: ImageRouteDeps, url: URL): Promise<Response> {
  if (!deps.userId) return unauthorized();
  const s = scoped(deps.db, deps.userId);
  if (url.searchParams.get("photo") === "1") {
    const photo = await s.illustration.photo.get();
    return photo ? webp(photo) : notFound();
  }
  const family: CharacterFamily | null = oneOf(CHARACTER_FAMILIES, url.searchParams.get("family"));
  if (!family) return notFound();
  const row = await s.illustration.character.get(family);
  if (!row || row.status !== "done" || !row.image) return notFound();
  return webp(row.image);
}
