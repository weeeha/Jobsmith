import type { ArtifactMeta, CompanyAliasRow, CompanyRow, PersonRow, Scoped } from "@/lib/db/scoped";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import type { PersonRole } from "@/lib/pipeline/values";

export type CompanyJobRow = {
  slug: string;
  roleTitle: string;
  status: "active" | "closed";
  stageLabel: string;
  addedAt: Date;
  appliedAt: Date | null;
  lastActivityAt: Date | null;
};
export type CompanyPerson = { person: PersonRow; jobs: { slug: string; roleTitle: string; role: PersonRole }[] };
export type CompanyPageData = {
  company: CompanyRow;
  aliases: CompanyAliasRow[];
  jobs: CompanyJobRow[];
  documents: ArtifactMeta[];
  people: CompanyPerson[];
};

const time = (d: Date | null | undefined) => d?.getTime() ?? 0;

/**
 * Everything the company page shows except Feed's roles (lib/companies/open-roles.ts).
 * Plain scoped reads, no transaction and no network. Null for an unknown id
 * or another user's company.
 */
export async function loadCompanyPage(s: Scoped, companyId: string): Promise<CompanyPageData | null> {
  const company = await s.company.getById(companyId);
  if (!company) return null;

  const [aliases, opportunities, stages, lastActivity, documents, people] = await Promise.all([
    s.companyAlias.listForCompany(company.id),
    s.opportunity.listByCompany(company.id),
    s.stage.listAll(),
    s.event.lastOccurredByOpportunity(),
    s.artifact.listLatestForCompany(company.id),
    s.person.listForCompany(company.id),
  ]);

  const stageById = new Map(stages.map((st) => [st.id, st]));
  const jobs: CompanyJobRow[] = opportunities.map((o) => {
    const applied = stages.find((st) => st.opportunityId === o.id && st.kind === "applied");
    const closed = o.status === "closed";
    return {
      slug: o.slug,
      roleTitle: o.roleTitle,
      status: closed ? "closed" : "active",
      stageLabel: closed
        ? `Closed · ${o.closedReason ? CLOSED_REASON_LABELS[o.closedReason] : ""}`.trim()
        : (o.currentStageId ? stageById.get(o.currentStageId)?.label : undefined) ?? "",
      addedAt: o.createdAt,
      appliedAt: applied?.enteredAt ?? null,
      lastActivityAt: lastActivity.get(o.id) ?? null,
    };
  });
  const closedAt = new Map(opportunities.map((o) => [o.slug, o.closedAt]));
  // Active jobs first, by last activity, newest first; then closed jobs, newest closed first.
  jobs.sort((a, b) => {
    if (a.status !== b.status) return a.status === "active" ? -1 : 1;
    if (a.status === "active") return time(b.lastActivityAt ?? b.addedAt) - time(a.lastActivityAt ?? a.addedAt);
    return time(closedAt.get(b.slug)) - time(closedAt.get(a.slug));
  });

  const links = await s.opportunityPerson.listForPersonIds(people.map((p) => p.id));
  const jobById = new Map(opportunities.map((o) => [o.id, o]));
  const allJobs = links.some((l) => !jobById.has(l.opportunityId)) ? await s.opportunity.listAll() : opportunities;
  const anyJobById = new Map(allJobs.map((o) => [o.id, o]));
  const companyPeople: CompanyPerson[] = people.map((person) => ({
    person,
    jobs: links
      .filter((l) => l.personId === person.id)
      .flatMap((l) => {
        const o = anyJobById.get(l.opportunityId);
        return o ? [{ slug: o.slug, roleTitle: o.roleTitle, role: l.role as PersonRole }] : [];
      }),
  }));

  return { company, aliases, jobs, documents, people: companyPeople };
}
