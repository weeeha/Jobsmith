import type { AiConfig } from "@/lib/ai/config";
import type { EmailConfig } from "@/lib/email/config";
import type { TtsConfig } from "@/lib/tts/config";

export type ProcessorRow = {
  data: string;
  storedIn: string;
  thirdParties: string;
  keptUntil: string;
};

export type ProcessorConfig = {
  email: EmailConfig | null;
  ai: AiConfig | null;
  tts: TtsConfig | null;
  billing: "stripe" | "fake" | null;
  hosting: string | null;
};

const EMAIL_NAMES = { resend: "Resend", smtp: "the operator's mail server", fake: "no one (test outbox)" } as const;
const TTS_NAMES = {
  gemini: "Google (gemini voice)",
  elevenlabs: "ElevenLabs",
  openai_compatible: "the operator's speech server",
  fake: "no one (test voices)",
} as const;

// One row per processor that this copy is configured to use, in the columns of
// the data map (spec 5.9), plus the hosting line. A feature that is off adds no
// row, so a hosted copy lists exactly its own processors.
export function processorRows(config: ProcessorConfig): ProcessorRow[] {
  const rows: ProcessorRow[] = [];
  if (config.hosting) {
    rows.push({
      data: "Everything on this page, and request logs: ids, codes, IP address and user agent",
      storedIn: config.hosting,
      thirdParties: config.hosting,
      keptUntil: "Deletion; request logs for the host's log retention",
    });
  }
  if (config.email) {
    rows.push({
      data: "Your address and the text of verification, reset and notice emails",
      storedIn: "Sent once, not stored by Jobsmith",
      thirdParties: EMAIL_NAMES[config.email.provider],
      keptUntil: "The provider's own retention",
    });
  }
  if (config.ai) {
    const via =
      config.ai.provider === "gateway"
        ? "AI Gateway with zero data retention, routing to Anthropic"
        : config.ai.provider === "anthropic"
          ? "Anthropic"
          : config.ai.provider === "openai-compatible"
            ? "the operator's model server"
            : "no one (test model)";
    rows.push({
      data: "Job postings, your resume and profile text and the documents you ask it to write, per call",
      storedIn: "Postgres (the results)",
      thirdParties: via,
      keptUntil: "Deletion",
    });
  }
  if (config.tts) {
    rows.push({
      data: "Spoken text of audio you generate",
      storedIn: "Private object storage under your prefix",
      thirdParties: TTS_NAMES[config.tts.provider],
      keptUntil: "Deletion",
    });
  }
  if (config.billing) {
    rows.push({
      data: "Email, payment method, billing address and invoices",
      storedIn: "Postgres keeps plan, status and period dates",
      thirdParties: config.billing === "stripe" ? "Stripe" : "no one (test billing)",
      keptUntil: "Deletion in the app; Stripe keeps invoices and payments as the law requires",
    });
  }
  return rows;
}

function cell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

export function processorsTable(rows: ProcessorRow[]): string {
  if (rows.length === 0) return "No outside processor is configured for this copy.";
  const lines = [
    "| Data | Stored in | Third parties that receive it | Kept until |",
    "|---|---|---|---|",
    ...rows.map((row) => `| ${cell(row.data)} | ${cell(row.storedIn)} | ${cell(row.thirdParties)} | ${cell(row.keptUntil)} |`),
  ];
  return lines.join("\n");
}
