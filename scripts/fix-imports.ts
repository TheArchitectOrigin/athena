/**
 * Rewrites every import that climbs two or more folders (`../../lib/dates`) to its `#` form (`#lib/dates`), from the
 * entries in package.json's "imports" (scripts/imports.ts). Safe to run again: it only touches climbing imports.
 * `npm run imports:fix` rewrites; `--check` lists what it would change and exits 1 if anything would.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { climbsIn, codeFiles, rewrite, ROOT } from "./imports";

const check = process.argv.includes("--check");
let files = 0;
let imports = 0;
const stuck: string[] = [];
for (const file of codeFiles()) {
  const text = readFileSync(file, "utf8");
  const found = climbsIn(file, text);
  if (!found.length) continue;
  for (const c of found) if (!c.hash) stuck.push(`${relative(ROOT, c.file)}:${c.line} ${c.spec}`);
  const fixable = found.filter((c) => c.hash);
  if (!fixable.length) continue;
  files++;
  imports += fixable.length;
  if (check) for (const c of fixable) console.log(`${relative(ROOT, c.file)}:${c.line} ${c.spec} -> ${c.hash}`);
  else writeFileSync(file, rewrite(file, text));
}
console.log(`${check ? "Would rewrite" : "Rewrote"} ${imports} imports in ${files} files.`);
if (stuck.length) console.log(`No # form (add an entry to package.json "imports"):\n  ${stuck.join("\n  ")}`);
if ((check && imports) || stuck.length) process.exit(1);
