/**
 * Writes sources/index.ts (every manifest), sources/server.ts (every server module) and sources/marks.ts (every
 * drawn mark, app only) from the folders in sources/. Checked in: Netlify's function bundler can't expand a glob, so both sides read these files.
 * `npm run sources:index` writes them; `--check` exits 1 when they're out of date (lib/sources/sources.test.ts).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "sources");
const ident = (id: string) => id.replace(/[^a-z0-9]+/gi, "_");

export function sourceFolders(): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_") && existsSync(join(root, d.name, "manifest.ts")))
    .map((d) => d.name)
    .sort();
}

export function renderIndex(folders: string[]): string {
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's manifest. Don't edit by hand.",
    'import type { SourceManifest } from "../lib/sources/types";',
    ...folders.map((f) => `import ${ident(f)} from "./${f}/manifest";`),
    "",
    `export const SOURCE_MANIFESTS: readonly SourceManifest[] = [${folders.map(ident).join(", ")}];`,
    "",
    "/** Every source's id. */",
    `export type SourceId = ${folders.map((f) => JSON.stringify(f)).join(" | ")};`,
    "",
  ].join("\n");
}

export function renderServer(folders: string[]): string {
  const withServer = folders.filter((f) => existsSync(join(root, f, "server.ts")));
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's server module. Server only:",
    "// the app never imports this file (lib/sources/sources.test.ts). Don't edit by hand.",
    'import type { SourceServer } from "../netlify/lib/sources";',
    ...withServer.map((f) => `import ${ident(f)} from "./${f}/server";`),
    "",
    `export const SOURCE_SERVERS: readonly SourceServer[] = [${withServer.map(ident).join(", ")}];`,
    "",
  ].join("\n");
}

export function renderMarks(folders: string[]): string {
  const withMark = folders.filter((f) => existsSync(join(root, f, "mark.ts")));
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's drawn mark (sources/<id>/mark.ts).",
    "// App only, so server bundles don't carry the SVGs (lib/sources/sources.test.ts). Don't edit by hand.",
    ...withMark.map((f) => `import ${ident(f)} from "./${f}/mark";`),
    "",
    `export const SOURCE_MARKS: Readonly<Record<string, string>> = { ${withMark.map((f) => (ident(f) === f ? f : `${JSON.stringify(f)}: ${ident(f)}`)).join(", ")} };`,
    "",
  ].join("\n");
}

if (import.meta.main ?? process.argv[1]?.endsWith("sources-index.ts")) {
  const folders = sourceFolders();
  const files: Array<[string, string]> = [
    [join(root, "index.ts"), renderIndex(folders)],
    [join(root, "server.ts"), renderServer(folders)],
    [join(root, "marks.ts"), renderMarks(folders)],
  ];
  if (process.argv.includes("--check")) {
    const stale = files.filter(([p, text]) => !existsSync(p) || readFileSync(p, "utf8") !== text).map(([p]) => p);
    if (stale.length) {
      console.error(`Out of date: ${stale.join(", ")}. Run npm run sources:index.`);
      process.exit(1);
    }
  } else for (const [p, text] of files) writeFileSync(p, text);
}
