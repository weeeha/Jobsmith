// Groups a job's messages into threads for the Communications tab. A thread
// is the messages that share a thread key, or, without one, the same person
// (or counterpart name) and the same subject once reply and forward prefixes
// are stripped.
import type { MessageChannel } from "@/lib/db/schema/message";

export type ThreadableMessage = {
  id: string;
  personId: string | null;
  counterpart: string;
  channel: MessageChannel;
  subject: string | null;
  sentAt: Date;
  threadKey: string | null;
};

export type MessageThread<M extends ThreadableMessage = ThreadableMessage> = {
  key: string;
  title: string;
  /** Newest first. */
  messages: M[];
};

export const CHANNEL_LABELS: Record<MessageChannel, string> = {
  email: "Email",
  linkedin: "LinkedIn",
  phone: "Phone",
  other: "Other",
};

const PREFIX = /^\s*(?:(?:re|fwd?|aw|sv)\s*:\s*)+/i;

/** The subject without leading Re:, Fwd: and Fw: prefixes, trimmed. */
export function baseSubject(subject: string | null): string {
  return (subject ?? "").replace(PREFIX, "").trim();
}

export function threadKeyOf(m: ThreadableMessage): string {
  if (m.threadKey) return `key:${m.threadKey}`;
  const who = m.personId ? `person:${m.personId}` : `name:${m.counterpart.trim().toLowerCase()}`;
  return `${who}|subject:${baseSubject(m.subject).toLowerCase()}`;
}

function titleFor(newest: ThreadableMessage): string {
  const subject = baseSubject(newest.subject);
  if (subject) return subject;
  if (newest.channel === "phone") return `Call with ${newest.counterpart}`;
  return `${CHANNEL_LABELS[newest.channel]} with ${newest.counterpart}`;
}

function newestFirst(a: ThreadableMessage, b: ThreadableMessage): number {
  const byTime = b.sentAt.getTime() - a.sentAt.getTime();
  return byTime !== 0 ? byTime : b.id.localeCompare(a.id);
}

/** Threads ordered by their newest message; messages inside each newest first. */
export function groupThreads<M extends ThreadableMessage>(messages: M[]): MessageThread<M>[] {
  const byKey = new Map<string, M[]>();
  for (const m of [...messages].sort(newestFirst)) {
    const key = threadKeyOf(m);
    const list = byKey.get(key);
    if (list) list.push(m);
    else byKey.set(key, [m]);
  }
  // Map keeps insertion order, and each thread was first seen at its newest message.
  return [...byKey.entries()].map(([key, list]) => ({ key, title: titleFor(list[0]!), messages: list }));
}
