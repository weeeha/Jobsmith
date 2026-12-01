// The owner's three actions. Each re-checks the admin test itself, so a route is
// never the only gate, and each writes one admin_action row.
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { ADMIN_NOTE_MAX, ADMIN_REASONS } from "@/lib/db/schema/hosted";
import { scoped } from "@/lib/db/scoped";
import { ensureFreeAccount, grantCredits } from "@/lib/credits/ledger";
import { fail, ok, type Result } from "@/lib/result";
import { isAdminUser, type AdminCandidate } from "./guard";

export const COMP_MIN = 1;
export const COMP_MAX = 1000;

export type AdminActor = AdminCandidate;
export type AdminError = "not_admin" | "invalid" | "not_found";

const compSchema = z.object({
  userId: z.string().min(1),
  amount: z.number({ error: "Enter a whole number of credits." }).int("Enter a whole number of credits.").min(COMP_MIN, "Give at least 1 credit.").max(COMP_MAX, "Give at most 1,000 credits."),
  reason: z.enum(ADMIN_REASONS, { error: "Choose a reason." }),
  note: z.string().max(ADMIN_NOTE_MAX, "Keep the note under 200 characters.").optional(),
});
const suspendSchema = z.object({
  userId: z.string().min(1),
  reason: z.enum(["abuse", "payment_dispute", "other"], { error: "Choose a reason." }),
});
const unsuspendSchema = z.object({ userId: z.string().min(1) });

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the request.";
}

type Guard = { actor: AdminActor; adminEmails: readonly string[]; now: Date };

export async function compCredits(db: Db, guard: Guard, input: unknown): Promise<Result<{ balance: number }, AdminError>> {
  if (!isAdminUser(guard.actor, guard.adminEmails)) return fail("not_admin", "Not found.");
  const parsed = compSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", firstIssue(parsed.error));
  const { userId, amount, reason, note } = parsed.data;
  return db.transaction(async (tx) => {
    const [target] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, userId));
    if (!target) return fail("not_found", "No such account.");
    const s = scoped(tx, userId);
    await ensureFreeAccount(s, guard.now);
    const [action] = await tx
      .insert(schema.adminAction)
      .values({ adminUserId: guard.actor.id, targetUserId: userId, action: "comp", amount, reason, note: note ?? null })
      .returning({ id: schema.adminAction.id });
    await grantCredits(s, { bucket: "bonus", amount, kind: "comp", ref: `admin:${action.id}`, actor: "admin", now: guard.now });
    const account = await s.creditAccount.get();
    return ok({ balance: (account?.allowance ?? 0) + (account?.bonus ?? 0) });
  });
}

export async function suspendAccount(db: Db, guard: Guard, input: unknown): Promise<Result<null, AdminError>> {
  if (!isAdminUser(guard.actor, guard.adminEmails)) return fail("not_admin", "Not found.");
  const parsed = suspendSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", firstIssue(parsed.error));
  const { userId, reason } = parsed.data;
  return db.transaction(async (tx) => {
    const [target] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, userId));
    if (!target) return fail("not_found", "No such account.");
    const s = scoped(tx, userId);
    await ensureFreeAccount(s, guard.now);
    await s.creditAccount.update({ suspendedAt: guard.now, suspendedReason: reason });
    await tx.insert(schema.adminAction).values({ adminUserId: guard.actor.id, targetUserId: userId, action: "suspend", reason });
    return ok(null);
  });
}

export async function unsuspendAccount(db: Db, guard: Guard, input: unknown): Promise<Result<null, AdminError>> {
  if (!isAdminUser(guard.actor, guard.adminEmails)) return fail("not_admin", "Not found.");
  const parsed = unsuspendSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", firstIssue(parsed.error));
  const { userId } = parsed.data;
  return db.transaction(async (tx) => {
    const s = scoped(tx, userId);
    const account = await s.creditAccount.get();
    if (!account) return fail("not_found", "No such account.");
    await s.creditAccount.update({ suspendedAt: null, suspendedReason: null });
    await tx.insert(schema.adminAction).values({ adminUserId: guard.actor.id, targetUserId: userId, action: "unsuspend", reason: "other" });
    return ok(null);
  });
}
