import type { Scoped } from "@/lib/db/scoped";
import { authenticate, type BridgeDeps } from "./auth";
import { bridgeError, bridgeJson } from "./http";
import { logBridgeError } from "./log";
import { FEED_LIMIT_DEFAULT, FEED_LIMIT_MAX, FEED_STATES, type WireFeedItem, type WireFeedResponse } from "./wire";

export type FeedStateFilter = (typeof FEED_STATES)[number];

// The one reader the MCP tool and GET /api/bridge/feed share: roles the user's feed found, newest
// first. `new` is the unreviewed ones, `saved` the ones added to the board, `all` every state.
export async function listFeedForBridge(s: Scoped, input: { state: FeedStateFilter; limit: number }): Promise<WireFeedItem[]> {
  const states = input.state === "new" ? (["new"] as const) : input.state === "saved" ? (["saved"] as const) : null;
  const rows = await s.feedItem.listForBridge(states, input.limit);
  return rows.map((r) => ({
    id: r.id,
    company: r.companyName,
    role: r.roleTitle,
    location: r.location,
    work_mode: r.workMode,
    fit_score: r.fitScore,
    state: r.state,
    first_seen_at: r.firstSeenAt.toISOString(),
    url: r.url,
  }));
}

export async function handleListFeed(deps: BridgeDeps, request: Request): Promise<Response> {
  const requestId = deps.requestId();
  try {
    const auth = await authenticate(deps, request, requestId, deps.now());
    if (!auth.ok) return auth.response;
    const params = new URL(request.url).searchParams;

    const stateParam = params.get("state");
    const state = stateParam === null || stateParam === "" ? "new" : stateParam;
    if (!(FEED_STATES as readonly string[]).includes(state)) {
      return bridgeError("invalid_query", requestId, { text: "state must be new, saved or all." });
    }
    const limitParam = params.get("limit");
    let limit = FEED_LIMIT_DEFAULT;
    if (limitParam !== null && limitParam !== "") {
      limit = /^\d{1,6}$/.test(limitParam) ? Number(limitParam) : 0;
      if (limit < 1 || limit > FEED_LIMIT_MAX) {
        return bridgeError("invalid_query", requestId, { text: `limit must be a whole number from 1 to ${FEED_LIMIT_MAX}.` });
      }
    }
    const items = await listFeedForBridge(auth.s, { state: state as FeedStateFilter, limit });
    const body: WireFeedResponse = { items, requestId };
    return bridgeJson(body, { requestId });
  } catch (error) {
    logBridgeError(requestId, error);
    return bridgeError("server_error", requestId);
  }
}
