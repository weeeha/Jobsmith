import type { Scoped } from "@/lib/db/scoped";
import { CHARACTER_FAMILIES, ILLUSTRATION_STYLES, type CharacterFamily, type IllustrationStyle } from "./values";

// Handlers behind the two private image routes. The route files resolve the
// signed-in user and pass the id in, so these stay testable with PGlite.
// `s` is the signed-in user's scoped database, or null when signed out.
export type ImageRouteDeps = { s: Scoped | null };

// Job images get a new URL on every redraw (the client adds v=<updatedAt>), so
// they can be cached for good. Character sheets and the photo are replaced at
// a fixed URL, so they are never cached.
const CACHE_IMMUTABLE = "private, max-age=31536000, immutable";
const CACHE_NONE = "private, no-store";

function notFound(): Response {
  return new Response(null, { status: 404 });
}

function webp(bytes: Uint8Array, cacheControl: string): Response {
  // Copy into a plain ArrayBuffer so the body type is a valid BodyInit.
  const body = new Uint8Array(bytes.byteLength);
  body.set(bytes);
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "image/webp", "Cache-Control": cacheControl, "X-Content-Type-Options": "nosniff" },
  });
}

// "RIFF", 4 size bytes, "WEBP".
function isWebp(b: Uint8Array): boolean {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  return b.byteLength >= 12 && at(0, "RIFF") && at(8, "WEBP");
}

const unauthorized = () => new Response(null, { status: 401 });

function oneOf<T extends string>(list: readonly T[], value: string | null): T | null {
  return value !== null && (list as readonly string[]).includes(value) ? (value as T) : null;
}

export async function handleJobIllustration(deps: ImageRouteDeps, slug: string, url: URL): Promise<Response> {
  const s = deps.s;
  if (!s) return unauthorized();
  const style: IllustrationStyle | null = oneOf(ILLUSTRATION_STYLES, url.searchParams.get("style"));
  if (!style) return notFound();
  const opportunity = await s.opportunity.getBySlug(slug);
  if (!opportunity) return notFound();
  const row = await s.illustration.get(opportunity.id, style);
  // The last good image is served whatever the row's status now is, so a
  // pending or failed redraw still shows it.
  if (!row || !row.image) return notFound();
  return webp(row.image, CACHE_IMMUTABLE);
}

export async function handleCharacterImage(deps: ImageRouteDeps, url: URL): Promise<Response> {
  const s = deps.s;
  if (!s) return unauthorized();
  if (url.searchParams.get("photo") === "1") {
    const photo = await s.illustration.photo.get();
    return photo && isWebp(photo) ? webp(photo, CACHE_NONE) : notFound();
  }
  const family: CharacterFamily | null = oneOf(CHARACTER_FAMILIES, url.searchParams.get("family"));
  if (!family) return notFound();
  const row = await s.illustration.character.get(family);
  if (!row || row.status !== "done" || !row.image) return notFound();
  return webp(row.image, CACHE_NONE);
}
