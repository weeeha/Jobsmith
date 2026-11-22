import { env } from "@/lib/env";

// A subscription row has no payment provider until someone pays, but the column
// is not null: it holds the provider billing runs on, and "fake" when billing is off.
export function activeProvider(): "stripe" | "fake" {
  try {
    return env().BILLING === "stripe" ? "stripe" : "fake";
  } catch {
    return "fake";
  }
}
