"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { features } from "@/lib/hosted/features";
import { TERMS_VERSION } from "@/lib/legal/version";

export async function acceptTermsAction(): Promise<void> {
  const user = await requireUser();
  if (!features().legal) return;
  await scopedFor(user.id).profile.acceptTerms(TERMS_VERSION, new Date());
  revalidatePath("/", "layout");
}
