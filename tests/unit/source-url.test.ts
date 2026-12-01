import { describe, expect, it } from "vitest";
import pkg from "@/package.json";
import { appVersion, sourceUrl } from "@/lib/source-url";
import { EnvError, parseEnv } from "@/lib/env";

const ROOT = "https://github.com/weeeha/jobsmith";

describe("sourceUrl", () => {
  it("SOURCE_URL wins over everything", () => {
    expect(
      sourceUrl({
        SOURCE_URL: "https://example.org/fork",
        VERCEL: "1",
        VERCEL_GIT_COMMIT_SHA: "abc",
        JOBSMITH_VERSION: "1.0.0",
        JOBSMITH_COMMIT: "def",
      }),
    ).toBe("https://example.org/fork");
  });

  it("on Vercel the link points at VERCEL_GIT_COMMIT_SHA", () => {
    expect(sourceUrl({ VERCEL: "1", VERCEL_GIT_COMMIT_SHA: "abc123" })).toBe(`${ROOT}/tree/abc123`);
  });

  it("on Vercel without a commit sha it falls through to the next rule", () => {
    expect(sourceUrl({ VERCEL: "1" })).toBe(ROOT);
  });

  it("a release image links its tag: 1.0.0 gives /tree/v1.0.0", () => {
    expect(sourceUrl({ JOBSMITH_VERSION: "1.0.0" })).toBe(`${ROOT}/tree/v1.0.0`);
    expect(sourceUrl({ JOBSMITH_VERSION: "1.2.3-rc.1" })).toBe(`${ROOT}/tree/v1.2.3-rc.1`);
  });

  it("a non-release version such as 0.0.0-dev or ci falls back to JOBSMITH_COMMIT, then the repository root", () => {
    expect(sourceUrl({ JOBSMITH_VERSION: "0.0.0-dev", JOBSMITH_COMMIT: "deadbeef" })).toBe(`${ROOT}/tree/deadbeef`);
    expect(sourceUrl({ JOBSMITH_VERSION: "ci", JOBSMITH_COMMIT: "deadbeef" })).toBe(`${ROOT}/tree/deadbeef`);
    expect(sourceUrl({ JOBSMITH_VERSION: "ci" })).toBe(ROOT);
    expect(sourceUrl({})).toBe(ROOT);
  });

  it("a commit-only image links the commit", () => {
    expect(sourceUrl({ JOBSMITH_COMMIT: "deadbeef" })).toBe(`${ROOT}/tree/deadbeef`);
  });
});

describe("appVersion", () => {
  it("is JOBSMITH_VERSION when set, else the package.json version", () => {
    expect(appVersion({ JOBSMITH_VERSION: "1.4.0" })).toBe("1.4.0");
    expect(appVersion({})).toBe(pkg.version);
  });
});

describe("SOURCE_URL in parseEnv", () => {
  const base = {
    DATABASE_URL: "postgres://postgres:postgres@localhost:5432/jobsmith",
    BETTER_AUTH_SECRET: "x".repeat(32),
    APP_URL: "http://localhost:3000",
  };

  it("is undefined when unset and parsed when valid", () => {
    expect(parseEnv(base).SOURCE_URL).toBeUndefined();
    expect(parseEnv({ ...base, SOURCE_URL: "https://example.org/src" }).SOURCE_URL).toBe("https://example.org/src");
  });

  it("an invalid SOURCE_URL makes parseEnv throw EnvError naming SOURCE_URL", () => {
    for (const bad of ["not a url", "ftp://example.org/x", "javascript:alert(1)"]) {
      expect(() => parseEnv({ ...base, SOURCE_URL: bad })).toThrow(EnvError);
      expect(() => parseEnv({ ...base, SOURCE_URL: bad })).toThrow(/SOURCE_URL/);
    }
  });
});
