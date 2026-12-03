// Runs once when a server instance starts, before it takes requests: a bad environment
// variable or a broken pack file fails the start instead of the first request.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Before any request can load pdf.js (lib/polyfills/uint8array-base64.ts).
    const { installUint8ArrayBase64 } = await import("@/lib/polyfills/uint8array-base64");
    installUint8ArrayBase64();
    const { env } = await import("@/lib/env");
    const { getRegistry } = await import("@/lib/packs/registry");
    env();
    getRegistry();
  }
}
