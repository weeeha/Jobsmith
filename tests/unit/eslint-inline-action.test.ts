import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import path from "node:path";

const ROOT = path.join(__dirname, "../..");
const RULE = "no-restricted-syntax";
const MESSAGE =
  'Inline "use server" actions are not allowed here. Export a module-level action that takes ids and re-checks the user.';

const eslint = new ESLint({ cwd: ROOT });
async function lint(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, filePath) });
  return result.messages.filter((m) => m.ruleId === RULE);
}

describe("inline server action rule", () => {
  it("errors on an inline directive in an async function in app/", async () => {
    const code = `export default async function Page() {
  async function save() {
    "use server";
    return 1;
  }
  return save;
}
`;
    const hits = await lint(code, "app/x/page.tsx");
    expect(hits).toHaveLength(1);
    expect(hits[0].message).toBe(MESSAGE);
    expect(hits[0].line).toBe(3);
  });

  it("errors on an inline directive in an arrow function and a function expression in components/", async () => {
    const arrow = `export const make = () => {
  "use server";
  return 1;
};
`;
    const expr = `export const make = function () {
  "use server";
  return 1;
};
`;
    expect(await lint(arrow, "components/x/y.tsx")).toHaveLength(1);
    expect(await lint(expr, "components/x/y.tsx")).toHaveLength(1);
  });

  it("allows a module-level 'use server' file in app/", async () => {
    const code = `"use server";

export async function save(id: string) {
  return id;
}
`;
    expect(await lint(code, "app/x/actions.ts")).toEqual([]);
  });

  it("does not apply under lib/", async () => {
    const code = `export async function save() {
  "use server";
  return 1;
}
`;
    expect(await lint(code, "lib/x/save.ts")).toEqual([]);
  });

  // Lints every file in app/ and components/ with the full config, which takes
  // longer than the suite's 20 s default on a CI runner as the app grows.
  it("the real repo has no inline actions", { timeout: 120_000 }, async () => {
    const results = await eslint.lintFiles(["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}"]);
    const hits = results.flatMap((r) => r.messages.filter((m) => m.ruleId === RULE && m.message === MESSAGE));
    expect(hits).toEqual([]);
  });
});
