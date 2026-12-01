// Fetches the upstream disposable-email-domains blocklist (CC0-1.0) into
// lib/auth/disposable-domains.txt. This is the only place that touches the
// network for the list. Run it with: pnpm refresh:disposable
import { writeFileSync } from "node:fs";
import path from "node:path";

const SOURCE =
  "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const TARGET = path.join(process.cwd(), "lib/auth/disposable-domains.txt");

async function main(): Promise<void> {
  const response = await fetch(SOURCE);
  if (!response.ok) throw new Error(`Fetching the list failed with status ${response.status}`);
  const domains = [
    ...new Set(
      (await response.text())
        .split("\n")
        .map((line) => line.trim().toLowerCase())
        .filter((line) => line && !line.startsWith("#")),
    ),
  ].sort();
  if (domains.length < 1000) throw new Error(`Only ${domains.length} domains came back; refusing to overwrite`);
  const header = [
    "# Disposable email domains, one per line.",
    `# Source: ${SOURCE}`,
    "# License: CC0-1.0 (disposable-email-domains project)",
    `# Fetched: ${new Date().toISOString().slice(0, 10)} by pnpm refresh:disposable`,
    "",
  ].join("\n");
  writeFileSync(TARGET, `${header}${domains.join("\n")}\n`);
  console.info(`Wrote ${domains.length} domains to lib/auth/disposable-domains.txt`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
