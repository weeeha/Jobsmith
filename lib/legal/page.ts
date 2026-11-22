import { readFileSync } from "node:fs";
import path from "node:path";
import { env } from "@/lib/env";
import { renderLegal } from "./render";
import { processorRows, processorsTable } from "./processors";
import { TERMS_VERSION } from "./version";

export type LegalDocument = "privacy" | "terms";

// Shown where an operator value is missing on a copy that is not a strict
// hosted boot (a preview or development run). A strict boot refuses to start
// without them, so a live page never carries these.
const MISSING = "[not set by the operator]";

export function loadLegalMarkdown(name: LegalDocument): string {
  const template = readFileSync(
    path.join(/*turbopackIgnore: true*/ process.cwd(), "content/legal", `${name}.md`),
    "utf8",
  );
  const config = env();
  return renderLegal(template, {
    operator: config.HOSTED?.operator ?? MISSING,
    contact: config.HOSTED?.contactEmail ?? MISSING,
    effective: TERMS_VERSION,
    processors: processorsTable(
      processorRows({
        email: config.EMAIL,
        ai: config.AI,
        tts: config.TTS,
        billing: config.BILLING,
        hosting: config.HOSTED?.hosting ?? null,
      }),
    ),
  });
}
