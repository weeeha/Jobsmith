import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "@/next.config";

async function loadConfig(standalone: string | undefined) {
  vi.resetModules();
  if (standalone === undefined) vi.stubEnv("JOBSMITH_STANDALONE", undefined as never);
  else vi.stubEnv("JOBSMITH_STANDALONE", standalone);
  return (await import("../../next.config")).default;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("next.config", () => {
  it("sets output standalone only when JOBSMITH_STANDALONE is 1", async () => {
    expect((await loadConfig("1")).output).toBe("standalone");
    expect((await loadConfig(undefined)).output).toBeUndefined();
    expect((await loadConfig("0")).output).toBeUndefined();
    expect((await loadConfig("true")).output).toBeUndefined();
  });

  it("leaves output unset by default so the owner's Vercel build is unchanged", async () => {
    const config = await loadConfig(undefined);
    expect("output" in config).toBe(false);
  });

  it("declares the runtime-read files in outputFileTracingIncludes", async () => {
    const config = await loadConfig(undefined);
    expect(config.outputFileTracingIncludes).toEqual({
      "/*": [
        "./content/legal/**",
        "./lib/auth/disposable-domains.txt",
        "./lib/doc-export/fonts/**",
        "./public/demo/illustrations/**/*",
      ],
    });
  });

  it("keeps serverExternalPackages and the action body limit", async () => {
    const config = await loadConfig("1");
    expect(config.serverExternalPackages).toEqual([
      "linkedom",
      "turndown",
      "@mozilla/readability",
    ]);
    expect(config.experimental?.serverActions?.bodySizeLimit).toBe("5mb"); // just above the 4 MB character photo (lib/illustrate/character.ts)
  });

  it("vercel.ts does not set JOBSMITH_STANDALONE", () => {
    const text = readFileSync(path.join(process.cwd(), "vercel.ts"), "utf8");
    expect(text).not.toContain("JOBSMITH_STANDALONE");
  });
});

type HeaderRule = { source: string; headers: { key: string; value: string }[] };
async function rules(): Promise<HeaderRule[]> {
  return (await nextConfig.headers!()) as HeaderRule[];
}
const value = (rule: HeaderRule | undefined, key: string) => rule?.headers.find((h) => h.key === key)?.value;

describe("next.config headers and build id", () => {
  it("/sw.js has Cache-Control no-cache and the content-security headers from the Next.js guide", async () => {
    const sw = (await rules()).find((r) => r.source === "/sw.js");
    expect(value(sw, "Cache-Control")).toContain("no-cache");
    expect(value(sw, "Content-Type")).toBe("application/javascript; charset=utf-8");
    expect(value(sw, "Content-Security-Policy")).toContain("default-src 'self'; script-src 'self'");
  });

  it("the /:path* rule still sets frame-ancestors 'none', and so does the /sw.js one that overrides its policy", async () => {
    const all = await rules();
    expect(value(all.find((r) => r.source === "/:path*"), "Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(value(all.find((r) => r.source === "/sw.js"), "Content-Security-Policy")).toContain("frame-ancestors 'none'");
    // /sw.js comes after /:path*, so its values win for the same key.
    expect(all.findIndex((r) => r.source === "/sw.js")).toBeGreaterThan(all.findIndex((r) => r.source === "/:path*"));
  });

  it("generateBuildId and NEXT_PUBLIC_BUILD_ID give the same value", async () => {
    const id = await nextConfig.generateBuildId!();
    expect(id).toBeTruthy();
    expect(nextConfig.env?.NEXT_PUBLIC_BUILD_ID).toBe(id);
    expect(await nextConfig.generateBuildId!()).toBe(id);
  });
});
