import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.join(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

// The headings the checklist must keep: a test fails when an item is dropped.
const CHECKLIST_HEADINGS = [
  "Zero data retention confirmed for both models",
  "Legal text reviewed",
  "Live Stripe keys",
  "Global cap set",
  "Email domain",
  "Storage",
  "Cron",
  "Admin and invite",
  "No fake drivers in production",
  "Placeholders reviewed",
  "Refund process",
  "Secret scan",
];

// The variable names the checklist's items rely on.
const CHECKLIST_VARIABLES = [
  "AI_MODEL",
  "AI_MODEL_WRITE",
  "TERMS_VERSION",
  "LEGAL_OPERATOR",
  "LEGAL_CONTACT_EMAIL",
  "LEGAL_HOSTING",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PLUS",
  "CREDITS_GLOBAL_DAILY_CAP",
  "EMAIL_FROM",
  "STORAGE_PROVIDER",
  "CRON_SECRET",
  "ADMIN_EMAILS",
  "SIGNUP_INVITE_CODE",
  "JOBSMITH_ALLOW_FAKE_DRIVERS",
];

// Every variable of the hosted contract: each appears once in .env.example.
const CONTRACT_VARIABLES = [
  "HOSTED",
  "EMAIL_PROVIDER",
  "EMAIL_FROM",
  "SMTP_URL",
  "RESEND_API_KEY",
  "EMAIL_FAKE_DIR",
  "BILLING_PROVIDER",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_STANDARD",
  "STRIPE_PRICE_PLUS",
  "STORAGE_PROVIDER",
  "ADMIN_EMAILS",
  "CRON_SECRET",
  "LEGAL_OPERATOR",
  "LEGAL_CONTACT_EMAIL",
  "LEGAL_HOSTING",
  "SIGNUP_INVITE_CODE",
  "CREDITS_GLOBAL_DAILY_CAP",
  "AI_MODEL_WRITE",
  "JOBSMITH_ALLOW_FAKE_DRIVERS",
];

export function missingHeadings(text: string, headings: string[]): string[] {
  const present = new Set([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()));
  return headings.filter((h) => !present.has(h));
}

function filesUnder(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "superpowers" && name !== "screenshots") filesUnder(full, out);
    } else if (name.endsWith(".md")) out.push(full);
  }
  return out;
}

describe("docs/launch-checklist.md", () => {
  const checklist = read("docs/launch-checklist.md");

  it("holds each required item as a heading", () => {
    expect(missingHeadings(checklist, CHECKLIST_HEADINGS)).toEqual([]);
  });

  it("a dropped item is reported by name", () => {
    const dropped = checklist.replace("## Refund process", "## Something else");
    expect(missingHeadings(dropped, CHECKLIST_HEADINGS)).toEqual(["Refund process"]);
  });

  it("names every variable its items rely on", () => {
    expect(CHECKLIST_VARIABLES.filter((name) => !checklist.includes(name))).toEqual([]);
  });

  it("gives each item an owner and a proof", () => {
    const items = checklist.split(/^## /m).slice(1);
    expect(items).toHaveLength(CHECKLIST_HEADINGS.length);
    for (const item of items) {
      expect(item, item.split("\n")[0]).toMatch(/- Who: /);
      expect(item, item.split("\n")[0]).toMatch(/- Proof: /);
    }
  });
});

describe(".env.example", () => {
  const lines = read(".env.example").split("\n");

  it("lists every contract variable exactly once, as an assignment or a commented assignment", () => {
    for (const name of CONTRACT_VARIABLES) {
      const matches = lines.filter((line) => new RegExp(`^#?\\s*${name}=`).test(line));
      expect(matches, name).toHaveLength(1);
    }
  });

  it("marks the fake-driver switch as test only", () => {
    const index = lines.findIndex((line) => /^#?\s*JOBSMITH_ALLOW_FAKE_DRIVERS=/.test(line));
    expect(lines.slice(Math.max(0, index - 4), index).join(" ")).toMatch(/TEST ONLY/);
  });
});

describe("README.md", () => {
  const readme = read("README.md");

  it("has a Hosted mode section that names the switch, the demo exclusion and the self-hosted rule", () => {
    expect(readme).toMatch(/^## Hosted mode$/m);
    const section = readme.slice(readme.indexOf("## Hosted mode"), readme.indexOf("## Public demo"));
    expect(section).toContain("HOSTED");
    expect(section).toMatch(/DEMO_MODE/);
    expect(section).toMatch(/self-hosted copy never configures Stripe or an email provider/);
  });
});

describe("secrets in the docs", () => {
  it("no markdown file in docs/ or the README carries a live key shape", () => {
    const shapes = [/\b(?:sk|rk)_live_[A-Za-z0-9]{10,}/, /\bwhsec_[A-Za-z0-9]{20,}/, /\bsk_test_[A-Za-z0-9]{10,}/, /\bre_[A-Za-z0-9]{20,}/, /AKIA[0-9A-Z]{16}/];
    const files = [path.join(root, "README.md"), ...filesUnder(path.join(root, "docs"))];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const shape of shapes) expect(text, `${path.relative(root, file)} ${shape}`).not.toMatch(shape);
    }
  });
});
