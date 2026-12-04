// The list_messages cursor: an opaque base64url string of "<sentAt ISO>|<id>"
// for the last message of a page. The next page is everything older.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeMessageCursor(m: { sentAt: Date; id: string }): string {
  return Buffer.from(`${m.sentAt.toISOString()}|${m.id}`, "utf8").toString("base64url");
}

/** The position, or null when the cursor is not one this server made. */
export function decodeMessageCursor(cursor: string): { sentAt: Date; id: string } | null {
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const [iso, id, extra] = decoded.split("|");
  if (!iso || !id || extra !== undefined || !UUID.test(id)) return null;
  const sentAt = new Date(iso);
  if (Number.isNaN(sentAt.getTime()) || sentAt.toISOString() !== iso) return null;
  return { sentAt, id };
}
