// Copy for Alerts, in one place (each string lives here once; the owner hand-edits it).
export function batchTitle(count: number, companies: number): string {
  const roles = `${count} new ${count === 1 ? "role" : "roles"}`;
  return `${roles} at ${companies} ${companies === 1 ? "company" : "companies"}`;
}
