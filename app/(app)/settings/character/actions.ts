"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import {
  PHOTO_MAX_BYTES,
  acceptCharacters,
  drawCharacterSafely,
  redoCharacter,
  removeCharacter,
  startCharacter,
} from "@/lib/illustrate/character";
import { illustrateDeps } from "@/lib/illustrate/deps";
import { CHARACTER_FAMILIES, type CharacterFamily } from "@/lib/illustrate/values";
import { fail, ok, type Result } from "@/lib/result";

const familySchema = z.enum(CHARACTER_FAMILIES);

function schedule(userId: string, families: CharacterFamily[], deps: ReturnType<typeof illustrateDeps>) {
  for (const family of families) {
    after(() => drawCharacterSafely(scopedFor(userId), family, deps));
  }
}

/**
 * The photo arrives as a File in the form data. The size limit is enforced
 * here, not only in the browser, and `startCharacter` checks the bytes again.
 */
export async function startCharacterAction(formData: FormData): Promise<Result<null, string>> {
  const user = await requireUser();
  const file = formData.get("photo");
  if (!(file instanceof File)) return fail("not_image", "Upload a PNG or JPEG photo.");
  if (file.size > PHOTO_MAX_BYTES) return fail("too_large", "That photo is over 8 MB. Pick a smaller one.");
  const s = scopedFor(user.id);
  const deps = illustrateDeps();
  const started = await startCharacter(s, new Uint8Array(await file.arrayBuffer()), deps);
  if (!started.ok) return started;
  schedule(user.id, started.data, deps);
  revalidatePath("/settings/character");
  return ok(null);
}

export async function redoCharacterAction(family: CharacterFamily): Promise<Result<null, string>> {
  const user = await requireUser();
  const parsed = familySchema.safeParse(family);
  if (!parsed.success) return fail("invalid", "That style does not exist.");
  const deps = illustrateDeps();
  const redone = await redoCharacter(scopedFor(user.id), parsed.data, deps);
  if (!redone.ok) return redone;
  if (redone.data.started) schedule(user.id, [parsed.data], deps);
  revalidatePath("/settings/character");
  return ok(null);
}

export async function acceptCharactersAction(): Promise<Result<null, string>> {
  const user = await requireUser();
  const accepted = await acceptCharacters(scopedFor(user.id));
  if (!accepted.ok) return accepted;
  revalidatePath("/settings/character");
  return ok(null);
}

export async function removeCharacterAction(): Promise<Result<null, string>> {
  const user = await requireUser();
  await removeCharacter(scopedFor(user.id));
  revalidatePath("/settings/character");
  return ok(null);
}
