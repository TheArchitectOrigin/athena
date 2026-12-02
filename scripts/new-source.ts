/**
 * `npm run new:source`: start a source. Asks for (or takes as flags) its id, label, category, regions, how Athena
 * reaches it and the capabilities it provides, then writes sources/<id>/ from the templates in
 * scripts/new-source-templates/ and runs `npm run sources:index`.
 *
 *   npm run new:source -- --id example-feed --label "Example Feed" --category travel --regions GB \
 *     --connect public --host api.example.com --capabilities weather
 *
 * --connect is oauth (the owner's own OAuth client), key (an API key), mcp (the service's MCP server, with --url),
 * file (an export the owner imports), public (no account, nothing to sign in to) or settings (no account; a key set on
 * its page in Settings). The stubs in server.ts are typed from the contracts (scripts/new-source-stubs.ts), so
 * `npm run typecheck` says what each one takes, and the test runs each capability's contract kit.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { CONNECTOR_CATEGORIES, type ConnectorCategory } from "../lib/connector-presets";
import { CAPABILITY_IDS, STORAGE_KEY, storageKeyOf, type CapabilityId, type SourceManifest } from "../lib/sources/types";
import { KITS, loadContracts, type Contracts } from "./new-source-stubs";
import { hashFor } from "./imports";

export const CONNECTS = ["oauth", "key", "mcp", "file", "public", "settings"] as const;
export type Connect = (typeof CONNECTS)[number];

export interface NewSource {
  id: string;
  label: string;
  tagline: string;
  category: ConnectorCategory;
  regions: "*" | string[];
  connect: Connect;
  capabilities: CapabilityId[];
  /** The hosts Athena calls. None for mcp or file. */
  hosts: string[];
  /** The MCP server's address, for mcp. */
  url?: string;
}

const ROOT = join(import.meta.dirname, "..");
const TEMPLATES = join(import.meta.dirname, "new-source-templates");
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** What's wrong with the answers, one line each; empty when they'll do. */
export function problems(o: Partial<NewSource>, taken: ReadonlySet<string>): string[] {
  const out: string[] = [];
  if (!o.id || !/^[a-z][a-z-]*[a-z]$/.test(o.id) || !STORAGE_KEY.test(storageKeyOf(o.id))) out.push("--id: lowercase letters and hyphens, 2 to 30 of them (it names the folder and the storage key)");
  else if (taken.has(o.id)) out.push(`--id: sources/${o.id}/ is already there`);
  if (!o.label?.trim()) out.push("--label: the service's name, as people know it");
  if (!o.category || !CONNECTOR_CATEGORIES.some((c) => c.id === o.category)) out.push(`--category: one of ${CONNECTOR_CATEGORIES.map((c) => c.id).join(", ")}`);
  if (!o.regions || (o.regions !== "*" && !(o.regions.length && o.regions.every((r) => /^[A-Z]{2}$/.test(r))))) out.push('--regions: "*" for anywhere, or country codes like GB,IE');
  if (!o.connect || !CONNECTS.includes(o.connect)) out.push(`--connect: one of ${CONNECTS.join(", ")}`);
  for (const c of o.capabilities ?? []) if (!(CAPABILITY_IDS as readonly string[]).includes(c)) out.push(`--capabilities: ${c} isn't one (lib/sources/types.ts CAPABILITY_IDS)`);
  const calls = o.connect && o.connect !== "mcp" && o.connect !== "file";
  if (calls && !o.hosts?.length) out.push("--host: the host Athena calls, like api.example.com");
  for (const h of o.hosts ?? []) if (!HOST.test(h)) out.push(`--host: ${h} isn't a host name (no https://, no path)`);
  if (o.connect === "mcp" && !/^https:\/\/[^/]+/.test(o.url ?? "")) out.push("--url: the MCP server's address, like https://mcp.example.com/mcp");
  return out;
}

