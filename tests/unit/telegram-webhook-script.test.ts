import { describe, expect, it } from "vitest";
import { buildWebhookRequest } from "@/lib/notify/webhook-request";
import { readCappedBody, verifyWebhookSecret } from "@/lib/notify/webhook";

const env = { APP_URL: "https://jobs.example.test/", TELEGRAM_BOT_TOKEN: `${"3".repeat(9)}:${"C".repeat(20)}`, TELEGRAM_WEBHOOK_SECRET: "s".repeat(32) };

describe("buildWebhookRequest", () => {
  it("registers <APP_URL>/api/telegram/webhook with secret_token and allowed_updates ['message']", () => {
    const request = buildWebhookRequest(env, false);
    expect(request.url).toBe(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`);
    expect(request.body).toEqual({ url: "https://jobs.example.test/api/telegram/webhook", secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] });
  });

  it("--remove builds a deleteWebhook request", () => {
    const request = buildWebhookRequest(env, true);
    expect(request.url).toBe(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/deleteWebhook`);
    expect(request.body).toEqual({ drop_pending_updates: false });
  });

  it("refuses without APP_URL, TELEGRAM_BOT_TOKEN or a 32-character secret, naming the variable and never the token", () => {
    expect(() => buildWebhookRequest({ ...env, APP_URL: "" }, false)).toThrow("APP_URL");
    expect(() => buildWebhookRequest({ ...env, TELEGRAM_BOT_TOKEN: "" }, false)).toThrow("TELEGRAM_BOT_TOKEN");
    expect(() => buildWebhookRequest({ ...env, TELEGRAM_WEBHOOK_SECRET: "s".repeat(31) }, false)).toThrow("TELEGRAM_WEBHOOK_SECRET");
    for (const bad of [{ ...env, APP_URL: "" }, { ...env, TELEGRAM_WEBHOOK_SECRET: "short" }]) {
      try {
        buildWebhookRequest(bad, false);
      } catch (error) {
        expect((error as Error).message).not.toContain(env.TELEGRAM_BOT_TOKEN);
      }
    }
  });
});

describe("verifyWebhookSecret", () => {
  const secret = "S".repeat(32);
  it("compares with timingSafeEqual after hashing: wrong values of the same and of another length are refused", () => {
    expect(verifyWebhookSecret(secret, secret)).toBe(true);
    expect(verifyWebhookSecret("T".repeat(32), secret)).toBe(false);
    expect(verifyWebhookSecret("S".repeat(31), secret)).toBe(false);
    expect(verifyWebhookSecret("S".repeat(33), secret)).toBe(false);
    expect(verifyWebhookSecret(null, secret)).toBe(false);
    expect(verifyWebhookSecret("", "")).toBe(false);
  });
});

describe("readCappedBody", () => {
  it("returns the text under the cap and null over it, by header or by stream", async () => {
    expect(await readCappedBody(new Request("https://x.test", { method: "POST", body: "hello" }))).toBe("hello");
    expect(await readCappedBody(new Request("https://x.test", { method: "POST", body: "x".repeat(100) }), 50)).toBeNull();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("x".repeat(40)));
        controller.enqueue(new TextEncoder().encode("x".repeat(40)));
        controller.close();
      },
    });
    const noLength = new Request("https://x.test", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect(await readCappedBody(noLength, 50)).toBeNull();
  });
});
