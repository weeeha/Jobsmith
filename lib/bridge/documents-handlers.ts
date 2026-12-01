import { bridgeJson, bridgeError } from "./http";
import { authenticate, type BridgeDeps } from "./auth";
import { logBridgeError } from "./log";
import { buildDocumentIndex, buildDocumentFile } from "./documents";
import { KEY_PATTERN, SLUG_PATTERN, type WireDocumentIndex, type WireScope } from "./wire";
import { getJobView } from "@/lib/pipeline/read";

export async function handleListDocuments(deps: BridgeDeps, request: Request, slug: string): Promise<Response> {
  const requestId = deps.requestId();
  try {
    const auth = await authenticate(deps, request, requestId, deps.now());
    if (!auth.ok) return auth.response;
    if (!SLUG_PATTERN.test(slug)) return bridgeError("not_found", requestId, { slug });
    const view = await getJobView(auth.s, slug);
    if (!view) return bridgeError("not_found", requestId, { slug });

    const companyDocuments = await auth.s.artifact.listLatestForCompany(view.company.id);
    const body: WireDocumentIndex = {
      documents: buildDocumentIndex({ jobDocuments: view.documents, companyDocuments }),
      requestId,
    };
    return bridgeJson(body, { requestId });
  } catch (error) {
    logBridgeError(requestId, error);
    return bridgeError("server_error", requestId);
  }
}

export async function handleGetDocument(
  deps: BridgeDeps,
  request: Request,
  slug: string,
  key: string,
): Promise<Response> {
  const requestId = deps.requestId();
  try {
    const auth = await authenticate(deps, request, requestId, deps.now());
    if (!auth.ok) return auth.response;
    if (!SLUG_PATTERN.test(slug)) return bridgeError("not_found", requestId, { slug });
    const view = await getJobView(auth.s, slug);
    if (!view) return bridgeError("not_found", requestId, { slug });

    const params = new URL(request.url).searchParams;
    const scopeParam = params.get("scope");
    if (scopeParam !== null && scopeParam !== "opportunity" && scopeParam !== "company") {
      return bridgeError("invalid_query", requestId, { text: "scope must be opportunity or company." });
    }
    const versionParam = params.get("version");
    let version: number | null = null;
    if (versionParam !== null) {
      if (!/^[0-9]+$/.test(versionParam) || Number(versionParam) < 1 || !Number.isSafeInteger(Number(versionParam))) {
        return bridgeError("invalid_query", requestId, { text: "version must be a whole number of 1 or more." });
      }
      version = Number(versionParam);
    }

    if (!KEY_PATTERN.test(key)) return bridgeError("not_found", requestId, { slug, key });

    const refs: { scope: WireScope; ref: { opportunityId: string } | { companyId: string } }[] = [];
    if (scopeParam !== "company") refs.push({ scope: "opportunity", ref: { opportunityId: view.opportunity.id } });
    if (scopeParam !== "opportunity") refs.push({ scope: "company", ref: { companyId: view.company.id } });

    for (const { scope, ref } of refs) {
      const row =
        version === null ? await auth.s.artifact.getLatest(ref, key) : await auth.s.artifact.getVersion(ref, key, version);
      if (!row) continue;
      const stage = row.stageId ? view.stages.find((st) => st.id === row.stageId) : undefined;
      const file = buildDocumentFile({ row, scope, stageLabel: stage ? stage.label : null });
      return new Response(file, {
        status: 200,
        headers: { "content-type": "text/markdown; charset=utf-8", "x-request-id": requestId, "cache-control": "no-store" },
      });
    }
    return bridgeError("not_found", requestId, { slug, key });
  } catch (error) {
    logBridgeError(requestId, error);
    return bridgeError("server_error", requestId);
  }
}
