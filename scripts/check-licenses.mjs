#!/usr/bin/env node
// Fails when a production dependency carries a license outside the allowlist
// (spec 5.14 Dependencies). Input is the grouped report of
// `pnpm licenses list --prod --json`: { "<license>": [{ name, versions }] }.
//
// An SPDX expression "A OR B" passes when any side is allowed, "A AND B" when
// both are, "X WITH Y" counts as X. The "-only" and "-or-later" spellings of
// LGPL-3.0 and AGPL-3.0 count as the allowed identifier. UNLICENSED, Unknown
// and an empty license are always refused, and anything not on the allowlist
// is refused (the `refused` list documents the known bad ones).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ALIASES = {
  "AGPL-3.0-only": "AGPL-3.0",
  "AGPL-3.0-or-later": "AGPL-3.0",
  "LGPL-3.0-only": "LGPL-3.0",
  "LGPL-3.0-or-later": "LGPL-3.0",
};

function tokenize(expr) {
  return expr.match(/\(|\)|[^\s()]+/g) ?? [];
}

// Evaluates an SPDX expression; `ok(id)` says whether one identifier passes.
function evalExpr(expr, ok) {
  const tokens = tokenize(expr);
  let pos = 0;
  const parseOr = () => {
    let value = parseAnd();
    while (tokens[pos]?.toUpperCase() === "OR") {
      pos++;
      const right = parseAnd();
      value = value || right;
    }
    return value;
  };
  const parseAnd = () => {
    let value = parseAtom();
    while (tokens[pos]?.toUpperCase() === "AND") {
      pos++;
      const right = parseAtom();
      value = value && right;
    }
    return value;
  };
  const parseAtom = () => {
    const t = tokens[pos++];
    if (t === undefined) return false;
    if (t === "(") {
      const v = parseOr();
      if (tokens[pos] === ")") pos++;
      return v;
    }
    if (tokens[pos]?.toUpperCase() === "WITH") pos += 2;
    return ok(t);
  };
  const result = parseOr();
  return pos >= tokens.length ? result : false;
}

export function licenseProblems(report, allowlist) {
  const problems = [];
  const fontRes = allowlist.fontPackages.map((p) => new RegExp(p));
  for (const [license, packages] of Object.entries(report)) {
    for (const pkg of packages) {
      const idOk = (id) => {
        const norm = ALIASES[id] ?? id;
        if (allowlist.allowed.includes(norm)) return true;
        if (allowlist.fontsOnly.includes(norm)) return fontRes.some((re) => re.test(pkg.name));
        return false;
      };
      // A package that declares a bare "BSD" is judged by the variant its LICENSE file states.
      const fix = allowlist.declaredAs?.[pkg.name];
      const trimmed = fix && license.trim() === fix.declared ? fix.actual : license.trim();
      const bad = trimmed === "" || /^(unlicensed|unknown)$/i.test(trimmed) || !evalExpr(trimmed, idOk);
      if (bad) problems.push(`${pkg.name}: ${trimmed === "" ? "no license" : trimmed}: refused`);
    }
  }
  return problems.sort();
}

function main() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf("--json-file");
  let raw;
  if (fileIdx >= 0) raw = readFileSync(args[fileIdx + 1], "utf8");
  else {
    const r = spawnSync("pnpm", ["licenses", "list", "--prod", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) {
      console.error(`check:licenses: pnpm licenses failed: ${r.stderr}`);
      process.exit(2);
    }
    raw = r.stdout;
  }
  const allowlist = JSON.parse(readFileSync(path.join(HERE, "licenses-allowlist.json"), "utf8"));
  const report = JSON.parse(raw);
  const problems = licenseProblems(report, allowlist);
  for (const p of problems) console.log(p);
  if (problems.length > 0) process.exit(1);
  const count = Object.values(report).reduce((n, list) => n + list.length, 0);
  console.log(`check:licenses: ${count} production packages, all allowed`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
