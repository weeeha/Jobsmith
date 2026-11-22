import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { EmailTemplateName } from "@/lib/email/driver";

export type OutboxMessage = {
  file: string;
  to: string;
  template: EmailTemplateName;
  subject: string;
  text: string;
  links: string[];
};

// Messages the fake driver wrote, oldest first.
export function readOutbox(dir: string): OutboxMessage[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  } catch {
    return [];
  }
  return names.map((name) => ({
    file: name,
    ...(JSON.parse(readFileSync(path.join(dir, name), "utf8")) as Omit<OutboxMessage, "file">),
  }));
}

// The first link of the newest message of this template sent to this address.
export function latestLink(dir: string, to: string, template: EmailTemplateName): string {
  const match = readOutbox(dir)
    .filter((message) => message.to === to && message.template === template)
    .at(-1);
  if (!match || match.links.length === 0) {
    throw new Error(`no ${template} message with a link for the address in ${dir}`);
  }
  return match.links[0];
}
