// Copy for Alerts, in one place (each string lives here once; the owner hand-edits it).
export function batchTitle(count: number, companies: number): string {
  const roles = `${count} new ${count === 1 ? "role" : "roles"}`;
  return `${roles} at ${companies} ${companies === 1 ? "company" : "companies"}`;
}

// What the bot says back (spec 5.11 Updates). It takes no settings commands.
export const BOT_REPLIES = {
  linked: "Linked. Jobsmith alerts will arrive in this chat. Send /stop to unlink.",
  wrongCode: "That code did not work. Open Settings in Jobsmith and create a new one.",
  linkedElsewhere: "This chat is linked to another Jobsmith account.",
  unlinked: "Unlinked. You will get no more alerts here.",
  other: "This bot only sends Jobsmith alerts.",
} as const;
