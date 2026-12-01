#!/usr/bin/env node
// Writing-rule check for user-facing copy (spec 5.14 "Copy and hygiene").
// Scans copy modules (copy.ts or messages.ts under app, components, lib),
// content/** and docs/** (*.md, *.mdx). Rules:
//   dash         an em dash (U+2014) or en dash (U+2013) anywhere in the text
//   exclamation  "!" inside a string or template literal (ts, tsx) or in
//                Markdown prose (fenced code and inline code are skipped)
//   word         a banned word (case-insensitive, whole word) from
//                scripts/check-copy.words.json, which the owner fills in
//   not-but      the "not X but Y" shapes the two patterns below can match
// A line right after "check-copy-ignore-next-line: <reason>" is skipped; the
// reason is required (an HTML comment in Markdown, a // comment in code).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCAN_ROOTS = ["app", "components", "lib", "content", "docs"];
const COPY_MODULES = new Set(["copy.ts", "messages.ts"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".claude", ".superpowers", "dist"]);
const WORDS_FILE = path.join("scripts", "check-copy.words.json");
const IGNORE_RE = /check-copy-ignore-next-line:\s*(.*?)\s*(?:-->|\*\/)?\s*$/;
const NOT_BUT = [
  /\bnot\b[^.!?\n]{1,60}\bbut\b/i,
  /\b(?:isn't|is not|aren't|are not|wasn't|was not)\b[^.!?\n]{1,60}[,;] (?:it's|it is|they're|they are)\b/i,
];

// Removes <!-- ... --> spans, leftmost first; an unclosed one is kept as text,
// the same result as a lazy regex replace, without a regex "sanitizer".
function stripHtmlComments(s) {
  let out = "";
  let i = 0;
  for (;;) {
    const start = s.indexOf("<!--", i);
    if (start < 0) return out + s.slice(i);
    const end = s.indexOf("-->", start + 4);
    if (end < 0) return out + s.slice(i);
    out += s.slice(i, start);
    i = end + 3;
  }
}

function isMarkdown(file) {
  return /\.mdx?$/.test(file);
}

// Returns [{ line, text }] of the prose checked by the exclamation, word and
// not-but rules: string and template literal contents for code, non-code
// lines for Markdown.
function proseSegments(file, text) {
  const out = [];
  if (isMarkdown(file)) {
    let fence = false;
    text.split("\n").forEach((raw, i) => {
      if (/^\s*(```|~~~)/.test(raw)) {
        fence = !fence;
        return;
      }
      if (fence) return;
      out.push({ line: i + 1, text: stripHtmlComments(raw.replace(/`[^`]*`/g, "")) });
    });
    return out;
  }
  let line = 1;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === "/" && n === "/") {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        if (text[i] === "\n") line++;
        i++;
      }
      i += 2;
    } else if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      let buf = "";
      let startLine = line;
      i++;
      let depth = 0;
      while (i < text.length) {
        const d = text[i];
        if (d === "\\") {
          buf += text[i + 1] ?? "";
          if (text[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (quote === "`" && d === "$" && text[i + 1] === "{") {
          depth++;
          i += 2;
          buf += " ";
          continue;
        }
        if (depth > 0) {
          if (d === "{") depth++;
          if (d === "}") depth--;
          if (d === "\n") line++;
          i++;
          continue;
        }
        if (d === quote) {
          i++;
          break;
        }
        if (d === "\n") {
          if (quote !== "`") break;
          out.push({ line: startLine, text: buf });
          buf = "";
          line++;
          startLine = line;
          i++;
          continue;
        }
        buf += d;
        i++;
      }
      out.push({ line: startLine, text: buf });
    } else {
      if (c === "\n") line++;
      i++;
    }
  }
  return out;
}

function ignoredLines(text) {
  const skip = new Set();
  text.split("\n").forEach((raw, i) => {
    const m = IGNORE_RE.exec(raw);
    if (m && m[1].length > 0) skip.add(i + 2);
  });
  return skip;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function checkCopy(files, words) {
  const problems = [];
  const wordRes = words
    .filter((w) => w.trim().length > 0)
    .map((w) => ({ w, re: new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(w.trim())}(?![\\p{L}\\p{N}_])`, "iu") }));
  for (const { path: file, text } of files) {
    const skip = ignoredLines(text);
    const add = (line, rule, t) => {
      if (!skip.has(line)) problems.push({ path: file, line, rule, text: t.trim() });
    };
    text.split("\n").forEach((raw, i) => {
      if (/[–—]/.test(raw)) add(i + 1, "dash", raw);
    });
    for (const seg of proseSegments(file, text)) {
      if (seg.text.includes("!")) add(seg.line, "exclamation", seg.text);
      for (const { w, re } of wordRes) if (re.test(seg.text)) add(seg.line, "word", `${w}: ${seg.text}`);
      if (NOT_BUT.some((re) => re.test(seg.text))) add(seg.line, "not-but", seg.text);
    }
  }
  return problems.sort((a, b) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1));
}

function walk(dir, found) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, found);
    else found.push(full);
  }
}

export function shouldScan(file) {
  const parts = file.split(path.sep);
  const base = parts[parts.length - 1];
  const root = parts[0];
  // docs/superpowers holds internal plans and specs. They quote the rules and
  // the dash glyphs as data, so the public docs are what the check covers.
  if (root === "docs" && parts[1] === "superpowers") return false;
  if (root === "content" || root === "docs") return isMarkdown(base);
  return (root === "app" || root === "components" || root === "lib") && COPY_MODULES.has(base);
}

function main() {
  const requireWords = process.argv.includes("--require-words");
  let words = [];
  if (existsSync(WORDS_FILE)) words = JSON.parse(readFileSync(WORDS_FILE, "utf8")).words ?? [];
  const found = [];
  for (const root of SCAN_ROOTS) walk(root, found);
  const files = found.filter(shouldScan).map((f) => ({ path: f, text: readFileSync(f, "utf8") }));
  const problems = checkCopy(files, words);
  for (const p of problems) console.log(`${p.path}:${p.line}: ${p.rule}: ${p.text}`);
  const empty = words.filter((w) => w.trim()).length === 0;
  if (empty) console.error("check:copy: the banned word list is empty");
  if (problems.length > 0 || (empty && requireWords)) process.exit(1);
  console.log(`check:copy: ${files.length} files scanned, no problems`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
