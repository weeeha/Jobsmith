// Cross-user reads for the owner's pages: counts, sums and metadata columns only.
// Every select names its columns; nothing here selects a whole row, so no resume,
// posting, document, note or model reply can reach a page.
import { and, count, desc, eq, gte, ilike, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { utcDay, utcDayStart } from "@/lib/credits/period";

export const SIGNUP_DAYS = 30;

export type Overview = {
  signups: { day: string; signups: number; verified: number }[];
  verifiedShare: number;
  activeTrials: number;
  paid: { standard: number; plus: number };
  creditsToday: number;
  globalCap: number;
  monthByTask: { task: string; credits: number }[];
  failedToday: { code: string; count: number }[];
  deletions: { pending: number; failed: number };
};

type Rows = { rows: Record<string, unknown>[] };

export async function overview(db: Db, now: Date, globalCap: number): Promise<Overview> {
  const since = new Date(utcDayStart(now).getTime() - (SIGNUP_DAYS - 1) * 86_400_000);
  const dayStart = utcDayStart(now);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const signupRows = (await db.execute(sql`
    SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
           count(*)::int AS signups,
           count(*) FILTER (WHERE email_verified)::int AS verified
    FROM "user" WHERE created_at >= ${since} GROUP BY 1
  `)) as unknown as Rows;
  const byDay = new Map(signupRows.rows.map((r) => [String(r.day), { signups: Number(r.signups), verified: Number(r.verified) }]));
  const signups = Array.from({ length: SIGNUP_DAYS }, (_, i) => {
    const day = utcDay(new Date(since.getTime() + i * 86_400_000));
    return { day, signups: byDay.get(day)?.signups ?? 0, verified: byDay.get(day)?.verified ?? 0 };
  });
  const total = signups.reduce((n, d) => n + d.signups, 0);
  const verified = signups.reduce((n, d) => n + d.verified, 0);

  const [trials] = await db
    .select({ n: count() })
    .from(schema.subscription)
    .where(and(eq(schema.subscription.plan, "trial"), sql`${schema.subscription.trialEndsAt} > ${now}`));
  const paidRows = await db
    .select({ plan: schema.subscription.plan, n: count() })
    .from(schema.subscription)
    .where(sql`${schema.subscription.plan} in ('standard', 'plus') and ${schema.subscription.status} in ('active', 'past_due')`)
    .groupBy(schema.subscription.plan);

  const [usage] = await db
    .select({ credits: schema.usageDay.credits })
    .from(schema.usageDay)
    .where(eq(schema.usageDay.day, utcDay(now)));

  const monthRows = (await db.execute(sql`
    SELECT task, (-sum(delta))::int AS credits FROM credit_ledger
    WHERE kind IN ('debit', 'refund') AND created_at >= ${monthStart} AND task IS NOT NULL
    GROUP BY task HAVING sum(delta) < 0 ORDER BY credits DESC
  `)) as unknown as Rows;

  const failedRows = await db
    .select({ code: schema.generation.errorCode, n: count() })
    .from(schema.generation)
    .where(and(eq(schema.generation.status, "failed"), gte(schema.generation.startedAt, dayStart)))
    .groupBy(schema.generation.errorCode);

  const deletionRows = await db
    .select({ status: schema.deletionJob.status, n: count() })
    .from(schema.deletionJob)
    .where(sql`${schema.deletionJob.status} in ('pending', 'deleting', 'verifying', 'failed')`)
    .groupBy(schema.deletionJob.status);
  const del = (...names: string[]) => deletionRows.filter((r) => names.includes(r.status)).reduce((n, r) => n + Number(r.n), 0);

  return {
    signups,
    verifiedShare: total === 0 ? 0 : verified / total,
    activeTrials: Number(trials?.n ?? 0),
    paid: {
      standard: Number(paidRows.find((r) => r.plan === "standard")?.n ?? 0),
      plus: Number(paidRows.find((r) => r.plan === "plus")?.n ?? 0),
    },
    creditsToday: usage?.credits ?? 0,
    globalCap,
    monthByTask: monthRows.rows.map((r) => ({ task: String(r.task), credits: Number(r.credits) })),
    failedToday: failedRows.map((r) => ({ code: r.code ?? "unknown", count: Number(r.n) })),
    deletions: { pending: del("pending", "deleting", "verifying"), failed: del("failed") },
  };
}

export type UserRow = { id: string; email: string; verified: boolean; createdAt: Date; plan: string | null; suspended: boolean };

export async function searchUsers(db: Db, term: string, limit: number): Promise<UserRow[]> {
  const needle = term.trim().replace(/[%_\\]/g, (c) => `\\${c}`);
  const rows = await db
    .select({
      id: schema.user.id,
      email: schema.user.email,
      verified: schema.user.emailVerified,
      createdAt: schema.user.createdAt,
      plan: schema.subscription.plan,
      suspendedAt: schema.creditAccount.suspendedAt,
    })
    .from(schema.user)
    .leftJoin(schema.subscription, eq(schema.subscription.userId, schema.user.id))
    .leftJoin(schema.creditAccount, eq(schema.creditAccount.userId, schema.user.id))
    .where(needle === "" ? undefined : ilike(schema.user.email, `%${needle}%`))
    .orderBy(desc(schema.user.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    verified: r.verified,
    createdAt: r.createdAt,
    plan: r.plan,
    suspended: r.suspendedAt !== null,
  }));
}

