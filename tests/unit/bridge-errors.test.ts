import { describe, expect, it } from "vitest";
import { BRIDGE_ERRORS } from "@/lib/bridge/errors";

const requestId = "req-test-1";

describe("BRIDGE_ERRORS", () => {
  it("unauthorized is 401 with a fixed message", () => {
    expect(BRIDGE_ERRORS.unauthorized.status).toBe(401);
    expect(BRIDGE_ERRORS.unauthorized.message({ requestId })).toBe("Missing, unknown or revoked token.");
  });

  it("rate_limited is 429 and reports the given seconds", () => {
    expect(BRIDGE_ERRORS.rate_limited.status).toBe(429);
    expect(BRIDGE_ERRORS.rate_limited.message({ requestId, seconds: 42 })).toBe(
      "Too many requests. Try again in 42 seconds.",
    );
  });

  it("not_found is 404 and names the slug", () => {
    expect(BRIDGE_ERRORS.not_found.status).toBe(404);
    expect(BRIDGE_ERRORS.not_found.message({ requestId, slug: "acme-designer" })).toBe(
      "No job with the slug acme-designer.",
    );
  });

  it("not_found names the key when one is given", () => {
    expect(BRIDGE_ERRORS.not_found.message({ requestId, slug: "acme-designer", key: "recon" })).toBe(
      "No document with the key recon on this job.",
    );
  });

  it("invalid_query and invalid_payload are 400 and pass the given text straight through", () => {
    expect(BRIDGE_ERRORS.invalid_query.status).toBe(400);
    expect(BRIDGE_ERRORS.invalid_query.message({ requestId, text: "status must be active, closed or all." })).toBe(
      "status must be active, closed or all.",
    );
    expect(BRIDGE_ERRORS.invalid_payload.status).toBe(400);
    expect(BRIDGE_ERRORS.invalid_payload.message({ requestId, text: "key: key must be a string." })).toBe(
      "key: key must be a string.",
    );
  });

  it("invalid_json is 400 with a fixed message", () => {
    expect(BRIDGE_ERRORS.invalid_json.status).toBe(400);
    expect(BRIDGE_ERRORS.invalid_json.message({ requestId })).toBe("The request body is not valid JSON.");
  });

  it("duplicate_key is 400 and names the key", () => {
    expect(BRIDGE_ERRORS.duplicate_key.status).toBe(400);
    expect(BRIDGE_ERRORS.duplicate_key.message({ requestId, key: "cv" })).toBe(
      "The key cv appears more than once in this push.",
    );
  });

  it("payload_too_large, too_many_artifacts and artifact_too_large are all 413", () => {
    expect(BRIDGE_ERRORS.payload_too_large.status).toBe(413);
    expect(BRIDGE_ERRORS.payload_too_large.message({ requestId })).toBe(
      "The request is larger than 4 MB. Push fewer files at a time.",
    );
    expect(BRIDGE_ERRORS.too_many_artifacts.status).toBe(413);
    expect(BRIDGE_ERRORS.too_many_artifacts.message({ requestId })).toBe("A push holds at most 50 documents.");
    expect(BRIDGE_ERRORS.artifact_too_large.status).toBe(413);
    expect(BRIDGE_ERRORS.artifact_too_large.message({ requestId, key: "cover-letter" })).toBe(
      "cover-letter is larger than 1 MB.",
    );
  });

  it("server_error is 500 and reports the request id, nothing else", () => {
    expect(BRIDGE_ERRORS.server_error.status).toBe(500);
    expect(BRIDGE_ERRORS.server_error.message({ requestId: "abc-123" })).toBe(
      "Something went wrong on the server. Request id abc-123.",
    );
  });

  it("origin_refused is status 403 with the Contract message", () => {
    expect(BRIDGE_ERRORS.origin_refused.status).toBe(403);
    expect(BRIDGE_ERRORS.origin_refused.message({ requestId })).toBe(
      "This endpoint does not accept requests from a browser origin.",
    );
  });

  it("every code's status is one of 400, 401, 403, 404, 409, 413, 429, 500", () => {
    const allowed = [400, 401, 403, 404, 409, 413, 429, 500];
    for (const entry of Object.values(BRIDGE_ERRORS)) {
      expect(allowed).toContain(entry.status);
    }
  });

  it("quota_storage and suspended are 403 with their own messages", () => {
    expect(BRIDGE_ERRORS.quota_storage.status).toBe(403);
    expect(BRIDGE_ERRORS.quota_storage.message({ requestId })).toBe(
      "You have used all of your storage. Delete documents or audio, or upgrade your plan.",
    );
    expect(BRIDGE_ERRORS.suspended.status).toBe(403);
    expect(BRIDGE_ERRORS.suspended.message({ requestId })).toBe("This account is suspended. Writes are paused.");
  });
});
