import { countUsers } from "@/lib/auth/users";
import { getDb } from "@/lib/db/client";
import { scopedFor } from "@/lib/db/scoped";
import { getEmailDriver } from "@/lib/email";
import { features } from "@/lib/hosted/features";
import { effectivePlan } from "@/lib/billing/plans";

export type AccountSummary = {
  jobs: number;
  documents: number;
  clips: number;
  // A self-hosted instance cannot delete its last account.
  onlyAccount: boolean;
  emailEnabled: boolean;
  // Standard or Plus right now: deleting ends the subscription with no refund.
  paid: boolean;
};

export async function loadAccountSummary(userId: string): Promise<AccountSummary> {
  const s = scopedFor(userId);
  const [jobs, documents, assets, users, sub] = await Promise.all([
    s.opportunity.listAll(),
    s.artifact.listAll(),
    s.asset.totals(),
    countUsers(getDb()),
    s.subscription.get(),
  ]);
  const plan = effectivePlan(sub, new Date());
  return {
    jobs: jobs.length,
    documents: documents.length,
    clips: assets.clips,
    onlyAccount: !features().hosted && users <= 1,
    emailEnabled: getEmailDriver() !== null,
    paid: plan === "standard" || plan === "plus",
  };
}
