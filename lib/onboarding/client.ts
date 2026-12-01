export type UploadResponse =
  | { ok: true; generationId: string }
  | { ok: false; code: string; message: string };

const NETWORK_MESSAGE = "We could not reach the server. Try again, or paste your resume instead.";

/** Posts a chosen file or pasted text to the upload route and reads its answer. */
export async function uploadResume(
  input: File | string,
  fetchImpl: typeof fetch = fetch,
): Promise<UploadResponse> {
  try {
    let init: RequestInit;
    if (typeof input === "string") {
      init = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: input }) };
    } else {
      const form = new FormData();
      form.set("file", input);
      init = { method: "POST", body: form };
    }
    const response = await fetchImpl("/api/upload/resume", init);
    const body = (await response.json()) as UploadResponse;
    if (typeof body === "object" && body !== null && "ok" in body) return body;
    return { ok: false, code: "network", message: NETWORK_MESSAGE };
  } catch {
    return { ok: false, code: "network", message: NETWORK_MESSAGE };
  }
}
