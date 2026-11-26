import { createHmac, timingSafeEqual } from "node:crypto";
import type { Scoped } from "@/lib/db/scoped";
import { parseFeedSettings } from "@/lib/feed/settings";

// Decision D15: base64url(JSON {u, c}) + "." + base64url(HMAC-SHA256(payload)), keyed by
// BETTER_AUTH_SECRET. The token can only turn the named channel's digests off, and the route takes the
// user id from the verified payload and from nowhere else.
type Payload = { u: string; c: "email" };

const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");
const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest();

export function signUnsubscribeToken(userId: string, channel: "email", secret: string): string {
  const payload = b64(JSON.stringify({ u: userId, c: channel } satisfies Payload));
  return `${payload}.${b64(mac(payload, secret))}`;
}

export function verifyUnsubscribeToken(token: string, secret: string): { userId: string; channel: "email" } | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = mac(payload, secret);
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<Payload>;
    if (typeof parsed.u !== "string" || parsed.u === "" || parsed.c !== "email") return null;
    return { userId: parsed.u, channel: "email" };
  } catch {
    return null;
  }
}

export function unsubscribeUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, "")}/api/notify/unsubscribe?t=${token}`;
}

// What the unsubscribe route and a rejected address both do: email digests off and the channel row gone.
export async function turnEmailDigestsOff(s: Scoped): Promise<void> {
  const profile = await s.profile.get();
  const settings = parseFeedSettings(profile?.feed);
  await s.profile.upsert({ feed: { ...settings, alerts: { ...settings.alerts, emailMode: "off" } } });
  await s.notifyChannel.delete("email");
}
