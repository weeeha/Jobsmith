import { readFileSync } from "node:fs";
import path from "node:path";
import { fail, ok } from "@/lib/result";
import type { ImageDriver } from "../driver";

export const fakeImageCalls: { prompt: string; refs: Uint8Array[]; timeoutMs: number }[] = [];

export function createFakeImageDriver(): ImageDriver {
  return {
    name: "fake",
    async generate(req) {
      fakeImageCalls.push({ prompt: req.prompt, refs: req.refs, timeoutMs: req.timeoutMs });
      if (req.prompt.includes("REFUSE")) return fail("image_refused", "The fake image driver refused this prompt.");
      const png = new Uint8Array(readFileSync(path.join(process.cwd(), "tests/fixtures/illustrate/fake-image.png")));
      return ok({ png, modelId: "fake-image" });
    },
  };
}
