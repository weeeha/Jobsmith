import { describe, expect, it } from "vitest";
import { parseCommand, USAGE } from "@/cli/src/args";

describe("parseCommand", () => {
  it("parses login with a URL, stripping exactly one trailing slash", () => {
    expect(parseCommand(["login", "--url", "http://localhost:3000/"])).toEqual({
      ok: true,
      command: { name: "login", url: "http://localhost:3000" },
    });
  });

  it("login without --url is a usage error", () => {
    expect(parseCommand(["login"])).toEqual({ ok: false, message: USAGE });
  });

  it("login with a URL missing http:// or https:// gets its own specific message, not the usage block", () => {
    expect(parseCommand(["login", "--url", "ftp://x"])).toEqual({
      ok: false,
      message: "Enter a URL that starts with http:// or https://.",
    });
  });

  it("parses list", () => {
    expect(parseCommand(["list"])).toEqual({ ok: true, command: { name: "list" } });
  });

  it("parses pull with and without --out", () => {
    expect(parseCommand(["pull", "acme-designer"])).toEqual({
      ok: true,
      command: { name: "pull", slug: "acme-designer", out: null, docs: [], requested: false },
    });
    expect(parseCommand(["pull", "acme-designer", "--out", "./here"])).toEqual({
      ok: true,
      command: { name: "pull", slug: "acme-designer", out: "./here", docs: [], requested: false },
    });
  });

  it("parses pull --doc (repeatable) and --requested", () => {
    expect(parseCommand(["pull", "acme-designer", "--doc", "recon", "--doc", "cv"])).toEqual({
      ok: true,
      command: { name: "pull", slug: "acme-designer", out: null, docs: ["recon", "cv"], requested: false },
    });
    expect(parseCommand(["pull", "acme-designer", "--requested"])).toEqual({
      ok: true,
      command: { name: "pull", slug: "acme-designer", out: null, docs: [], requested: true },
    });
  });

  it("a --doc that fails the key pattern is a usage error", () => {
    for (const bad of ["Recon", "a/b", "../x", "", ".hidden"]) {
      expect(parseCommand(["pull", "acme-designer", "--doc", bad]), bad).toEqual({ ok: false, message: USAGE });
    }
  });

  it("the usage text names --doc and --requested", () => {
    expect(USAGE).toContain("--doc <key>");
    expect(USAGE).toContain("--requested");
  });

  it("pull without a slug is a usage error", () => {
    expect(parseCommand(["pull"])).toEqual({ ok: false, message: USAGE });
  });

  it("parses pull with a slug that keeps a non-ASCII letter", () => {
    expect(parseCommand(["pull", "ørsted-product-designer"])).toEqual({
      ok: true,
      command: { name: "pull", slug: "ørsted-product-designer", out: null, docs: [], requested: false },
    });
  });

  it("pull with a slug shaped like a path traversal is a usage error", () => {
    expect(parseCommand(["pull", "../x"])).toEqual({ ok: false, message: USAGE });
  });

  it("parses push with every option set", () => {
    expect(parseCommand(["push", "acme-designer", "--dir", "./packet", "--prefix", "nwl", "--dry-run"])).toEqual({
      ok: true,
      command: { name: "push", slug: "acme-designer", dir: "./packet", prefix: "nwl", dryRun: true },
    });
  });

  it("parses push with only a slug, defaulting every option", () => {
    expect(parseCommand(["push", "acme-designer"])).toEqual({
      ok: true,
      command: { name: "push", slug: "acme-designer", dir: null, prefix: null, dryRun: false },
    });
  });

  it("push without a slug is a usage error", () => {
    expect(parseCommand(["push"])).toEqual({ ok: false, message: USAGE });
  });

  it("parses push with a slug that keeps a non-ASCII letter", () => {
    expect(parseCommand(["push", "ørsted-product-designer"])).toEqual({
      ok: true,
      command: { name: "push", slug: "ørsted-product-designer", dir: null, prefix: null, dryRun: false },
    });
  });

  it("push with a slug shaped like a path traversal is a usage error", () => {
    expect(parseCommand(["push", "../x"])).toEqual({ ok: false, message: USAGE });
  });

  it("an unknown command name is a usage error", () => {
    expect(parseCommand(["frobnicate"])).toEqual({ ok: false, message: USAGE });
  });

  it("an unrecognized flag is a usage error", () => {
    expect(parseCommand(["list", "--bogus"])).toEqual({ ok: false, message: USAGE });
  });

  it("--help wins over everything else, regardless of position", () => {
    expect(parseCommand(["--help"])).toEqual({ ok: true, command: { name: "help" } });
    expect(parseCommand(["push", "--help"])).toEqual({ ok: true, command: { name: "help" } });
    expect(parseCommand(["help"])).toEqual({ ok: true, command: { name: "help" } });
  });

  it("--version and the bare word both report the version command", () => {
    expect(parseCommand(["--version"])).toEqual({ ok: true, command: { name: "version" } });
    expect(parseCommand(["version"])).toEqual({ ok: true, command: { name: "version" } });
  });

  it("no arguments at all is a usage error", () => {
    expect(parseCommand([])).toEqual({ ok: false, message: USAGE });
  });

  it("parses 'audio acme --tts-url http://127.0.0.1:9 --voice-interviewer A --voice-candidate B'", () => {
    expect(
      parseCommand(["audio", "acme", "--tts-url", "http://127.0.0.1:9", "--voice-interviewer", "A", "--voice-candidate", "B"]),
    ).toEqual({
      ok: true,
      command: { name: "audio", slug: "acme", ttsUrl: "http://127.0.0.1:9", voiceInterviewer: "A", voiceCandidate: "B" },
    });
    expect(parseCommand(["audio", "acme"])).toEqual({
      ok: true,
      command: { name: "audio", slug: "acme", ttsUrl: null, voiceInterviewer: null, voiceCandidate: null },
    });
  });

  it("audio needs a slug and rejects a slug shaped like a path", () => {
    expect(parseCommand(["audio"])).toEqual({ ok: false, message: USAGE });
    expect(parseCommand(["audio", "../x"])).toEqual({ ok: false, message: USAGE });
    expect(parseCommand(["audio", "a/b"])).toEqual({ ok: false, message: USAGE });
  });

  it("audio rejects a speech URL that is not http or https", () => {
    expect(parseCommand(["audio", "acme", "--tts-url", "ftp://x"])).toEqual({
      ok: false,
      message: "Enter a URL that starts with http:// or https://.",
    });
  });

  it("the usage text lists audio", () => {
    expect(USAGE).toContain("audio <slug> [--tts-url <base>] [--voice-interviewer <v>] [--voice-candidate <v>]");
  });

  it("parses 'mcp' and 'mcp --allow-env-token'; rejects 'mcp extra'", () => {
    expect(parseCommand(["mcp"])).toEqual({ ok: true, command: { name: "mcp", allowEnvToken: false } });
    expect(parseCommand(["mcp", "--allow-env-token"])).toEqual({ ok: true, command: { name: "mcp", allowEnvToken: true } });
    expect(parseCommand(["mcp", "extra"])).toEqual({ ok: false, message: USAGE });
  });
});
