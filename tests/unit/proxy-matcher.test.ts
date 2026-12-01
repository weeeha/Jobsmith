import { describe, it, expect } from "vitest";
import { AsyncLocalStorage } from "node:async_hooks";

describe("proxy matcher", () => {
  it("excludes every /api/bridge/* path, while still matching pages, /api/auth/* and a near-miss path", async () => {
    // Next's server-testing helpers expect the AsyncLocalStorage global its
    // own runtime installs; Vitest's plain Node environment does not
    // provide it automatically.
    (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("@/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    expect(matches("/api/bridge/opportunities")).toBe(false);
    expect(matches("/api/bridge/opportunities/acme-designer/artifacts")).toBe(false);
    expect(matches("/api/bridge/opportunities/acme-designer/context")).toBe(false);
    // A near-miss path that merely starts with the same characters must
    // still run the proxy: the exclusion is "api/bridge/" as a path
    // segment, not a bare string prefix match on "api/bridge".
    expect(matches("/api/bridgework")).toBe(true);
    expect(matches("/api/auth/sign-in/email")).toBe(true);
    expect(matches("/board")).toBe(true);
    expect(matches("/jobs/acme-designer")).toBe(true);
    expect(matches("/settings")).toBe(true);
    expect(matches("/")).toBe(true);
    expect(matches("/_next/static/chunk.js")).toBe(false);
  });

  it("does not run the proxy for /manifest.webmanifest, /sw.js, /icons/icon-192.png and /offline, but still does for near-miss paths", async () => {
    (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("@/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    expect(matches("/manifest.webmanifest")).toBe(false);
    expect(matches("/sw.js")).toBe(false);
    expect(matches("/icons/icon-192.png")).toBe(false);
    expect(matches("/offline")).toBe(false);
    expect(matches("/swx.js")).toBe(true);
    expect(matches("/offline-notes")).toBe(true);
    expect(matches("/icons-list")).toBe(true);
  });

  it("does not run the proxy for /api/jobs/tick, but still does for a near-miss and for pages", async () => {
    (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("@/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    expect(matches("/api/jobs/tick")).toBe(false);
    expect(matches("/api/jobs/tick/")).toBe(false);
    expect(matches("/api/jobs/ticker")).toBe(true);
    expect(matches("/api/jobs")).toBe(true);
    expect(matches("/board")).toBe(true);
  });

  it("does not run the proxy for /api/billing/webhook, but still does for a near-miss and for pages", async () => {
    (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("@/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    expect(matches("/api/billing/webhook")).toBe(false);
    expect(matches("/api/billing/webhook/")).toBe(false);
    expect(matches("/api/billing/webhooks")).toBe(true);
    expect(matches("/api/billing")).toBe(true);
    expect(matches("/settings/plan")).toBe(true);
  });

  it("excludes /api/telegram/webhook and /api/notify/unsubscribe, keeps checking near-misses and every earlier exclusion", async () => {
    (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("@/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    expect(matches("/api/telegram/webhook")).toBe(false);
    expect(matches("/api/telegram/webhook/")).toBe(false);
    expect(matches("/api/notify/unsubscribe")).toBe(false);
    expect(matches("/api/notify/unsubscribe?t=abc")).toBe(false);
    expect(matches("/api/telegram/webhooks-other")).toBe(true);
    expect(matches("/api/telegram")).toBe(true);
    expect(matches("/api/notify/other")).toBe(true);
    expect(matches("/api/notify")).toBe(true);
    expect(matches("/api/bridge/opportunities")).toBe(false);
    expect(matches("/api/billing/webhook")).toBe(false);
    expect(matches("/api/jobs/tick")).toBe(false);
    expect(matches("/api/health")).toBe(false);
    expect(matches("/manifest.webmanifest")).toBe(false);
    expect(matches("/settings")).toBe(true);
  });
});
