import { env } from "@/lib/env";
import type { Result } from "@/lib/result";
import { createFakeImageDriver } from "./drivers/fake";
import { createLocalImageDriver } from "./drivers/local";

export type ImageErrorCode = "image_refused" | "image_timeout" | "image_error";

export interface ImageDriver {
  readonly name: "local" | "fake";
  generate(req: {
    prompt: string;
    refs: Uint8Array[];
    timeoutMs: number;
  }): Promise<Result<{ png: Uint8Array; modelId: string }, ImageErrorCode>>;
}

let cachedDriver: ImageDriver | null | undefined;

export function getImageDriver(): ImageDriver | null {
  if (cachedDriver === undefined) {
    const config = env().ILLUSTRATE;
    if (!config) cachedDriver = null;
    else if (config.driver === "fake") cachedDriver = createFakeImageDriver();
    else cachedDriver = createLocalImageDriver(config.command ?? "");
  }
  return cachedDriver;
}
