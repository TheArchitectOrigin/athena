/**
 * Athena's `#` imports: the subpath imports in package.json ("imports"), so `#lib/dates` is lib/dates.ts from
 * anywhere in the repository. An import that climbs two or more folders (`../../lib/dates`) uses the `#` form;
 * `./x` and `../x` stay relative.
 *
 * Shared by the codemod (`npm run imports:fix`, scripts/fix-imports.ts), its guard (scripts/imports.test.ts) and the
 * tests that follow imports between files (lib/sources/pure.test.ts).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";

export const ROOT = join(import.meta.dirname, "..");

/** package.json's "imports": `#lib/*` → `./lib/*.ts`, and so on. */
export const IMPORT_MAP: Readonly<Record<string, string>> = (
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { imports: Record<string, string> }
).imports;

/** The file a `#` specifier names, or null when no entry in package.json matches it or the file isn't there. */
export function resolveHash(spec: string): string | null {
  let best: { prefix: string; suffix: string; target: string } | null = null;
  for (const [key, target] of Object.entries(IMPORT_MAP)) {
    const [prefix, suffix = ""] = key.split("*");
    if (!spec.startsWith(prefix) || !spec.endsWith(suffix) || spec.length < prefix.length + suffix.length) continue;
    // Node's order: the longest prefix wins, then the longest key.
    if (!best || prefix.length > best.prefix.length || (prefix.length === best.prefix.length && suffix.length > best.suffix.length)) best = { prefix, suffix, target };
  }
  if (!best) return null;
  const middle = spec.slice(best.prefix.length, spec.length - best.suffix.length);
  const file = join(ROOT, best.target.replace("*", middle));
  return existsSync(file) ? file : null;
}

/** The file a relative specifier names, the way the bundlers find it: as written, with .ts, or the folder's index.ts. */
export function resolveRelative(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, join(base, "index.ts")]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}

/** A local import's file: `#` or relative. Null for a package, a `node:` module or a file that isn't there. */
export function resolveLocal(from: string, spec: string): string | null {
  if (spec.startsWith("#")) return resolveHash(spec);
  if (spec.startsWith(".")) return resolveRelative(from, spec);
  return null;
}

/** True when a relative specifier climbs two or more folders. */
export const climbs = (spec: string) => /^(?:\.\.\/){2,}/.test(spec);

/**
 * The `#` form of a file, or null when no entry in package.json covers it. Entries ending `*.ts` drop the extension
 * (`#lib/dates`); a folder's index keeps `/index` (`#lib/llm/index`); others keep it (`#app/styles/x.css`).
 */
export function hashFor(file: string): string | null {
  const rel = relative(ROOT, file).split(sep).join("/");
  let best: { spec: string; prefix: number } | null = null;
  for (const [key, target] of Object.entries(IMPORT_MAP)) {
    const [kPrefix, kSuffix = ""] = key.split("*");
    const [tPrefix, tSuffix = ""] = target.replace(/^\.\//, "").split("*");
    if (!rel.startsWith(tPrefix) || !rel.endsWith(tSuffix)) continue;
    const middle = rel.slice(tPrefix.length, rel.length - tSuffix.length);
    const spec = `${kPrefix}${middle}${kSuffix}`;
    if (resolveHash(spec) !== file) continue;
    if (!best || tPrefix.length > best.prefix) best = { spec, prefix: tPrefix.length };
  }
  return best?.spec ?? null;
}

export interface Specifier {
  /** The specifier as written. */
  text: string;
  /** Where its string starts and ends in the file, quotes excluded. */
  start: number;
  end: number;
  line: number;
}

/**
 * Every module specifier in a file: imports and re-exports (`import type` too), `import("…")` types and calls, and
 * `declare module "…"` augmentations.
 */
export function moduleSpecifiers(file: string, text = readFileSync(file, "utf8")): Specifier[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Specifier[] = [];
  const add = (node: ts.Node | undefined) => {
    if (!node || !ts.isStringLiteralLike(node)) return;
    const start = node.getStart(sf) + 1;
    out.push({ text: node.text, start, end: node.getEnd() - 1, line: sf.getLineAndCharacterOfPosition(start).line + 1 });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) add(node.moduleReference.expression);
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0]);
    else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) add(node.name);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** The folders whose code the codemod and the guard read. */
export const CODE_DIRS = ["app", "lib", "netlify", "regions", "scripts", "sources"];

/** Every code file under CODE_DIRS: .ts, .mts, .js and .mjs, leaving out node_modules, build output and dot folders. */
export function codeFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.name.startsWith(".") || d.name === "node_modules" || d.name === "dist") continue;
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (/\.(?:ts|mts|js|mjs)$/.test(d.name) && !d.name.endsWith(".d.ts")) out.push(p);
    }
  };
  for (const d of CODE_DIRS) walk(join(ROOT, d));
  return out.sort();
}

export interface Climb {
  file: string;
  line: number;
  spec: string;
  /** The `#` form to use, or null when package.json has no entry for the file it names. */
  hash: string | null;
}

/** Every import in a file that climbs two or more folders, with the `#` form to use. */
export function climbsIn(file: string, text?: string): Climb[] {
  return moduleSpecifiers(file, text)
    .filter((s) => climbs(s.text))
    .map((s) => {
      const target = resolveRelative(file, s.text);
      return { file, line: s.line, spec: s.text, hash: target && hashFor(target) };
    });
}

/** The file with each climbing import rewritten to its `#` form; ones with no `#` form are left as they are. */
export function rewrite(file: string, text: string): string {
  let out = text;
  for (const s of moduleSpecifiers(file, text).reverse()) {
    if (!climbs(s.text)) continue;
    const target = resolveRelative(file, s.text);
    const hash = target && hashFor(target);
    if (hash) out = out.slice(0, s.start) + hash + out.slice(s.end);
  }
  return out;
}
