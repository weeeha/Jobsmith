import { parseArgs } from "node:util";
import { KEY_PATTERN, SLUG_PATTERN } from "@/lib/bridge/wire";

export type Command =
  | { name: "login"; url: string }
  | { name: "list" }
  | { name: "pull"; slug: string; out: string | null; docs: string[]; requested: boolean }
  | { name: "push"; slug: string; dir: string | null; prefix: string | null; dryRun: boolean }
  | { name: "audio"; slug: string; ttsUrl: string | null; voiceInterviewer: string | null; voiceCandidate: string | null }
  | { name: "mcp"; allowEnvToken: boolean }
  | { name: "help" }
  | { name: "version" };

export const USAGE = `Usage: jobsmith <command> [options]

  login --url <base-url>          Save the Jobsmith URL and a token (read from standard input)
  list                            List active jobs and their slugs
  pull <slug> [--out <dir>] [--doc <key>]... [--requested]
                                  Write <slug>-context.md, plus <slug>-<key>.md per --doc,
                                  and per document with an open refresh request (--requested)
  push <slug> [--dir <dir>] [--prefix <file-prefix>] [--dry-run]
                                  Push <prefix>-*.md files as documents
  audio <slug> [--tts-url <base>] [--voice-interviewer <v>] [--voice-candidate <v>]
                                  Make the missing audio clips on this computer and upload them
  mcp [--allow-env-token]         Relay an MCP client on standard input and output to the Jobsmith server
`;

export function parseCommand(argv: string[]): { ok: true; command: Command } | { ok: false; message: string } {
  try {
    // strict defaults to true: an unrecognized flag or, since
    // allowPositionals is set, anything else out of shape throws here
    // rather than being silently accepted. The parse, and everything that
    // reads its result, stays inside this try: declaring `parsed` with an
    // explicit ReturnType<typeof parseArgs> annotation ahead of the call
    // would resolve that generic against its bare constraint instead of
    // this specific options shape, widening every option back to
    // `string | boolean | (string | boolean)[]` and defeating the
    // per-option typing this whole function relies on.
    const { positionals, values } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        url: { type: "string" },
        out: { type: "string" },
        doc: { type: "string", multiple: true },
        requested: { type: "boolean" },
        dir: { type: "string" },
        prefix: { type: "string" },
        "dry-run": { type: "boolean" },
        "tts-url": { type: "string" },
        "voice-interviewer": { type: "string" },
        "voice-candidate": { type: "string" },
        "allow-env-token": { type: "boolean" },
        help: { type: "boolean" },
        version: { type: "boolean" },
      },
    });

    if (values.help) {
      return { ok: true, command: { name: "help" } };
    }
    if (values.version) {
      return { ok: true, command: { name: "version" } };
    }

    const [name, ...rest] = positionals;

    switch (name) {
      case "help":
        return { ok: true, command: { name: "help" } };
      case "version":
        return { ok: true, command: { name: "version" } };
      case "login": {
        if (!values.url) {
          return { ok: false, message: USAGE };
        }
        if (!/^https?:\/\//.test(values.url)) {
          return { ok: false, message: "Enter a URL that starts with http:// or https://." };
        }
        return { ok: true, command: { name: "login", url: values.url.replace(/\/$/, "") } };
      }
      case "list":
        return { ok: true, command: { name: "list" } };
      case "mcp":
        if (rest.length > 0) {
          return { ok: false, message: USAGE };
        }
        return { ok: true, command: { name: "mcp", allowEnvToken: values["allow-env-token"] ?? false } };
      case "pull": {
        const slug = rest[0];
        if (!slug) {
          return { ok: false, message: USAGE };
        }
        // Checked here, before any request or file write, so a slug shaped
        // like a path (a "/" or a ".." segment) can never reach the server's
        // URL path or the file this command writes under --out.
        if (!SLUG_PATTERN.test(slug)) {
          return { ok: false, message: USAGE };
        }
        const docs = values.doc ?? [];
        if (!docs.every((doc) => KEY_PATTERN.test(doc))) {
          return { ok: false, message: USAGE };
        }
        return {
          ok: true,
          command: { name: "pull", slug, out: values.out ?? null, docs, requested: values.requested ?? false },
        };
      }
      case "push": {
        const slug = rest[0];
        if (!slug) {
          return { ok: false, message: USAGE };
        }
        if (!SLUG_PATTERN.test(slug)) {
          return { ok: false, message: USAGE };
        }
        return {
          ok: true,
          command: {
            name: "push",
            slug,
            dir: values.dir ?? null,
            prefix: values.prefix ?? null,
            dryRun: values["dry-run"] ?? false,
          },
        };
      }
      case "audio": {
        const slug = rest[0];
        if (!slug || !SLUG_PATTERN.test(slug)) {
          return { ok: false, message: USAGE };
        }
        const ttsUrl = values["tts-url"];
        if (ttsUrl !== undefined && !/^https?:\/\//.test(ttsUrl)) {
          return { ok: false, message: "Enter a URL that starts with http:// or https://." };
        }
        return {
          ok: true,
          command: {
            name: "audio",
            slug,
            ttsUrl: ttsUrl ? ttsUrl.replace(/\/$/, "") : null,
            voiceInterviewer: values["voice-interviewer"] || null,
            voiceCandidate: values["voice-candidate"] || null,
          },
        };
      }
      default:
        return { ok: false, message: USAGE };
    }
  } catch {
    return { ok: false, message: USAGE };
  }
}
