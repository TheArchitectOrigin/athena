/**
 * Writes sources/index.ts (every manifest), sources/server.ts (every server module), sources/art.ts (every art
 * lookup, for lib/art.ts), and for the app only sources/marks.ts (every drawn mark), sources/sheets.ts (every import
 * sheet) and sources/panels.ts (every settings page a source draws itself), from the folders in sources/. Checked in:
 * Netlify's function bundler can't expand a glob, so both sides read these files.
 * It also writes the CSP's frame-src in netlify.toml from every embed line's frames (lib/embeds.ts EMBED_FRAME_HOSTS),
 * and its connect-src from the hosts core calls from the browser (CORE_CONNECT) and the sockets the app opens itself
 * (liveSockets below).
 * `npm run sources:index` writes them; `--check` exits 1 when they're out of date (lib/sources/sources.test.ts).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SourceManifest } from "../lib/sources/types";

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
  const withFile = folders.filter((f) => existsSync(join(root, f, "file-mark.ts")));
  const key = (f: string) => (ident(f) === f ? f : JSON.stringify(f));
  const map = (fs: string[], suffix = "") => fs.map((f) => (!suffix && ident(f) === f ? f : `${key(f)}: ${ident(f)}${suffix}`)).join(", ");
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's drawn mark (sources/<id>/mark.ts)",
    "// and its file import's (file-mark.ts). App only, so server bundles don't carry the SVGs (lib/sources/sources.test.ts).",
    "// Don't edit by hand.",
    ...withMark.map((f) => `import ${ident(f)} from "./${f}/mark";`),
    ...withFile.map((f) => `import ${ident(f)}_file from "./${f}/file-mark";`),
    "",
    `export const SOURCE_MARKS: Readonly<Record<string, string>> = { ${map(withMark)} };`,
    "",
    "/** A file import's mark, by source id. */",
    `export const SOURCE_FILE_MARKS: Readonly<Record<string, string>> = { ${map(withFile, "_file")} };`,
    "",
  ].join("\n");
}

export function renderArt(folders: string[]): string {
  const withArt = folders.filter((f) => existsSync(join(root, f, "art.ts")));
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's art lookup for its links",
    "// (sources/<id>/art.ts), which lib/art.ts reads. Don't edit by hand.",
    'import type { ArtLookup } from "../lib/art";',
    ...withArt.map((f) => `import ${ident(f)} from "./${f}/art";`),
    "",
    `export const SOURCE_ART: Readonly<Record<string, ArtLookup>> = { ${withArt.map((f) => (ident(f) === f ? f : `${JSON.stringify(f)}: ${ident(f)}`)).join(", ")} };`,
    "",
  ].join("\n");
}

export function renderSheets(folders: string[]): string {
  const withSheet = folders.filter((f) => existsSync(join(root, f, "sheet.ts")));
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's file import sheet",
    "// (sources/<id>/sheet.ts), each loaded when it's opened, with the account it runs against when it has one.",
    "// App only (lib/sources/sources.test.ts). Don't edit by hand.",
    "",
    "type Sheet = () => Promise<{ default(changed?: () => void, account?: unknown): void }>;",
    "",
    `export const SOURCE_SHEETS: Readonly<Record<string, Sheet>> = { ${withSheet.map((f) => `${ident(f) === f ? f : JSON.stringify(f)}: () => import("./${f}/sheet")`).join(", ")} };`,
    "",
  ].join("\n");
}

/**
 * The sockets the app opens itself, so its CSP lets it: each host of a source that listens live (Talk streams the
 * microphone straight to it, lib/capabilities/voice.ts), as wss://. Every other call to a source's `hosts` is made by
 * Athena's server, so connect-src doesn't list it.
 */
export function liveSockets(manifests: ReadonlyArray<Pick<SourceManifest, "hosts" | "capabilities">>): string[] {
  const live = manifests.filter((m) => Object.values(m.capabilities as Record<string, { live?: true } | undefined>).some((c) => c?.live));
  return [...new Set(live.flatMap((m) => m.hosts.map((h) => `wss://${h}`)))].sort();
}

/**
 * Hosts Athena's own code calls from the browser, not a source's, with why. Each is also on CORE_ALLOWED
 * (lib/sources/hosts.test.ts). Everything else the app needs goes through Athena's server.
 */
export const CORE_CONNECT: ReadonlyArray<[host: string, reason: string]> = [
  ["api.github.com", "Check for updates: Athena's latest release, from GitHub's public API (app/src/lib/version.ts)"],
];

/**
 * netlify.toml with its CSP's frame-src set to 'self', blob: and every embed line's frames, and connect-src to 'self',
 * blob:, the hosts core calls from the browser and the live sockets.
 */
export function renderCsp(toml: string, frames: readonly string[], sockets?: readonly string[], core: readonly string[] = CORE_CONNECT.map(([h]) => `https://${h}`)): string {
  const framed = toml.replace(/frame-src [^;"]*/, `frame-src 'self' blob: ${frames.join(" ")}`);
  return sockets ? framed.replace(/connect-src [^;"]*/, ["connect-src 'self' blob:", ...core, ...sockets].join(" ")) : framed;
}

export function renderPanels(folders: string[]): string {
  const withPanel = folders.filter((f) => existsSync(join(root, f, "panel.ts")));
  return [
    "// Written by `npm run sources:index` from the folders in sources/: every source's own page in Settings → Services",
    "// (sources/<id>/panel.ts), each loaded when it's opened. App only (lib/sources/sources.test.ts). Don't edit by hand.",
    "",
    'import type { SourcePanel } from "../app/src/components/source-settings";',
    "",
    "type Panel = () => Promise<{ default: SourcePanel }>;",
    "",
    `export const SOURCE_PANELS: Readonly<Record<string, Panel>> = { ${withPanel.map((f) => `${ident(f) === f ? f : JSON.stringify(f)}: () => import("./${f}/panel")`).join(", ")} };`,
    "",
  ].join("\n");
}

if (import.meta.main ?? process.argv[1]?.endsWith("sources-index.ts")) {
  const folders = sourceFolders();
  const files: Array<[string, string]> = [
    [join(root, "index.ts"), renderIndex(folders)],
    [join(root, "server.ts"), renderServer(folders)],
    [join(root, "marks.ts"), renderMarks(folders)],
    [join(root, "sheets.ts"), renderSheets(folders)],
    [join(root, "art.ts"), renderArt(folders)],
    [join(root, "panels.ts"), renderPanels(folders)],
  ];
  const check = process.argv.includes("--check");
  // The frames come from the manifests, so the index is written before they're read.
  if (!check) for (const [p, text] of files) writeFileSync(p, text);
  const { EMBED_FRAME_HOSTS } = await import("../lib/embeds");
  const { SOURCE_MANIFESTS } = await import("../sources/index");
  const toml = join(root, "..", "netlify.toml");
  files.push([toml, renderCsp(readFileSync(toml, "utf8"), EMBED_FRAME_HOSTS, liveSockets(SOURCE_MANIFESTS))]);
  if (check) {
    const stale = files.filter(([p, text]) => !existsSync(p) || readFileSync(p, "utf8") !== text).map(([p]) => p);
    if (stale.length) {
      console.error(`Out of date: ${stale.join(", ")}. Run npm run sources:index.`);
      process.exit(1);
    }
  } else for (const [p, text] of files) writeFileSync(p, text);
}
