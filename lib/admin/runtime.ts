// What the admin pages and actions call: the owner test, then lib/admin against
// the real database. Pages and app code never touch the database client.
import { getDb } from "@/lib/db/client";
import { DEFAULT_GLOBAL_DAILY_CAP } from "@/lib/credits/costs";
import { env } from "@/lib/env";
import { compCredits, suspendAccount, unsuspendAccount } from "./actions";
import { overview, searchUsers, userDetail } from "./queries";
import { configuredAdminEmails, isAdminUser, requireAdmin, type AdminCandidate } from "./require-admin";

export async function adminOverview() {
  await requireAdmin();
  return overview(getDb(), new Date(), env().HOSTED?.globalDailyCap ?? DEFAULT_GLOBAL_DAILY_CAP);
}

export async function adminSearch(term: string) {
  await requireAdmin();
  return searchUsers(getDb(), term, 50);
}

export async function adminDetail(userId: string) {
  await requireAdmin();
  return userDetail(getDb(), userId);
}

async function guard() {
  const actor = await requireAdmin();
  return { actor, adminEmails: configuredAdminEmails(), now: new Date() };
}

export async function adminComp(input: unknown) {
  return compCredits(getDb(), await guard(), input);
}
export async function adminSuspend(input: unknown) {
  return suspendAccount(getDb(), await guard(), input);
}
export async function adminUnsuspend(input: unknown) {
  return unsuspendAccount(getDb(), await guard(), input);
}

/** For the app shell: whether to show the Admin entry. No 404 here. */
export function showsAdminEntry(user: AdminCandidate | null): boolean {
  return isAdminUser(user, configuredAdminEmails());
}
