import { readFileSync } from "node:fs";
import path from "node:path";

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

// The key that decides "one live account per address": lower case, the "+tag"
// removed for every domain, and dots removed from the local part for Gmail and
// Googlemail only. googlemail.com is not rewritten to gmail.com.
export function normalizeAddress(email: string): string {
  const lowered = email.trim().toLowerCase();
  const at = lowered.lastIndexOf("@");
  if (at < 1) return lowered;
  let local = lowered.slice(0, at);
  const domain = lowered.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus >= 0) local = local.slice(0, plus);
  if (GMAIL_DOMAINS.has(domain)) local = local.replaceAll(".", "");
  return `${local}@${domain}`;
}

// True for a listed domain or any subdomain of one.
export function isDisposableDomain(email: string, list?: ReadonlySet<string>): boolean {
  const at = email.lastIndexOf("@");
  if (at < 0) return false;
  const domains = list ?? loadDisposableDomains();
  const labels = email.slice(at + 1).trim().toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i += 1) {
    if (domains.has(labels.slice(i).join("."))) return true;
  }
  return false;
}

export const DISPOSABLE_LIST_FILE = "lib/auth/disposable-domains.txt";

let cached: ReadonlySet<string> | undefined;

// Reads the vendored text file once. Blank lines and lines starting with # are
// skipped. A missing file is an empty list, so a build without it still boots.
export function loadDisposableDomains(): ReadonlySet<string> {
  if (!cached) cached = parseDisposableList(readList());
  return cached;
}

export function parseDisposableList(text: string): ReadonlySet<string> {
  const set = new Set<string>();
  for (const raw of text.split("\n")) {
    const line = raw.trim().toLowerCase();
    if (line && !line.startsWith("#")) set.add(line);
  }
  return set;
}

function readList(): string {
  try {
    return readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), DISPOSABLE_LIST_FILE), "utf8");
  } catch {
    return "";
  }
}
