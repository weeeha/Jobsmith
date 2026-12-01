import { fakeDriversAllowed } from "@/lib/hosted/config";
import { EMAIL_PROVIDERS, type EmailProvider } from "./driver";

// Operator variables this module reads (see tests/unit/env-inventory.test.ts).
// EMAIL_FAKE_DIR is a test switch and stays out.
export const ENV_NAMES = ["EMAIL_PROVIDER", "EMAIL_FROM", "SMTP_URL", "RESEND_API_KEY"] as const;

export const DEFAULT_FAKE_DIR = ".jobsmith/outbox";

export type EmailConfig =
  | { provider: "fake"; from: string; dir: string }
  | { provider: "smtp"; from: string; url: string }
  | { provider: "resend"; from: string; apiKey: string };

export function parseEmailConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: EmailConfig | null } | { ok: false; invalid: string[] } {
  const raw = source.EMAIL_PROVIDER?.trim();
  // Unset or blank means email is off and every other email variable is ignored.
  if (!raw) return { ok: true, config: null };
  if (!(EMAIL_PROVIDERS as readonly string[]).includes(raw)) {
    return { ok: false, invalid: ["EMAIL_PROVIDER"] };
  }
  const provider = raw as EmailProvider;
  const from = source.EMAIL_FROM?.trim();
  const invalid: string[] = [];

  if (provider === "fake" && !fakeDriversAllowed(source)) invalid.push("EMAIL_PROVIDER");
  if (!from) invalid.push("EMAIL_FROM");

  if (provider === "smtp") {
    if (!source.SMTP_URL?.trim()) invalid.push("SMTP_URL");
  } else if (provider === "resend") {
    if (!source.RESEND_API_KEY?.trim()) invalid.push("RESEND_API_KEY");
  }
  if (invalid.length > 0 || !from) return { ok: false, invalid };

  if (provider === "fake") {
    return {
      ok: true,
      config: { provider, from, dir: source.EMAIL_FAKE_DIR?.trim() || DEFAULT_FAKE_DIR },
    };
  }
  if (provider === "smtp") {
    return { ok: true, config: { provider, from, url: source.SMTP_URL!.trim() } };
  }
  return { ok: true, config: { provider, from, apiKey: source.RESEND_API_KEY!.trim() } };
}
