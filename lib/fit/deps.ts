import { getAiDriver } from "@/lib/ai";
import type { AiDriver } from "@/lib/ai/driver";
import { getMeter, type Meter } from "@/lib/credits/meter";

// What scoring needs from the outside world, injected so tests can pass a
// fake driver and a fixed clock. A missing meter is the free meter.
export type FitDeps = { ai: AiDriver | null; now: () => Date; meter?: Meter };

export function fitDeps(): FitDeps {
  return { ai: getAiDriver(), now: () => new Date(), meter: getMeter() };
}