const camel = (cap: string) => cap.replace(/\.([a-z])/g, (_, c: string) => c.toUpperCase());
const key = (cap: string) => (/^[a-z]+$/.test(cap) ? cap : JSON.stringify(cap));
const fill = (template: string, values: Record<string, string>) => readFileSync(join(TEMPLATES, template), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? "");
const usesTodo = (text: string) => /\bTODO\b(?! *:)/.test(text.replace(/\/\*[^]*?\*\//g, ""));
const TODO_LINE = "\n/** A value still to fill in. */\nconst TODO = undefined as never;\n";
const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** The source's place in its list: after the others like it. */
function orderFor(o: NewSource, existing: readonly SourceManifest[]): number {
  const open = o.connect === "public" || o.connect === "settings";
  const alike = existing.filter((m) => m.category === o.category && (m.account === false) === (open || o.connect === "file"));
  const base = { oauth: 900, key: 900, mcp: 400, file: 10_000, public: 30_000, settings: 20_000 }[o.connect];
  return alike.length ? Math.max(...alike.map((m) => m.order)) + 10 : base;
}

/** The icon most sources giving the same thing use, else the one most of its category use. */
function iconFor(o: NewSource, existing: readonly SourceManifest[]): string {
  const commonest = (ms: readonly SourceManifest[]) => {
    const counts = new Map<string, number>();
    for (const m of ms) counts.set(m.icon, (counts.get(m.icon) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const alike = o.capabilities.length ? existing.filter((m) => o.capabilities.every((c) => c in m.capabilities)) : [];
  return commonest(alike) ?? commonest(existing.filter((m) => m.category === o.category)) ?? "sparkle";
}

function manifestBody(o: NewSource, contracts: Contracts): string {
  const provides = `[${o.capabilities.map((c) => JSON.stringify(c)).join(", ")}]`;
  const caps = o.capabilities.length ? `{\n${o.capabilities.map((c) => `    ${key(c)}: ${contracts.meta(c, "    ")},`).join("\n")}\n  }` : "{}";
  const regions = o.regions === "*" ? '"*"' : JSON.stringify(o.regions);
  const hosts = JSON.stringify(o.hosts);
  const api = `https://${o.hosts[0]}`;
  const lines: string[] = [];
  if (o.connect === "file") {
    lines.push(
      `  connections: [{ id: "file", auth: "none", via: "import", provides: ${provides} }],`,
      `  capabilities: ${caps},`,
      `  importer: {`,
      `    format: ${JSON.stringify(storageKeyOf(o.id))},`,
      `    accepts: { ext: ["csv"], mime: ["text/csv"] },`,
      `    card: { name: ${JSON.stringify(o.label)}, tagline: ${JSON.stringify(o.tagline)}, aliases: "", unit: ["item", "items"], order: 100 },`,
      `  },`,
    );
    if (o.regions !== "*") lines.unshift(`  regions: ${regions},`);
    return lines.join("\n");
  }
  lines.push(`  regions: ${regions},`, `  hosts: ${o.connect === "mcp" ? "[]" : hosts},`);
  if (o.connect === "public" || o.connect === "settings") lines.push("  account: false,");
  const auth = { oauth: "oauth", key: "token", mcp: "oauth", public: "none", settings: "none" }[o.connect];
  const via = { oauth: "direct", key: "direct", mcp: "mcp", public: "public", settings: "settings" }[o.connect];
  const id = { oauth: "oauth", key: "key", mcp: "mcp", public: "open", settings: "key" }[o.connect];
  lines.push(
    `  url: ${JSON.stringify(o.connect === "mcp" ? o.url : api)},`,
    `  auth: "${auth}",`,
    `  connections: [{ id: "${id}", auth: "${auth}", via: "${via}", provides: ${provides} }],`,
    `  capabilities: ${caps},`,
  );
  if (o.connect === "settings") lines.push(`  settings: [{ id: "api_key", kind: "secret", label: "API key", placeholder: "Paste it here" }],`);
  if (o.connect === "oauth") lines.push("  needsOwnClient: true,", `  ownClientLabel: ${JSON.stringify(o.label)},`);
  lines.push('  scope: "",', "  readTools: [],", "  recipes: [],");
  if (o.connect === "oauth")
    lines.push(
      "  setup: {",
      `    steps: [{ title: ${JSON.stringify(`Make an OAuth client in ${o.label}`)}, sub: "Name it Athena, and paste this redirect URL.", copyRedirect: true }],`,
      `    paste: { title: "Paste the client ID and secret", sub: "Then sign in." },`,
      "  },",
    );
  if (o.connect === "key")
    lines.push(
      "  setup: {",
      `    steps: [{ title: ${JSON.stringify(`Make an API key in ${o.label}`)}, sub: "Say where, step by step. Read-only if it offers that." }],`,
      `    paste: { title: "Paste the key here" },`,
      "  },",
    );
  return lines.join("\n");
}

function helpFor(o: NewSource): string {
  if (o.connect === "file") return `No sign-in. Say how to export from ${o.label}, and what Athena keeps from the file.`;
  if (o.connect === "public") return `Athena reads ${o.label} with no key or account. Say what it sends there.`;
  if (o.connect === "settings") return `Say what Athena sends to ${o.label}, and when.`;
  return `Say what Athena reads from ${o.label}, and what it never touches.`;
}

/** Every file of the new folder, by path under sources/<id>/. */
export function render(o: NewSource, contracts: Contracts, existing: readonly SourceManifest[]): Array<[string, string]> {
  const files: Array<[string, string]> = [];
  const label = JSON.stringify(o.label).slice(1, -1);
  const base = { id: o.id, label, tagline: JSON.stringify(o.tagline).slice(1, -1) };
  files.push([
    "manifest.ts",
    fill("manifest.tmpl", {
      ...base,
      define: o.connect === "file" ? "defineFileSource" : "defineSource",
      icon: iconFor(o, existing),
      category: o.category,
      order: String(orderFor(o, existing)).replace(/(\d)(\d{3})$/, "$1_$2"),
      body: manifestBody(o, contracts),
      help: helpFor(o),
    }),
  ]);
  files.push([o.connect === "file" ? "file-mark.ts" : "mark.ts", fill("mark.tmpl", { ...base, today: today(), initial: o.label.trim()[0].toUpperCase().replace(/[<>&]/, "") })]);

  // The server half: an adapter for a direct connection, a settings check, a file import, and each capability's stub.
  const implemented = o.capabilities.filter((c) => contracts.implemented.has(c));
  const direct = o.connect === "oauth" || o.connect === "key";
  const parts: string[] = [];
  const imports: string[] = [];
  const stubs: string[] = [];
  if (direct) {
    imports.push('import { adapter } from "./adapter";');
    parts.push("adapter");
    const adapter = contracts.part("DirectAdapter", "", o.connect === "oauth" ? ["authorizationUrl", "exchangeCode"] : []);
    files.push([
      "adapter.ts",
      fill("adapter.tmpl", {
        ...base,
        how: o.connect === "oauth" ? "with OAuth, through the owner's own client," : "with the owner's API key",
        host: o.hosts[0],
        example: o.connect === "oauth" ? "monzo" : "raindrop",
        adapter: adapter
          .replace(/handles: \(_connector\) => [^\n]*/, "handles: (connector) => connector.provider === manifest.id,")
          .replace(/tools: \(_connector\) => [^\n]*/, "// The tools the account offers Ask and the Life log.\n  tools: (_connector) => [],"),
        todo: usesTodo(adapter) ? TODO_LINE : "",
      }).replace('import manifest from "./manifest";\n', 'import manifest from "./manifest";\n\nfunction notBuilt(what: string): never {\n  throw new Error(`${manifest.label}: ${what} isn\'t built yet`);\n}\n'),
    ]);
  }
  if (o.connect === "settings") {
    imports.push('import type { SettingsServer } from "#netlify/lib/source-settings";');
    stubs.push(`/** Checks the key before it's kept: call ${o.label} with it once, and throw if it's refused. */\nconst settings: SettingsServer = {\n  check: async (_next, _changed) => notBuilt("settings.check"),\n};`);
    parts.push("settings");
  }
  if (o.connect === "file") {
    imports.push('import type { ImportServer } from "#netlify/lib/days/importer";', 'import { importer as fileImporter } from "./importer";');
    stubs.push("const importer: ImportServer = { importer: fileImporter };");
    parts.push("importer");
    files.push(["importer.ts", fill("importer.tmpl", { ...base, importer: contracts.part("Importer", "") })]);
    files.push(["sheet.ts", fill("sheet.tmpl", base)]);
  }
  if (implemented.length) {
    imports.push('import type { CapabilityImplementations } from "#netlify/lib/sources";');
    for (const file of new Set(implemented.map((c) => contracts.implemented.get(c)!))) imports.push(`import type {} from "${hashFor(join(ROOT, file)) ?? `#${file.replace(/\.ts$/, "")}`}";`);
    for (const c of implemented) {
      let stub = contracts.capability(c, "", o.connect === "file" ? ["importer"] : ["recent"]);
      if (o.connect === "file") stub = stub.replace(/importer: \{[^]*?\n {2}\},/, "importer,");
      stubs.push(`export const ${camel(c)}: CapabilityImplementations[${JSON.stringify(c)}] = ${stub};`);
    }
    parts.push(`capabilities: { ${implemented.map((c) => (camel(c) === c ? c : `${JSON.stringify(c)}: ${camel(c)}`)).join(", ")} }`);
  }
  const hasServer = parts.length > 0;
  if (hasServer) {
    const body = stubs.join("\n\n");
    files.push([
      "server.ts",
      fill("server.tmpl", { ...base, imports: imports.join("\n"), todo: usesTodo(body) ? TODO_LINE : "", stubs: body ? `\n${body}` : "", server: `{ ${parts.join(", ")} }` }).replace(/\n{3,}/g, "\n\n"),
    ]);
  }

  // The test: each capability's contract kit, with the fixtures it takes left for the contributor.
  const testImports = new Set<string>();
  const calls: string[] = [];
  const names = new Set<string>();
  for (const c of o.capabilities) {
    const kit = KITS[c];
    if (!kit) continue;
    const args = contracts.fixtures(c, { label: o.label, implementation: camel(c) }, "");
    if (!args) continue;
    testImports.add(`import { ${kit.fn} } from "#lib/capabilities/${kit.file}.test-kit";`);
    for (const n of [camel(c), "server", "manifest"]) if (new RegExp(`\\b${n}\\b`).test(args)) names.add(n);
    const async = c === "plays";
    calls.push(async ? `test(${JSON.stringify(`${o.label}: ${c}`)}, async () => {\n  await ${kit.fn}(${args});\n});` : `${kit.fn}(${args});`);
  }
  if (o.connect === "file") {
    testImports.add('import { importerContract } from "#lib/capabilities/importer.test-kit";');
    testImports.add('import { importer } from "./importer";');
    names.add("manifest");
    calls.push(
      `test(${JSON.stringify(`${o.label}: its export, read under the contracts`)}, async () => {\n  // A made-up export, in the shape ${label} writes it.\n  await importerContract({ manifest, importer, files: [{ name: "export.csv", text: "" }] });\n});`,
    );
  }
  const untested = o.capabilities.filter((c) => !KITS[c] && contracts.implemented.has(c));
  for (const c of untested) calls.push(`test.todo(${JSON.stringify(`${o.label}: ${c} has no contract kit yet; test it on made-up answers`)});`);
  if (direct) {
    names.add("manifest");
    testImports.add('import { adapter } from "./adapter";');
    calls.push(`test(${JSON.stringify(`${o.label}: the adapter takes its own accounts`)}, () => {\n  assert.equal(adapter.handles({ provider: manifest.id, auth_type: manifest.auth, oauth: {} }), true);\n});`);
  }
  if (!calls.length) calls.push(`test.todo(${JSON.stringify(`${o.label}: test what it gives, on made-up answers`)});`);
  const needsTest = calls.some((c) => /^test(\.todo)?\(/m.test(c));
  const local = (i: string) => i.includes('"./');
  const head = [
    ...(needsTest ? ['import { test } from "node:test";'] : []),
    ...(calls.some((c) => c.includes("assert.")) ? ['import assert from "node:assert/strict";'] : []),
    ...[...testImports].filter((i) => !local(i)).sort(),
    ...(names.has("manifest") || calls.some((c) => /\bmanifest\b/.test(c)) ? ['import manifest from "./manifest";'] : []),
    ...[...testImports].filter(local).sort(),
  ];
  const fromServer = [...names].filter((n) => n !== "manifest" && n !== "server");
  if (names.has("server") || fromServer.length) head.push(`import ${[names.has("server") ? "server" : "", fromServer.length ? `{ ${fromServer.join(", ")} }` : ""].filter(Boolean).join(", ")} from "./server";`);
  const body = calls.join("\n\n");
  files.push([`${o.id}.test.ts`, fill("test.tmpl", { ...base, imports: head.join("\n"), todo: usesTodo(body) ? TODO_LINE : "", calls: body }).replace(/\n{3,}/g, "\n\n")]);
  return files;
}

/** Flags as given: --name value, or --name=value. */
export function parseFlags(argv: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) continue;
    if (m[2] !== undefined) out[m[1]] = m[2];
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) out[m[1]] = argv[++i];
    else out[m[1]] = "";
  }
  return out;
}

const list = (s: string | undefined) => (s ?? "").split(/[\s,]+/).filter(Boolean);

export function fromFlags(f: Record<string, string>): Partial<NewSource> {
  const regions = f.regions?.trim();
  return {
    id: f.id?.trim(),
    label: f.label?.trim(),
    tagline: f.tagline?.trim(),
    category: f.category?.trim() as ConnectorCategory | undefined,
    regions: regions === undefined ? undefined : regions === "*" ? "*" : list(regions).map((r) => r.toUpperCase()),
    connect: f.connect?.trim() as Connect | undefined,
    capabilities: list(f.capabilities) as CapabilityId[],
    hosts: list(f.host ?? f.hosts).map((h) => h.toLowerCase()),
    url: f.url?.trim(),
  };
}

async function ask(o: Partial<NewSource>, flags: Record<string, string>): Promise<Partial<NewSource>> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const q = async (text: string, fallback = "") => (await rl.question(fallback ? `${text} (${fallback}) ` : `${text} `)).trim() || fallback;
  try {
    const id = o.id || (await q("Id, for the folder (lowercase, hyphens):"));
    const label = o.label || (await q("Name, as people know it:"));
    const category = o.category || ((await q(`Category, one of ${CONNECTOR_CATEGORIES.map((c) => c.id).join(", ")}:`, "other")) as ConnectorCategory);
    const regions = flags.regions !== undefined ? o.regions : fromFlags({ regions: await q('Where it\'s useful: "*" or country codes:', "*") }).regions;
    const connect = o.connect || ((await q(`How Athena reaches it, one of ${CONNECTS.join(", ")}:`)) as Connect);
    const capabilities = flags.capabilities !== undefined ? o.capabilities : (list(await q("What it gives, as capabilities (comma-separated, from lib/sources/types.ts):")) as CapabilityId[]);
    const hosts = o.hosts?.length || connect === "mcp" || connect === "file" ? o.hosts : list(await q("The host it calls, like api.example.com:")).map((h) => h.toLowerCase());
    const url = o.url || (connect === "mcp" ? await q("The MCP server's address:") : undefined);
    const tagline = o.tagline || (await q("One line on what it gives:", `What you keep in ${label}`));
    return { id, label, tagline, category, regions, connect, capabilities, hosts, url };
  } finally {
    rl.close();
  }
}

if (import.meta.main ?? process.argv[1]?.endsWith("new-source.ts")) {
  const flags = parseFlags(process.argv.slice(2));
  if ("help" in flags) {
    console.log(
      [
        "npm run new:source -- [flags]   Asks for anything left out.",
        "",
        "  --id            the folder and storage key: lowercase letters and hyphens",
        "  --label         the service's name, as people know it",
        "  --tagline       one line on what it gives",
        `  --category      ${CONNECTOR_CATEGORIES.map((c) => c.id).join(", ")}`,
        '  --regions       "*" for anywhere, or country codes: GB,IE',
        `  --connect       ${CONNECTS.join(", ")}`,
        "  --capabilities  what it gives, comma-separated (lib/sources/types.ts CAPABILITY_IDS)",
        "  --host          the hosts Athena calls, comma-separated (not for mcp or file)",
        "  --url           the MCP server's address (mcp only)",
        "  --yes           don't ask: fail on anything missing",
      ].join("\n"),
    );
    process.exit(0);
  }
  let o = fromFlags(flags);
  const { SOURCE_MANIFESTS } = await import("../sources/index");
  const taken = new Set([...SOURCE_MANIFESTS.map((m) => m.id)]);
  if (process.stdin.isTTY && !("yes" in flags)) o = await ask(o, flags);
  o.tagline ||= `What you keep in ${o.label}`;
  if (o.id && existsSync(join(ROOT, "sources", o.id))) taken.add(o.id);
  const wrong = problems(o, taken);
  if (wrong.length) {
    console.error(`Can't start that source yet:\n${wrong.map((w) => `  ${w}`).join("\n")}`);
    process.exit(1);
  }
  const source = o as NewSource;
  const contracts = loadContracts(ROOT);
  const dir = join(ROOT, "sources", source.id);
  mkdirSync(dir, { recursive: true });
  const files = render(source, contracts, SOURCE_MANIFESTS);
  for (const [name, text] of files) writeFileSync(join(dir, name), text);
  execFileSync(process.execPath, ["--import", "tsx", join(ROOT, "scripts/sources-index.ts")], { cwd: ROOT, stdio: "inherit" });
  console.log(
    [
      `Started sources/${source.id}/: ${files.map(([n]) => n).join(", ")}.`,
      "",
      "Next:",
      "  npm run typecheck        what each stub in server.ts takes",
      `  npx tsx --test sources/${source.id}/${source.id}.test.ts`,
      "                           the contract kits, once the TODO fixtures are filled in",
      "  npm test                 the registry, and that every host the code calls is in the manifest's hosts",
      "  npm run sources:golden   once its adapter and tools are right, to record them",
      "",
      "Keep everything about it in its folder. Draw its mark from the service's own site.",
    ].join("\n"),
  );
}
