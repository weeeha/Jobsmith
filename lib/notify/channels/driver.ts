import type { NotifyChannelName } from "../values";

export type NotifyErrorCode = "notify_blocked" | "notify_rate_limited" | "notify_timeout" | "notify_error";

export type ChannelTarget = { chatId?: string; email?: string; userId: string };

// One message in every shape a channel needs: the Telegram HTML, the email parts and the link.
export type ChannelMessage = {
  subject: string;
  text: string;
  html: string;
  telegramHtml: string;
  url: string;
  headers?: Record<string, string>;
};

// A failure may carry `retryAfterSeconds` (Telegram's `retry_after`, decision D17).
export type ChannelSendResult =
  | { ok: true; data: { providerId: string | null } }
  | { ok: false; code: NotifyErrorCode; message: string; retryAfterSeconds?: number };

export interface ChannelDriver {
  readonly channel: NotifyChannelName;
  send(target: ChannelTarget, message: ChannelMessage): Promise<ChannelSendResult>;
}
