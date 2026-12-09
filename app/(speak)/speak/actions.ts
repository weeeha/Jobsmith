"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { setSpeakOn } from "@/lib/prep/settings";
import type { Result } from "@/lib/result";
import { setSpeakCheck } from "@/lib/speak/checks";

export async function setSpeakCheckAction(itemKey: string, checked: boolean): Promise<Result<null, "invalid">> {
  const user = await requireUser();
  const out = await setSpeakCheck(scopedFor(user.id), itemKey, checked, new Date());
  if (out.ok) revalidatePath("/speak", "layout");
  return out;
}

export async function setSpeakOnAction(on: boolean): Promise<void> {
  const user = await requireUser();
  await setSpeakOn(scopedFor(user.id), on === true);
  revalidatePath("/speak", "layout");
  revalidatePath("/library");
  revalidatePath("/settings");
  revalidatePath("/jobs", "layout");
}
