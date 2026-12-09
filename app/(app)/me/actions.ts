"use server";

import { revalidatePath } from "next/cache";

import { getAiDriver } from "@/lib/ai";
import { requireUser } from "@/lib/auth/session";
import { getMeter } from "@/lib/credits/meter";
import { scopedFor } from "@/lib/db/scoped";
import { ME_SECTIONS, type MeSection } from "@/lib/me/doc";
import { proposeMe, type MeProposal } from "@/lib/me/propose";
import type { Result } from "@/lib/result";
import { saveMeSection, type MeSaveResult } from "@/lib/profile/me";

/** Saves one section of the Me document; a failure carries every field message keyed by path. */
export async function saveMeSectionAction(section: MeSection, value: unknown): Promise<MeSaveResult> {
  const user = await requireUser();
  // The argument comes from the browser: a name outside the list is refused, not trusted.
  if (!(ME_SECTIONS as readonly string[]).includes(section)) {
    return { ok: false, code: "invalid", message: "Check the fields and try again.", fields: {} };
  }
  const result = await saveMeSection(scopedFor(user.id), section, value);
  if (result.ok) {
    revalidatePath("/me");
    // The header writes the headline too, which Settings shows.
    if (section === "header") revalidatePath("/settings");
  }
  return result;
}

/** Reads the saved resume into proposed sections. Nothing is stored. */
export async function proposeMeAction(): Promise<Result<MeProposal, "no_resume" | "nothing_found">> {
  const user = await requireUser();
  const result = await proposeMe(scopedFor(user.id), {
    ai: getAiDriver(),
    meter: getMeter(),
    user: { id: user.id },
    now: new Date(),
  });
  revalidatePath("/me");
  return result;
}
