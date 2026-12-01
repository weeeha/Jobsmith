import sharp from "sharp";
import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { PHOTO_MAX_BYTES } from "./crop";
import type { IllustrateDeps } from "./deps";
import { logIllustration, logIllustrationError, type IllustrationLogLine } from "./log";
import { buildSheetPrompt } from "./prompt";
import { IMAGE_TIMEOUT_MS, startOfUtcDay } from "./run";
import { CHARACTER_FAMILIES, type CharacterFamily } from "./values";
import { MAX_INPUT_PIXELS, toWebp } from "./webp";

export { PHOTO_MAX_BYTES };
export const PHOTO_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type StartError = "too_large" | "not_image" | "capped" | "off" | "exists";
export type RedoError = "no_photo" | "capped" | "off";

const MESSAGES: Record<StartError | RedoError | "not_ready", string> = {
  too_large: "That photo is over 4 MB. Pick a smaller one.",
  not_image: "Upload a PNG or JPEG photo.",
  capped: "You have reached today's drawing limit. Try again tomorrow.",
  off: "Drawing is not switched on for this app.",
  exists: "You already have a character. Remove it first to make a new one.",
  no_photo: "The photo is gone, so the drawings cannot be redone. Upload a photo again.",
  not_ready: "Wait until all four drawings are done.",
};

function messageOf(code: keyof typeof MESSAGES): string {
  return MESSAGES[code];
}

// PNG and JPEG by their first bytes. The type the browser or the file name
// claims is not trusted.
function isPngOrJpeg(b: Uint8Array): boolean {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng = b.byteLength >= png.length && png.every((v, i) => b[i] === v);
  const isJpeg = b.byteLength >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return isPng || isJpeg;
}

async function underCap(s: Scoped, deps: IllustrateDeps, needed: number): Promise<boolean> {
  return (await s.illustration.runsSince(startOfUtcDay(deps.now()))) + needed <= deps.dailyCap;
}

/**
 * Stores the photo (as webp, which the photo route serves) and claims every
 * family as pending. Returns the families this call claimed: a family already
 * pending belongs to a run in flight and is not claimed twice. The caller
 * hands each returned family to `drawCharacterSafely` through `after()`.
 */
export async function startCharacter(
  s: Scoped,
  photo: Uint8Array,
  deps: IllustrateDeps,
): Promise<Result<CharacterFamily[], StartError>> {
  if (deps.image === null) return fail("off", messageOf("off"));
  if (photo.byteLength > PHOTO_MAX_BYTES) return fail("too_large", messageOf("too_large"));
  if (!isPngOrJpeg(photo)) return fail("not_image", messageOf("not_image"));
  // Accepted sheets are never overwritten: the user removes them first.
  for (const family of CHARACTER_FAMILIES) {
    if ((await s.illustration.character.get(family))?.accepted) return fail("exists", messageOf("exists"));
  }
  // Four sheets are four image runs: all or none.
  if (!(await underCap(s, deps, CHARACTER_FAMILIES.length))) return fail("capped", messageOf("capped"));
  let webp: Uint8Array;
  try {
    webp = await toWebp(photo);
  } catch {
    return fail("not_image", messageOf("not_image"));
  }
  await s.illustration.photo.put(webp);
  const claimed: CharacterFamily[] = [];
  for (const family of CHARACTER_FAMILIES) {
    const first = await s.illustration.character.claim(family, deps.now());
    const claim = first.claimed ? first : await s.illustration.character.reclaim(family, deps.now());
    if (claim.claimed) claimed.push(family);
  }
  return ok(claimed);
}

/**
 * Draws one family's sheet from the photo, the only reference, and settles
 * the row. The only thing ever handed to `after()` for a character: it never
 * throws and never leaves its row `pending`. Every write carries this run's
 * own `startedAt`, captured before anything can throw, so a late run never
 * settles a newer redo's row.
 */
export async function drawCharacterSafely(s: Scoped, family: CharacterFamily, deps: IllustrateDeps): Promise<void> {
  let startedAt: Date | null = null;
  const began = deps.now().getTime();
  const log = (line: Pick<IllustrationLogLine, "outcome" | "reason" | "modelId">) =>
    logIllustration({ opportunityId: null, style: family, ms: deps.now().getTime() - began, ...line });
  try {
    const row = await s.illustration.character.get(family);
    if (!row || row.status !== "pending") return;
    startedAt = row.startedAt;
    const claimedAt = startedAt;

    const settleFailed = async (reason: NonNullable<IllustrationLogLine["reason"]>) => {
      const written = await s.illustration.character.settle(family, claimedAt, { status: "failed" });
      log({ outcome: written ? "failed" : "late", reason, modelId: null });
    };

    const photo = await s.illustration.photo.get();
    if (!photo) return settleFailed("run_error");
    if (deps.image === null) return settleFailed("image_off");
    // Stored as webp; the image command is handed a PNG.
    const ref = new Uint8Array(await sharp(photo, { limitInputPixels: MAX_INPUT_PIXELS }).png().toBuffer());
    const generated = await deps.image.generate({
      prompt: buildSheetPrompt(family),
      refs: [ref],
      timeoutMs: IMAGE_TIMEOUT_MS,
    });
    if (!generated.ok) return settleFailed(generated.code);
    const webp = await toWebp(generated.data.png);
    const written = await s.illustration.character.settle(family, claimedAt, { status: "done", image: webp });
    log({ outcome: written ? "done" : "late", reason: null, modelId: generated.data.modelId });
  } catch (error) {
    logIllustrationError(null, family, error);
    try {
      if (startedAt) await s.illustration.character.settle(family, startedAt, { status: "failed" });
    } catch (secondError) {
      logIllustrationError(null, family, secondError);
    }
  }
}

/**
 * Redraws one family from the photo. Allowed only while the photo exists.
 * `started` is false when the family is already pending (a run in flight).
 */
export async function redoCharacter(
  s: Scoped,
  family: CharacterFamily,
  deps: IllustrateDeps,
): Promise<Result<{ started: boolean }, RedoError>> {
  if (deps.image === null) return fail("off", messageOf("off"));
  if ((await s.illustration.photo.get()) === null) return fail("no_photo", messageOf("no_photo"));
  if (!(await underCap(s, deps, 1))) return fail("capped", messageOf("capped"));
  const claim = await s.illustration.character.reclaim(family, deps.now());
  return ok({ started: claim.claimed });
}

/** Needs all four families done. Marks them accepted and deletes the photo. */
export async function acceptCharacters(s: Scoped): Promise<Result<null, "not_ready">> {
  for (const family of CHARACTER_FAMILIES) {
    const row = await s.illustration.character.get(family);
    if (!row || row.status !== "done" || !row.image) return fail("not_ready", messageOf("not_ready"));
  }
  await s.illustration.character.acceptAll();
  await s.illustration.photo.delete();
  return ok(null);
}

/** Deletes a photo older than 7 days. Called when a page that shows it loads. */
export async function expireCharacterPhoto(s: Scoped, now: Date): Promise<void> {
  await s.illustration.photo.deleteIfOlderThan(new Date(now.getTime() - PHOTO_MAX_AGE_MS));
}

/** The "Remove my character" button: every sheet and the photo. */
export async function removeCharacter(s: Scoped): Promise<void> {
  await s.illustration.character.deleteAll();
  await s.illustration.photo.delete();
}
