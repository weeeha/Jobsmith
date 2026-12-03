import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { licenseProblems } from "../../scripts/check-licenses.mjs";

const SCRIPT = path.join(__dirname, "../../scripts/check-licenses.mjs");
const FIXTURES = path.join(__dirname, "../fixtures/check-licenses");
const allowlist = JSON.parse(readFileSync(path.join(__dirname, "../../scripts/licenses-allowlist.json"), "utf8"));
const one = (license: string, name = "pkg") => ({ [license]: [{ name, versions: ["1.0.0"] }] });

describe("licenseProblems", () => {
  it("passes MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, BlueOak-1.0.0, CC0-1.0, MPL-2.0, LGPL-2.1-or-later, LGPL-3.0 and AGPL-3.0", () => {
    for (const id of [
      "MIT", "MIT-0", "ISC", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "BlueOak-1.0.0",
      "CC0-1.0", "MPL-2.0", "LGPL-2.1-or-later", "LGPL-3.0", "AGPL-3.0",
    ]) {
      expect(licenseProblems(one(id), allowlist), id).toEqual([]);
    }
  });

  it("passes Python-2.0, CC-BY-4.0, Unlicense, Zlib and '(MIT AND Zlib)'", () => {
    for (const id of ["Python-2.0", "CC-BY-4.0", "Unlicense", "Zlib", "(MIT AND Zlib)"]) {
      expect(licenseProblems(one(id), allowlist), id).toEqual([]);
    }
  });

  it("reads duck's bare 'BSD' as BSD-2-Clause but refuses 'BSD' for any other package", () => {
    expect(licenseProblems(one("BSD", "duck"), allowlist)).toEqual([]);
    expect(licenseProblems(one("BSD", "other-pkg"), allowlist)).toEqual(["other-pkg: BSD: refused"]);
  });

  it("counts the -only and -or-later spellings of LGPL-3.0 and AGPL-3.0 as allowed", () => {
    for (const id of ["LGPL-3.0-or-later", "LGPL-3.0-only", "AGPL-3.0-only", "AGPL-3.0-or-later"]) {
      expect(licenseProblems(one(id), allowlist), id).toEqual([]);
    }
  });

  it("refuses GPL-2.0-only, SSPL-1.0, BUSL-1.1, Commons-Clause, CC-BY-NC-4.0, UNLICENSED and a missing license, naming the package", () => {
    for (const id of ["GPL-2.0-only", "SSPL-1.0", "BUSL-1.1", "Commons-Clause", "CC-BY-NC-4.0", "UNLICENSED", "Unknown"]) {
      expect(licenseProblems(one(id, "bad-pkg"), allowlist), id).toEqual([`bad-pkg: ${id}: refused`]);
    }
    expect(licenseProblems(one("", "bare-pkg"), allowlist)).toEqual(["bare-pkg: no license: refused"]);
  });

  it("OFL-1.1 passes for @fontsource/geist and fails for another package", () => {
    expect(licenseProblems(one("OFL-1.1", "@fontsource/geist"), allowlist)).toEqual([]);
    expect(licenseProblems(one("OFL-1.1", "geist"), allowlist)).toEqual([]);
    expect(licenseProblems(one("OFL-1.1", "some-lib"), allowlist)).toEqual(["some-lib: OFL-1.1: refused"]);
  });

  it("'(MIT OR GPL-2.0-only)' passes and '(MIT AND GPL-2.0-only)' fails", () => {
    expect(licenseProblems(one("(MIT OR GPL-2.0-only)"), allowlist)).toEqual([]);
    expect(licenseProblems(one("(MIT AND GPL-2.0-only)"), allowlist)).toHaveLength(1);
    expect(licenseProblems(one("(AFL-2.1 OR BSD-3-Clause)"), allowlist)).toEqual([]);
  });
});

describe("check-licenses CLI", () => {
  const run = (file: string) =>
    spawnSync("node", [SCRIPT, "--json-file", path.join(FIXTURES, file)], { encoding: "utf8" });

  it("exits 1 and prints a line per refusal from a fixture file", () => {
    const r = run("bad.json");
    expect(r.status).toBe(1);
    expect(r.stdout.split("\n").filter(Boolean)).toEqual([
      "blank-pkg: no license: refused",
      "gpl-pkg: GPL-2.0-only: refused",
      "private-pkg: UNLICENSED: refused",
      "sspl-pkg: SSPL-1.0: refused",
    ]);
  });

  it("exits 0 on a clean fixture", () => {
    const r = run("clean.json");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("2 production packages, all allowed");
  });
});
