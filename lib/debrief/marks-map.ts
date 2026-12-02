import type { AskOutcome, MarkLevel } from "@/lib/debrief/values";

type Row = Record<"unmarked" | MarkLevel, MarkLevel | null>;

// What an outcome does to the current mark; null is "leave it alone".
const TABLE: Record<AskOutcome, Row> = {
  held: { unmarked: "okay", shaky: "okay", okay: "solid", solid: null },
  wobbled: { unmarked: "shaky", shaky: null, okay: null, solid: "okay" },
  missed: { unmarked: "shaky", shaky: null, okay: "shaky", solid: "shaky" },
  unclear: { unmarked: null, shaky: null, okay: null, solid: null },
};

export function proposeMark(went: AskOutcome, current: MarkLevel | null): MarkLevel | null {
  return TABLE[went][current ?? "unmarked"];
}
