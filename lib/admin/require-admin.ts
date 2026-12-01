import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { isAdminUser, type AdminCandidate } from "./guard";

export { isAdminUser, type AdminCandidate };

export function configuredAdminEmails(): string[] {
  try {
    return env().HOSTED?.adminEmails ?? [];
  } catch {
    return [];
  }
}

/** Whether the admin area exists on this copy at all. */
export function adminOn(): boolean {
  try {
    return features().admin;
  } catch {
    return false;
  }
}

/** For pages and server actions: the signed-in admin, or the 404 page. */
export async function requireAdmin(): Promise<AdminCandidate> {
  if (!adminOn()) notFound();
  const user = await requireUser();
  if (!isAdminUser(user, configuredAdminEmails())) notFound();
  return user;
}
