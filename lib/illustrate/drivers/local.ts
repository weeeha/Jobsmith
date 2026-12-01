import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fail, ok } from "@/lib/result";
import type { ImageDriver } from "../driver";

const DEFAULT_TIMEOUT_MS = 300_000;

type ExecOutcome = { code: number | string | null; timedOut: boolean; stderr: string };

function run(file: string, args: string[], timeoutMs: number): Promise<ExecOutcome> {
  return new Promise((resolve) => {
    execFile("bash", [file, ...args], { timeout: timeoutMs, killSignal: "SIGKILL" }, (error, _stdout, stderr) => {
      if (!error) return resolve({ code: 0, timedOut: false, stderr: String(stderr) });
      const e = error as NodeJS.ErrnoException & { killed?: boolean; code?: number | string };
      resolve({ code: e.code ?? null, timedOut: e.killed === true, stderr: String(stderr) });
    });
  });
}

export function createLocalImageDriver(command: string): ImageDriver {
  return {
    name: "local",
    async generate(req) {
      const dir = await mkdtemp(path.join(tmpdir(), "jobsmith-illustrate-"));
      try {
        const out = path.join(dir, "out.png");
        const args = ["-o", out, "-s", "landscape"];
        for (const [i, ref] of req.refs.entries()) {
          const refPath = path.join(dir, `ref-${i}.png`);
          await writeFile(refPath, ref);
          args.push("-r", refPath);
        }
        args.push(req.prompt);
        const outcome = await run(command, args, req.timeoutMs || DEFAULT_TIMEOUT_MS);
        if (outcome.timedOut) return fail("image_timeout", "The image command timed out.");
        if (outcome.code === 3) return fail("image_refused", "The image safety system refused this scene.");
        if (outcome.code !== 0) {
          // Log the exit code only: stderr can echo the prompt.
          console.error(`illustrate: local image command failed (exit ${String(outcome.code)})`);
          return fail("image_error", "The image command failed.");
        }
        try {
          return ok({ png: new Uint8Array(await readFile(out)), modelId: "codex-image" });
        } catch {
          return fail("image_error", "The image command wrote no file.");
        }
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
