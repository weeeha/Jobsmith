import { createHash } from "node:crypto";
import type { Db } from "@/lib/db/client";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { linkByChatId, linkByCodeHash } from "@/lib/db/system";
import { syncForUser } from "../channel-state";
import { BOT_REPLIES } from "../messages";
import { NOTIFY_LIMITS, type NotifyChannelName } from "../values";

// Crockford's base32: no I, L, O or U, so a code read aloud or typed from a screen survives.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

// Decision D14: uppercase, dashes and spaces removed, I and L read as 1, O as 0.
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[-\s]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
}

export function hashCode(normalized: string): string {
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}

// 8 random characters shown XXXX-XXXX. Only the hash is stored; a newer code replaces the old one.
export async function createLinkCode(
  s: Scoped,
  now: Date,
  rand: (n: number) => Uint8Array,
): Promise<{ code: string; display: string; expiresAt: Date }> {
  const bytes = rand(NOTIFY_LIMITS.linkCodeLength);
  let code = "";
  for (let i = 0; i < NOTIFY_LIMITS.linkCodeLength; i += 1) code += ALPHABET[bytes[i]! % 32];
  const expiresAt = new Date(now.getTime() + NOTIFY_LIMITS.linkCodeTtlMs);
  const existing = await s.telegramLink.get();
  await s.telegramLink.upsert({
    status: existing?.status === "linked" ? "linked" : "pending",
    codeHash: hashCode(code),
    codeExpiresAt: expiresAt,
  });
  return { code, display: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt };
}

export type LinkDeps = {
  reply: (chatId: string, text: string) => Promise<void>;
  now: () => Date;
  configured: readonly NotifyChannelName[];
};

// The wrong-code counter (10 per chat per hour) is in memory per server instance: the spec names no
// storage for it (decision D25). Past the limit the chat is ignored for the rest of the hour.
const wrongCodes = new Map<string, { windowStart: number; count: number }>();
const HOUR_MS = 3_600_000;

function overLimit(chatId: string, now: number): boolean {
  const entry = wrongCodes.get(chatId);
  return !!entry && now - entry.windowStart < HOUR_MS && entry.count >= NOTIFY_LIMITS.wrongCodesPerHour;
}
function countWrong(chatId: string, now: number): void {
  const entry = wrongCodes.get(chatId);
  if (!entry || now - entry.windowStart >= HOUR_MS) wrongCodes.set(chatId, { windowStart: now, count: 1 });
  else entry.count += 1;
}
export function resetWrongCodeCounter(): void {
  wrongCodes.clear();
}

type Parsed = { chatId: string; text: string };
function parseUpdate(update: unknown): Parsed | null {
  const message = (update as { message?: { chat?: { id?: unknown }; text?: unknown } } | null)?.message;
  const id = message?.chat?.id;
  if ((typeof id !== "number" && typeof id !== "string") || String(id) === "") return null;
  return { chatId: String(id), text: typeof message?.text === "string" ? message.text.trim() : "" };
}

// One update from the bot, by poll or webhook. A user id never comes from the update: it comes from
// the one-time code's hash or from the chat id of an existing link, both read as ids only.
export async function handleTelegramUpdate(db: Db, update: unknown, deps: LinkDeps): Promise<void> {
  const parsed = parseUpdate(update);
  if (!parsed) return;
  const { chatId, text } = parsed;
  const now = deps.now();

  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/i.exec(text);
  if (start) {
    if (overLimit(chatId, now.getTime())) return;
    const normalized = normalizeCode(start[1] ?? "");
    const owner = normalized.length === NOTIFY_LIMITS.linkCodeLength ? await linkByCodeHash(db, hashCode(normalized), now) : null;
    if (!owner) {
      countWrong(chatId, now.getTime());
      await deps.reply(chatId, BOT_REPLIES.wrongCode);
      return;
    }
    const holder = await linkByChatId(db, chatId);
    if (holder && holder.userId !== owner.userId) {
      await deps.reply(chatId, BOT_REPLIES.linkedElsewhere);
      return;
    }
    const s = scoped(db, owner.userId);
    await s.telegramLink.upsert({ status: "linked", chatId, codeHash: null, codeExpiresAt: null, linkedAt: now, lastErrorCode: null });
    await syncForUser(s, deps.configured, now);
    await deps.reply(chatId, BOT_REPLIES.linked);
    return;
  }

  if (/^\/stop(?:@\w+)?$/i.test(text)) {
    const holder = await linkByChatId(db, chatId);
    if (!holder) {
      await deps.reply(chatId, BOT_REPLIES.other);
      return;
    }
    const s = scoped(db, holder.userId);
    await s.telegramLink.clearChat();
    await syncForUser(s, deps.configured, now);
    await deps.reply(chatId, BOT_REPLIES.unlinked);
    return;
  }

  await deps.reply(chatId, BOT_REPLIES.other);
}
