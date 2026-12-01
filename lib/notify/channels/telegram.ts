import { fail, ok, type Result } from "@/lib/result";
import type { ChannelDriver, ChannelSendResult } from "./driver";
import { NOTIFY_LIMITS } from "../values";

// Telegram's host is fixed, so this uses a plain fetch with a 10-second timeout and nothing goes
// through the fetch guard. Nothing thrown is ever returned or logged: an error message can embed the
// request URL and so the bot token.
const API = "https://api.telegram.org";
const TIMEOUT_MS = 10_000;
const BOT_NAME_TTL_MS = 3_600_000;

export type TelegramUpdate = { update_id: number; message?: { chat?: { id?: number | string; type?: string }; text?: string } };

export type TelegramDriver = ChannelDriver & {
  getMe(): Promise<{ username: string } | null>;
  getUpdates(input: { offset?: number }): Promise<Result<TelegramUpdate[], "telegram_conflict" | "notify_error">>;
  reply(chatId: string, text: string): Promise<void>;
};

type CallResult = { status: number; body: unknown } | "timeout" | "error";

export function createTelegramDriver(input: { token: string; fetchImpl?: typeof fetch; timeoutMs?: number; now?: () => number }): TelegramDriver {
  const doFetch = input.fetchImpl ?? fetch;
  const timeoutMs = input.timeoutMs ?? TIMEOUT_MS;
  const clock = input.now ?? Date.now;
  let botName: { username: string; at: number } | null = null;

  async function call(method: string, payload: Record<string, unknown>, verb: "POST" | "GET" = "POST"): Promise<CallResult> {
    try {
      const response = await doFetch(`${API}/bot${input.token}/${method}`, {
        method: verb,
        headers: verb === "POST" ? { "content-type": "application/json" } : undefined,
        body: verb === "POST" ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
      });
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // A non-JSON body reads as an error below.
      }
      return { status: response.status, body };
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      return name === "TimeoutError" || name === "AbortError" ? "timeout" : "error";
    }
  }

  return {
    channel: "telegram",
    async send(target, message): Promise<ChannelSendResult> {
      if (!target.chatId) return { ok: false, code: "notify_error", message: "No chat is linked." };
      const result = await call("sendMessage", {
        chat_id: target.chatId,
        text: message.telegramHtml.slice(0, NOTIFY_LIMITS.telegramTextMax),
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [[{ text: "Open Feed", url: message.url }]] },
      });
      if (result === "timeout") return { ok: false, code: "notify_timeout", message: "Telegram did not answer in time." };
      if (result === "error") return { ok: false, code: "notify_error", message: "Telegram could not be reached." };
      if (result.status === 403) return { ok: false, code: "notify_blocked", message: "The chat blocked the bot." };
      if (result.status === 429) {
        const retry = (result.body as { parameters?: { retry_after?: unknown } } | null)?.parameters?.retry_after;
        return {
          ok: false,
          code: "notify_rate_limited",
          message: "Telegram asked to slow down.",
          retryAfterSeconds: typeof retry === "number" && retry > 0 ? retry : undefined,
        };
      }
      const body = result.body as { ok?: boolean; result?: { message_id?: number } } | null;
      if (result.status >= 200 && result.status < 300 && body?.ok) {
        const id = body.result?.message_id;
        return { ok: true, data: { providerId: id === undefined ? null : String(id) } };
      }
      return { ok: false, code: "notify_error", message: "Telegram did not accept the message." };
    },

    async getMe() {
      if (botName && clock() - botName.at < BOT_NAME_TTL_MS) return { username: botName.username };
      const result = await call("getMe", {}, "GET");
      if (result === "timeout" || result === "error" || result.status !== 200) return null;
      const username = (result.body as { result?: { username?: unknown } } | null)?.result?.username;
      if (typeof username !== "string") return null;
      botName = { username, at: clock() };
      return { username };
    },

    async getUpdates({ offset }) {
      const result = await call("getUpdates", { ...(offset === undefined ? {} : { offset }), timeout: 0, allowed_updates: ["message"] });
      if (result === "timeout" || result === "error") return fail("notify_error", "Telegram could not be read.");
      if (result.status === 409) return fail("telegram_conflict", "Another reader holds this bot.");
      const body = result.body as { ok?: boolean; result?: TelegramUpdate[] } | null;
      if (result.status !== 200 || !body?.ok || !Array.isArray(body.result)) return fail("notify_error", "Telegram could not be read.");
      return ok(body.result);
    },

    async reply(chatId, text) {
      await call("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true } });
    },
  };
}
