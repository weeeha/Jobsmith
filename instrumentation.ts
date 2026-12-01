// Runs once when a server instance starts, before it takes requests: a bad environment
// variable or a broken pack file fails the start instead of the first request.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("@/lib/env");
    const { getRegistry } = await import("@/lib/packs/registry");
    env();
    getRegistry();
  }
}
