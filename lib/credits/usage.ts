import type { Scoped } from "@/lib/db/scoped";
import type { CreditLedgerRow } from "@/lib/db/scoped/credit-ledger";
import { METERED_TASKS, TASK_DAILY_CAPS, TTS_CREDITS_PER_1000_CHARS, type MeteredTask } from "./costs";
import { utcDayStart } from "./period";

export const USAGE_DAYS = 30;
const USAGE_ROW_LIMIT = 300;

export const TASK_LABELS: Record<MeteredTask, string> = {
  extract_posting: "Job posting read",
  score_fit: "Fit score",
  extract_resume: "Resume read",
  fit_brief: "Fit brief",
  cover_letter: "Cover letter",
  tailored_cv: "Tailored CV",
  question_bank: "Question bank",
  tts: "Voice audio",
  chat: "Chat message",
};

const GENERATION_TASKS = new Set<string>(["fit_brief", "cover_letter", "tailored_cv", "question_bank"]);

export type UsageLine = { at: Date; text: string; credits: number };

const creditsWord = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;

/**
 * The last 30 days of the ledger in words, newest first. A debit and its refund
 * are told per reservation, so a debit that touched two buckets is one line. A
 * generation names its job ("Tailored CV, Product Designer at Northwind Traders,
 * 6 credits"); a job that has since been deleted reads "a removed job".
 */
export async function usageLines(s: Scoped, now: Date): Promise<UsageLine[]> {
  const since = new Date(now.getTime() - USAGE_DAYS * 86_400_000);
  const rows = (await s.creditLedger.listUsage(since)).slice(0, USAGE_ROW_LIMIT);

  type Group = { rows: CreditLedgerRow[] };
  const groups = new Map<string, Group>();
  const order: Group[] = [];
  for (const row of rows) {
    const key = row.kind === "debit" || row.kind === "refund" ? `${row.kind}:${row.reservationId ?? row.id}` : row.id;
    let g = groups.get(key);
    if (!g) {
      g = { rows: [] };
      groups.set(key, g);
      order.push(g);
    }
    g.rows.push(row);
  }

  // A job's words come from the generation behind the debit, once per generation.
  const named = new Map<string, string | null>();
  async function jobWords(generationId: string | null): Promise<string | null> {
    if (!generationId) return null;
    if (named.has(generationId)) return named.get(generationId) ?? null;
    let words: string | null = null;
    const generation = await s.generation.getById(generationId);
    if (generation?.opportunityId) {
      const opportunity = await s.opportunity.getById(generation.opportunityId);
      if (opportunity) {
        const company = await s.company.getById(opportunity.companyId);
        words = `${opportunity.roleTitle} at ${company?.name ?? "an unknown company"}`;
      }
    }
    named.set(generationId, words);
    return words;
  }

  const lines: UsageLine[] = [];
  for (const g of order) {
    const first = g.rows[0];
    const at = g.rows.reduce((newest, r) => (r.createdAt > newest ? r.createdAt : newest), first.createdAt);
    const credits = Math.abs(g.rows.reduce((n, r) => n + r.delta, 0));
    if (first.kind === "debit" || first.kind === "refund") {
      const task = first.task as MeteredTask | null;
      const label = task && task in TASK_LABELS ? TASK_LABELS[task] : "A task";
      let where = "";
      if (task && GENERATION_TASKS.has(task)) {
        const generationId = g.rows.find((r) => r.generationId)?.generationId ?? null;
        where = `, ${(await jobWords(generationId)) ?? "a removed job"}`;
      }
      const prefix = first.kind === "refund" ? "Refund: " : "";
      lines.push({ at, text: `${prefix}${label}${where}, ${creditsWord(credits)}`, credits });
      continue;
    }
    const head =
      first.kind === "grant"
        ? first.ref?.startsWith("trial:")
          ? "Trial credits"
          : "Plan credits"
        : first.kind === "comp"
          ? "Added by support"
          : first.kind === "expire"
            ? "Credits expired"
            : "Carried over";
    lines.push({ at, text: `${head}, ${creditsWord(credits)}`, credits });
  }
  return lines.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export type DailyQuota = { task: MeteredTask; label: string; used: number; cap: number; unit: "runs" | "characters" };

/** What each task has used of today's cap, net of refunds. */
export async function dailyQuotas(s: Scoped, now: Date): Promise<DailyQuota[]> {
  const dayStart = utcDayStart(now);
  const out: DailyQuota[] = [];
  for (const task of METERED_TASKS) {
    const net = await s.creditLedger.netToday(task, dayStart);
    out.push(
      task === "tts"
        ? {
            task,
            label: TASK_LABELS[task],
            used: Math.round((net.credits * 1000) / TTS_CREDITS_PER_1000_CHARS),
            cap: TASK_DAILY_CAPS.tts,
            unit: "characters",
          }
        : { task, label: TASK_LABELS[task], used: net.reservations, cap: TASK_DAILY_CAPS[task], unit: "runs" },
    );
  }
  return out;
}
