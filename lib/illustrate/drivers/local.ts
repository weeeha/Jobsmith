import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fail, ok } from "@/lib/result";
import type { ImageDriver } from "../driver";

const DEFAULT_TIMEOUT_MS = 300_000;

type ExecOutcome = { code: number | string | null; timedOut: boolean; stderr: string };

function killGroup(pid: number | undefined): void {
  if (!pid) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // group already gone
  }
}

// Runs in its own process group so a timeout (or any exit) can kill every
// child the command started, not only bash. The real script's codex child
// would otherwise keep spending the owner's quota.
function run(file: string, args: string[], timeoutMs: number): Promise<ExecOutcome> {
  return new Promise((resolve) => {
    const child = spawn("bash", [file, ...args], { detached: true, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let timedOut = false;
    let settled = false;
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < 4096) stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, timeoutMs);
    const finish = (code: number | string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killGroup(child.pid);
      resolve({ code, timedOut, stderr });
    };
    child.on("error", (e: NodeJS.ErrnoException) => finish(e.code ?? "spawn"));
    child.on("close", (code) => finish(code));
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
        // `--` so a prompt that starts with a dash is never read as a flag.
        args.push("--", req.prompt);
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
