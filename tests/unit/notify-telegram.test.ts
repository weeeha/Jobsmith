import { afterEach, describe, expect, it, vi } from "vitest";
import { createTelegramDriver } from "@/lib/notify/channels/telegram";

const TOKEN = `${"1".repeat(9)}:${"A".repeat(20)}`;
const message = { subject: "s", text: "t", html: "h", telegramHtml: "<b>Jobsmith: 1 new role</b>", url: "https://app.test/feed" };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.restoreAllMocks());

describe("telegram driver", () => {
  it("posts sendMessage to api.telegram.org with chat_id, the HTML text, parse_mode HTML, previews off and one URL button 'Open Feed'", async () => {
    const fetchImpl = vi.fn(async () => json(200, { ok: true, result: { message_id: 77 } }));
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never });
    const result = await driver.send({ userId: "u", chatId: "42" }, message);
    expect(result).toEqual({ ok: true, data: { providerId: "77" } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(init.body as string)).toEqual({
      chat_id: "42",
      text: "<b>Jobsmith: 1 new role</b>",
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: "Open Feed", url: "https://app.test/feed" }]] },
    });
    expect(init.redirect).toBe("error");
  });

  it("a 403 is notify_blocked, a 429 is notify_rate_limited with retry_after, other failures are notify_error", async () => {
    const make = (response: () => Response) => createTelegramDriver({ token: TOKEN, fetchImpl: (async () => response()) as never });
    expect(await make(() => json(403, { ok: false })).send({ userId: "u", chatId: "1" }, message)).toMatchObject({ ok: false, code: "notify_blocked" });
    expect(await make(() => json(429, { ok: false, parameters: { retry_after: 17 } })).send({ userId: "u", chatId: "1" }, message)).toMatchObject({
      ok: false,
      code: "notify_rate_limited",
      retryAfterSeconds: 17,
    });
    expect(await make(() => json(500, {})).send({ userId: "u", chatId: "1" }, message)).toMatchObject({ ok: false, code: "notify_error" });
    expect(await make(() => json(200, { ok: false })).send({ userId: "u", chatId: "1" }, message)).toMatchObject({ ok: false, code: "notify_error" });
    expect(await make(() => json(200, {})).send({ userId: "u" }, message)).toMatchObject({ ok: false, code: "notify_error" });
  });

  it("a timeout is notify_timeout", async () => {
    const fetchImpl = async () => {
      throw new DOMException("timed out", "TimeoutError");
    };
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never });
    expect(await driver.send({ userId: "u", chatId: "1" }, message)).toMatchObject({ ok: false, code: "notify_timeout" });
  });

  it("the token never appears in a returned message, a thrown error or a console line", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const boom = async () => {
      throw new Error(`fetch failed for https://api.telegram.org/bot${TOKEN}/sendMessage`);
    };
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: boom as never });
    const results = [await driver.send({ userId: "u", chatId: "1" }, message), await driver.getUpdates({}), await driver.getMe()];
    await driver.reply("1", "hi");
    expect(JSON.stringify(results)).not.toContain(TOKEN);
    expect(JSON.stringify(results)).not.toContain("api.telegram.org");
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
  });

  it("getMe is cached for an hour", async () => {
    let now = 1_000_000;
    const fetchImpl = vi.fn(async () => json(200, { ok: true, result: { username: "jobsmith_bot" } }));
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never, now: () => now });
    expect(await driver.getMe()).toEqual({ username: "jobsmith_bot" });
    now += 59 * 60_000;
    await driver.getMe();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    now += 2 * 60_000;
    await driver.getMe();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("sends text of at most 4,096 characters", async () => {
    const fetchImpl = vi.fn(async () => json(200, { ok: true, result: { message_id: 1 } }));
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never });
    await driver.send({ userId: "u", chatId: "1" }, { ...message, telegramHtml: "x".repeat(9000) });
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.text).toHaveLength(4096);
  });

  it("getUpdates asks with timeout 0 and allowed_updates ['message'] and reads a 409 as a conflict", async () => {
    const fetchImpl = vi.fn(async () => json(409, { ok: false }));
    const driver = createTelegramDriver({ token: TOKEN, fetchImpl: fetchImpl as never });
    const result = await driver.getUpdates({ offset: 5 });
    expect(!result.ok && result.code).toBe("telegram_conflict");
    expect(JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ offset: 5, timeout: 0, allowed_updates: ["message"] });
  });
});