export const DETAIL_ROWS = 50;

export type UserDetail = {
  user: { id: string; email: string; verified: boolean; createdAt: Date };
  subscription: { plan: string; status: string; trialEndsAt: Date | null; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean } | null;
  account: { allowance: number; bonus: number; suspendedAt: Date | null; suspendedReason: string | null } | null;
  ledger: { kind: string; bucket: string; delta: number; task: string | null; units: number | null; balanceAfter: number; actor: string; createdAt: Date }[];
  generations: {
    task: string;
    status: string;
    credits: number;
    modelId: string | null;
    inputTokens: number | null;
    outputTokens: number | null;
    ms: number | null;
    errorCode: string | null;
    startedAt: Date;
  }[];
};

export async function userDetail(db: Db, userId: string): Promise<UserDetail | null> {
  const [u] = await db
    .select({ id: schema.user.id, email: schema.user.email, verified: schema.user.emailVerified, createdAt: schema.user.createdAt })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  if (!u) return null;
  const [sub] = await db
    .select({
      plan: schema.subscription.plan,
      status: schema.subscription.status,
      trialEndsAt: schema.subscription.trialEndsAt,
      currentPeriodEnd: schema.subscription.currentPeriodEnd,
      cancelAtPeriodEnd: schema.subscription.cancelAtPeriodEnd,
    })
    .from(schema.subscription)
    .where(eq(schema.subscription.userId, userId));
  const [account] = await db
    .select({
      allowance: schema.creditAccount.allowance,
      bonus: schema.creditAccount.bonus,
      suspendedAt: schema.creditAccount.suspendedAt,
      suspendedReason: schema.creditAccount.suspendedReason,
    })
    .from(schema.creditAccount)
    .where(eq(schema.creditAccount.userId, userId));
  const ledger = await db
    .select({
      kind: schema.creditLedger.kind,
      bucket: schema.creditLedger.bucket,
      delta: schema.creditLedger.delta,
      task: schema.creditLedger.task,
      units: schema.creditLedger.units,
      balanceAfter: schema.creditLedger.balanceAfter,
      actor: schema.creditLedger.actor,
      createdAt: schema.creditLedger.createdAt,
    })
    .from(schema.creditLedger)
    .where(eq(schema.creditLedger.userId, userId))
    .orderBy(desc(schema.creditLedger.createdAt), sql`ctid desc`)
    .limit(DETAIL_ROWS);
  const generations = await db
    .select({
      task: schema.generation.task,
      status: schema.generation.status,
      credits: schema.generation.credits,
      modelId: schema.generation.modelId,
      inputTokens: schema.generation.inputTokens,
      outputTokens: schema.generation.outputTokens,
      ms: schema.generation.ms,
      errorCode: schema.generation.errorCode,
      startedAt: schema.generation.startedAt,
    })
    .from(schema.generation)
    .where(eq(schema.generation.userId, userId))
    .orderBy(desc(schema.generation.startedAt))
    .limit(DETAIL_ROWS);
  return { user: u, subscription: sub ?? null, account: account ?? null, ledger, generations };
}
