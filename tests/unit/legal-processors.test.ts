import { describe, expect, it } from "vitest";
import { processorRows, processorsTable } from "@/lib/legal/processors";

describe("processorRows", () => {
  it("lists each configured processor and the hosting line", () => {
    const rows = processorRows({
      email: { provider: "resend", from: "a@b.example", apiKey: "k".repeat(24) },
      ai: { provider: "gateway", model: "m", modelWrite: "w", apiKey: undefined },
      tts: { provider: "gemini", model: "m", baseUrl: null, apiKey: null },
      billing: "stripe",
      hosting: "Vercel and Neon",
    });
    const table = processorsTable(rows);
    for (const name of ["Resend", "AI Gateway", "Anthropic", "Google (gemini voice)", "Stripe", "Vercel and Neon"]) {
      expect(table).toContain(name);
    }
    expect(table.split("\n")[0]).toBe("| Data | Stored in | Third parties that receive it | Kept until |");
    expect(rows).toHaveLength(5);
  });

  it("names the operator's model server for openai-compatible, never an outside company", () => {
    const rows = processorRows({
      email: null,
      ai: { provider: "openai-compatible", model: "m", modelWrite: "m", baseUrl: "http://localhost:8080/v1", apiKey: undefined },
      tts: null,
      billing: null,
      hosting: null,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].thirdParties).toBe("the operator's model server");
  });

  it("lists only the hosting line when email, billing, AI and voice are off", () => {
    const rows = processorRows({ email: null, ai: null, tts: null, billing: null, hosting: "Vercel and Neon" });
    expect(rows).toHaveLength(1);
    expect(processorsTable(rows)).toContain("Vercel and Neon");
    expect(processorsTable(rows)).not.toContain("Stripe");
  });

  it("says so when nothing is configured at all", () => {
    expect(processorsTable(processorRows({ email: null, ai: null, tts: null, billing: null, hosting: null }))).toBe(
      "No outside processor is configured for this copy.",
    );
  });

  it("escapes a pipe inside a cell", () => {
    const table = processorsTable([{ data: "a|b", storedIn: "x", thirdParties: "y", keptUntil: "z" }]);
    expect(table).toContain("a\\|b");
  });
});
