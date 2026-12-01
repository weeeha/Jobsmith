import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { bridgeRequest, extractServerMessage } from "../http";
import type { CliIo } from "../io";
import { KEY_PATTERN, type WireDocumentIndex } from "@/lib/bridge/wire";

type Creds = { url: string; token: string };

export async function runPull(
  io: CliIo,
  creds: Creds,
  command: { slug: string; out: string | null; docs: string[]; requested: boolean },
): Promise<number> {
  const base = `/api/bridge/opportunities/${encodeURIComponent(command.slug)}`;
  const response = await bridgeRequest(io, creds, "GET", `${base}/context`);
  if (!response.ok) {
    io.stderr(`Could not reach ${creds.url}: ${response.message}.\n`);
    return 1;
  }
  if (response.status === 401) {
    io.stderr("The server refused the token. Create a new one in Settings and run jobsmith login.\n");
    return 1;
  }
  if (response.status !== 200) {
    const message = extractServerMessage(response.text);
    io.stderr(`Error: ${message}\n`);
    return 1;
  }

  const outDir = path.resolve(io.cwd, command.out ?? ".");
  await mkdir(outDir, { recursive: true });
  const filePath = path.join(outDir, `${command.slug}-context.md`);
  await writeFile(filePath, response.text, "utf8");
  io.stdout(`Wrote ${filePath}.\n`);

  // What to fetch: each --doc key as the server resolves it (no scope or
  // version), then each open request at its listed scope and version.
  const wanted: { key: string; query: string; company: boolean }[] = command.docs.map((key) => ({ key, query: "", company: false }));
  if (command.requested) {
    const index = await bridgeRequest(io, creds, "GET", `${base}/artifacts`);
    if (!index.ok) {
      io.stderr(`Could not reach ${creds.url}: ${index.message}.\n`);
      return 1;
    }
    if (index.status !== 200) {
      io.stderr(`Error: ${extractServerMessage(index.text)}\n`);
      return 1;
    }
    let open: WireDocumentIndex["documents"] = [];
    try {
      open = (JSON.parse(index.text) as WireDocumentIndex).documents.filter((d) => d.refresh_request !== null);
    } catch {
      io.stderr("Error: the server's document list was not in the expected shape.\n");
      return 1;
    }
    if (open.length === 0) {
      io.stdout("No refresh requests.\n");
    }
    for (const doc of open) {
      if (!KEY_PATTERN.test(doc.key)) continue;
      wanted.push({ key: doc.key, query: `?scope=${doc.scope}&version=${doc.version}`, company: doc.scope === "company" });
    }
  }

  let failed = false;
  const written = new Set<string>();
  for (const item of wanted) {
    if (written.has(item.key)) {
      if (item.company) {
        io.stdout(`Note: skipped the company's ${item.key}: the job's ${item.key} already uses ${command.slug}-${item.key}.md.\n`);
      }
      continue;
    }
    const doc = await bridgeRequest(io, creds, "GET", `${base}/artifacts/${encodeURIComponent(item.key)}${item.query}`);
    if (!doc.ok) {
      io.stderr(`Could not reach ${creds.url}: ${doc.message}.\n`);
      failed = true;
      continue;
    }
    if (doc.status !== 200) {
      io.stderr(`Error: ${extractServerMessage(doc.text)}\n`);
      failed = true;
      continue;
    }
    const docPath = path.join(outDir, `${command.slug}-${item.key}.md`);
    await writeFile(docPath, doc.text, "utf8");
    written.add(item.key);
    io.stdout(`Wrote ${docPath}.\n`);
  }
  return failed ? 1 : 0;
}
