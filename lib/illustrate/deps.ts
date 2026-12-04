import { getAiDriver } from "@/lib/ai";
import type { AiDriver } from "@/lib/ai/driver";
import { env } from "@/lib/env";
import { getImageDriver, type ImageDriver } from "./driver";

// What an illustration run needs from the outside world, injected so tests
// can pass fake drivers, a cap and a fixed clock.
export type IllustrateDeps = {
  ai: AiDriver | null;
  image: ImageDriver | null;
  dailyCap: number;
  now: () => Date;
};

export function illustrateDeps(): IllustrateDeps {
  return {
    ai: getAiDriver(),
    image: getImageDriver(),
    dailyCap: env().ILLUSTRATE?.dailyCap ?? 20,
    now: () => new Date(),
  };
}
