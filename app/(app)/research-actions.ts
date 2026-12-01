"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { scopedFor, type Scoped, type ArtifactScopeRef } from "@/lib/db/scoped";
import type { FormState, FormStateWith } from "@/lib/forms/state";
import { loadContextDocument } from "@/lib/bridge/context-load";
import { REFRESH_NOTE_MAX } from "@/lib/artifacts/refresh-columns";
import { isRefreshKind } from "@/lib/research/kinds";
import { requestRefresh, cancelRefresh, startFitBriefRefresh } from "@/lib/research/refresh";
import { generateDeps } from "@/lib/generate/deps";
import { runGeneration } from "@/lib/generate/run";
import { START_MESSAGES } from "@/lib/generate/messages";
import type { StartError } from "@/lib/generate/values";
import { buildRefreshPrompt } from "@/lib/research/refresh-prompt";
import { docKeySchema, refreshTargetSchema, type RefreshTarget } from "@/lib/research/target";
import { fail, ok, type Result } from "@/lib/result";

const INVALID = "Check the highlighted fields.";

type Resolved = {
  scopeRef: ArtifactScopeRef;
  // Every job slug whose page shows this document, for revalidation.
  slugs: string[];
  // The job whose context document goes into the prompt.
  contextSlug: string | null;
  companyId: string;
  extraPaths: string[];
};

// Another user's slug or company id resolves to null, like an unknown one.
async function resolveTarget(s: Scoped, raw: unknown): Promise<Resolved | null> {
  const parsed = refreshTargetSchema.safeParse(raw);
  if (!parsed.success) return null;
  const target: RefreshTarget = parsed.data;

  if ("slug" in target) {
    const opportunity = await s.opportunity.getBySlug(target.slug);
    if (!opportunity) return null;
    const slugs =
      target.scope === "company" ? await s.opportunity.listSlugsForCompany(opportunity.companyId) : [opportunity.slug];
    return {
      scopeRef: target.scope === "company" ? { companyId: opportunity.companyId } : { opportunityId: opportunity.id },
      slugs: [...new Set([opportunity.slug, ...slugs])],
      contextSlug: opportunity.slug,
      companyId: opportunity.companyId,
      extraPaths: [],
    };
  }

  const company = await s.company.getById(target.companyId);
  if (!company) return null;
  const jobs = (await s.opportunity.listAll())
    .filter((o) => o.companyId === company.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    scopeRef: { companyId: company.id },
    slugs: jobs.map((j) => j.slug),
    contextSlug: jobs[0]?.slug ?? null,
    companyId: company.id,
    extraPaths: [`/companies/${company.id}`],
  };
}

function revalidateFor(resolved: Resolved): void {
  for (const slug of resolved.slugs) revalidatePath(`/jobs/${slug}`);
  for (const path of resolved.extraPaths) revalidatePath(path);
}

const failure = (code: string, message: string) => ({ ok: false as const, code, message });

export async function requestRefreshAction(
  target: RefreshTarget,
  docKey: string,
  note: string,
  viewedVersion: number,
): Promise<FormStateWith<{ movedFrom: number | null; version: number }>> {
  const user = await requireUser();
  const key = docKeySchema.safeParse(docKey);
  const parsedNote = z.string().max(REFRESH_NOTE_MAX * 4).safeParse(note);
  const viewed = z.number().int().min(1).safeParse(viewedVersion);
  if (!key.success || !parsedNote.success || !viewed.success) return failure("invalid", INVALID);

  const s = scopedFor(user.id);
  const resolved = await resolveTarget(s, target);
  if (!resolved) return failure("not_found", "This job no longer exists.");

  const result = await requestRefresh(s, resolved.scopeRef, key.data, { note: parsedNote.data, viewedVersion: viewed.data });
  if (!result.ok) return failure(result.code, result.message);
  revalidateFor(resolved);
  return { ok: true, data: { movedFrom: result.data.movedFrom, version: result.data.version } };
}

export async function cancelRefreshAction(target: RefreshTarget, docKey: string): Promise<FormState> {
  const user = await requireUser();
  const key = docKeySchema.safeParse(docKey);
  if (!key.success) return failure("invalid", INVALID);

  const s = scopedFor(user.id);
  const resolved = await resolveTarget(s, target);
  if (!resolved) return failure("not_found", "This job no longer exists.");

  const result = await cancelRefresh(s, resolved.scopeRef, key.data);
  if (!result.ok) return failure(result.code, result.message);
  revalidateFor(resolved);
  return { ok: true };
}

// Builds the prompt on the server, since the context builder is server code,
// and returns the text. Nothing is stored and nothing is sent.
export async function refreshPromptAction(
  target: RefreshTarget,
  docKey: string,
  note: string,
): Promise<Result<{ text: string }, "not_found" | "invalid">> {
  const user = await requireUser();
  const key = docKeySchema.safeParse(docKey);
  const parsedNote = z.string().max(REFRESH_NOTE_MAX).safeParse(note);
  if (!key.success || !parsedNote.success) return fail("invalid", INVALID);

  const s = scopedFor(user.id);
  const resolved = await resolveTarget(s, target);
  if (!resolved || resolved.contextSlug === null) return fail("not_found", "This job no longer exists.");

  const latest = await s.artifact.getLatest(resolved.scopeRef, key.data);
  if (!latest) return fail("not_found", "This document no longer exists.");
  if (!isRefreshKind(latest.kind)) return fail("invalid", "Only research documents can be refreshed.");

  const contextMd = await loadContextDocument(s, resolved.contextSlug, new Date());
  if (contextMd === null) return fail("not_found", "This job no longer exists.");

  return ok({
    text: buildRefreshPrompt({
      note: parsedNote.data,
      contextMd,
      document: { title: latest.title, key: latest.key, version: latest.version, bodyMd: latest.bodyMd },
    }),
  });
}

// The third way to refresh a fit brief: Hosted's run writes a new generated
// version. The slug is the only input; the job's own posting and resume are
// what the run reads, and the request's note is not passed.
export async function writeNewVersionAction(slug: string): Promise<Result<{ runId: string }, StartError>> {
  const user = await requireUser();
  const parsed = z.string().min(1).max(200).safeParse(slug);
  if (!parsed.success) return fail("invalid", START_MESSAGES.invalid);

  const s = scopedFor(user.id);
  const opportunity = await s.opportunity.getBySlug(parsed.data);
  if (!opportunity) return fail("not_found", START_MESSAGES.not_found);

  const deps = generateDeps();
  const started = await startFitBriefRefresh(s, deps, opportunity.id);
  if (!started.ok) return fail(started.code, started.message);
  // The run continues after the response; a second click on the same request
  // is `reused` and the first run is already going.
  if (!started.data.reused) {
    const runId = started.data.runId;
    after(() => runGeneration(scopedFor(user.id), runId, deps));
  }
  revalidatePath(`/jobs/${opportunity.slug}`);
  return ok({ runId: started.data.runId });
}
