import { QUOTA_MESSAGE } from "@/lib/quota/messages";

export type BridgeErrorCode =
  | "unauthorized"
  | "origin_refused"
  | "rate_limited"
  | "not_found"
  | "invalid_query"
  | "invalid_json"
  | "invalid_payload"
  | "duplicate_key"
  | "payload_too_large"
  | "too_many_artifacts"
  | "too_many_segments"
  | "artifact_too_large"
  | "quota_storage"
  | "suspended"
  | "server_error";

// text carries the already-composed message for the two codes whose wording
// depends on which endpoint raised them (invalid_query: a list-only or a
// push-only sentence; invalid_payload: whatever firstIssue produced for this
// request), so BRIDGE_ERRORS itself does not need to know which endpoint is
// calling it.
export type BridgeErrorDetail = { slug?: string; key?: string; seconds?: number; text?: string };

export const BRIDGE_ERRORS: Record<
  BridgeErrorCode,
  { status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500; message(detail: BridgeErrorDetail & { requestId: string }): string }
> = {
  unauthorized: {
    status: 401,
    message: () => "Missing, unknown or revoked token.",
  },
  origin_refused: {
    status: 403,
    message: () => "This endpoint does not accept requests from a browser origin.",
  },
  rate_limited: {
    status: 429,
    message: (d) => `Too many requests. Try again in ${d.seconds} seconds.`,
  },
  not_found: {
    status: 404,
    message: (d) => (d.key ? `No document with the key ${d.key} on this job.` : `No job with the slug ${d.slug}.`),
  },
  invalid_query: {
    status: 400,
    message: (d) => d.text ?? "",
  },
  invalid_json: {
    status: 400,
    message: () => "The request body is not valid JSON.",
  },
  invalid_payload: {
    status: 400,
    message: (d) => d.text ?? "",
  },
  duplicate_key: {
    status: 400,
    message: (d) => `The key ${d.key} appears more than once in this push.`,
  },
  payload_too_large: {
    status: 413,
    message: () => "The request is larger than 4 MB. Push fewer files at a time.",
  },
  too_many_artifacts: {
    status: 413,
    message: () => "A push holds at most 50 documents.",
  },
  too_many_segments: {
    status: 413,
    message: () => "An audio upload holds at most 50 clips.",
  },
  artifact_too_large: {
    status: 413,
    message: (d) => `${d.key} is larger than 1 MB.`,
  },
  quota_storage: {
    status: 403,
    message: () => QUOTA_MESSAGE,
  },
  suspended: {
    status: 403,
    message: () => "This account is suspended. Writes are paused.",
  },
  server_error: {
    status: 500,
    message: (d) => `Something went wrong on the server. Request id ${d.requestId}.`,
  },
};
