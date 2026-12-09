import { buildContextDocument, CONTEXT_MESSAGES } from "./context";
import { loadContextLibrary, loadContextPrep } from "./context-prep";
import { getActivePack } from "@/lib/packs/active";
import { packRef } from "@/lib/packs/schema";
import type { Scoped } from "@/lib/db/scoped";
import { listRefreshRequests } from "@/lib/research/refresh";
import { getJobView } from "@/lib/pipeline/read";

// The context document for one job, or null when the job is absent. The
// caller checks the slug shape first.
export async function loadContextDocument(s: Scoped, slug: string, now: Date): Promise<string | null> {
  const view = await getJobView(s, slug);
  if (!view) return null;
  const companyDocuments = await s.artifact.listLatestForCompany(view.company.id);
  const prep = await loadContextPrep(s, view.opportunity.id);
  const library = await loadContextLibrary(s);
  const refreshRequests = await listRefreshRequests(s, { opportunityId: view.opportunity.id, companyId: view.company.id });
  const active = await getActivePack(s);
  const messages = await s.message.listForOpportunity(view.opportunity.id, { limit: CONTEXT_MESSAGES });
  const messageCount = await s.message.countForOpportunity(view.opportunity.id);
  return buildContextDocument({
    view,
    companyDocuments,
    generatedAt: now,
    prep,
    library,
    refreshRequests,
    pack: packRef(active.pack),
    messages,
    messageCount,
  });
}
