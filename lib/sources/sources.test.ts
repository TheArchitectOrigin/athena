// The source registry (sources/): generated lists up to date, manifests that fit storage and the directory, the
// app kept away from server code, no source reaching into another's folder, and provider ids named outside sources/
// only where ALLOWED says why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { sourceFolders, renderIndex, renderServer } from "../../scripts/sources-index";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { CAPABILITY_IDS, STORAGE_KEY, storageKeyOf } from "./types";

const ROOT = join(import.meta.dirname, "..", "..");

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

test("sources/index.ts and sources/server.ts match the folders (npm run sources:index)", () => {
  const folders = sourceFolders();
  assert.equal(readFileSync(join(ROOT, "sources/index.ts"), "utf8"), renderIndex(folders));
  assert.equal(readFileSync(join(ROOT, "sources/server.ts"), "utf8"), renderServer(folders));
});

test("every manifest fits storage, the directory and its own connections", () => {
  const ids = new Set<string>();
  for (const m of SOURCE_MANIFESTS) {
    assert.ok(!ids.has(m.id), `${m.id}: one manifest per id`);
    ids.add(m.id);
    assert.match(storageKeyOf(m.id), STORAGE_KEY, `${m.id}: its storage key must fit ^[a-z_]{2,30}$`);
    assert.ok(m.connections.length, `${m.id}: at least one connection`);
    // A file connection that needs no account (TfL's journey history beside its key) isn't a way to sign in.
    const fileOnly = (c: (typeof m.connections)[number]) => c.via === "import" && m.importer?.attach !== "account" && m.connections.some((x) => x.via !== "import");
    const auths = new Set(m.connections.filter((c) => !fileOnly(c)).map((c) => c.auth));
    assert.deepEqual([...auths].sort(), [...new Set([m.auth, ...(m.altAuth ?? [])])].sort(), `${m.id}: connections cover auth and altAuth`);
    const declared = new Set(Object.keys(m.capabilities));
    for (const c of m.connections)
      for (const cap of c.provides) {
        assert.ok((CAPABILITY_IDS as readonly string[]).includes(cap), `${m.id}: unknown capability ${cap}`);
        assert.ok(declared.has(cap), `${m.id}: ${c.id} provides ${cap}, so capabilities lists it`);
      }
    for (const cap of declared) assert.ok(m.connections.some((c) => (c.provides as string[]).includes(cap)), `${m.id}: no connection provides ${cap}`);
    assert.ok(m.regions === "*" || (Array.isArray(m.regions) && m.regions.every((r) => /^[A-Z]{2}$/.test(r))), `${m.id}: regions is "*" or country codes`);
    if (m.connections.some((c) => c.via === "direct")) assert.ok(m.hosts.length, `${m.id}: a direct source lists the hosts it calls`);
  }
});

test("every import has a file connection, a card or an account, and one format", () => {
  const formats = new Set<string>();
  for (const m of SOURCE_MANIFESTS) {
    const files = m.connections.filter((c) => c.via === "import");
    if (m.account === false) {
      assert.ok(m.importer?.card, `${m.id}: a file format with no account has a card in "Add an account"`);
      assert.ok(files.length === m.connections.length, `${m.id}: a file format with no account has only file connections`);
    }
    if (!m.importer) {
      assert.equal(files.length, 0, `${m.id}: a file connection needs an importer`);
      continue;
    }
    assert.ok(files.length, `${m.id}: an importer needs a file connection`);
    assert.ok(!formats.has(m.importer.format), `${m.id}: format ${m.importer.format} is taken`);
    formats.add(m.importer.format);
    assert.match(m.importer.format, /^[a-z][a-z_]{1,29}$/, `${m.id}: the format is part of a settings key`);
    assert.ok(m.importer.accepts.ext.length, `${m.id}: says which files it takes`);
    assert.ok(!!m.importer.card !== (m.importer.attach === "account"), `${m.id}: an import has a card, or runs from its account, not both`);
    assert.ok(existsSync(join(ROOT, "sources", m.id, "importer.ts")), `${m.id}: sources/${m.id}/importer.ts`);
  }
});

test("the app never imports a source's server code, and manifests import nothing from the server", () => {
  for (const f of files(join(ROOT, "app/src"))) {
    const text = readFileSync(f, "utf8");
    assert.doesNotMatch(text, /from\s+["'][^"']*sources\/(?:[^"'/]+\/)?server["']/, `${relative(ROOT, f)} imports server code`);
  }
  for (const f of files(join(ROOT, "sources")).filter((p) => /\/(manifest|importer)\.ts$/.test(p))) {
    const text = readFileSync(f, "utf8");
    assert.doesNotMatch(text, /from\s+["'][^"']*netlify\//, `${relative(ROOT, f)} imports from netlify/`);
  }
});

test("no source imports another source's folder: what two share is in sources/_shared/", () => {
  const SOURCES = join(ROOT, "sources");
  for (const f of files(SOURCES)) {
    const r = relative(SOURCES, f);
    if (!r.includes("/")) continue; // index.ts and server.ts list every source
    const own = r.split("/")[0];
    for (const m of readFileSync(f, "utf8").matchAll(/(?:from\s+|import\()\s*["']([^"']+)["']/g)) {
      if (!m[1].startsWith(".")) continue;
      const to = relative(SOURCES, join(f, "..", m[1]));
      if (to.startsWith("..")) continue;
      const folder = to.split("/")[0];
      assert.ok(folder === own || folder === "_shared", `sources/${r} imports sources/${to}`);
    }
  }
});

/** Ids that are also everyday words ("make", "close"), so a literal of one is rarely the source. */
const WORDS = ["custom", "make", "box", "close", "front", "neon", "monday", "linear", "loop"];

/**
 * Provider ids written as string literals in product code outside sources/ (and the region packs): each one that
 * must stay, by file, with why. Everything else about a source belongs in sources/<id>/, read through the registry.
 * A move into sources/ takes its line out; a new line needs a reason no manifest field could carry.
 */
const ALLOWED: Array<[file: string, id: string, reason: string]> = [
];

test("provider ids named outside sources/ are only the ones ALLOWED lists", () => {
  const counted = SOURCE_MANIFESTS.map((m) => m.id).filter((id) => !WORDS.includes(id));
  const pattern = new RegExp(`["'\`](${counted.map((id) => id.replace(/[-]/g, "\\-")).join("|")})["'\`]`, "g");
  const found = new Set<string>();
  for (const dir of ["lib", "netlify", "app/src"])
    for (const f of files(join(ROOT, dir))) {
      const r = relative(ROOT, f);
      if (/\.test\.ts$|fixtures|\/sample-|sources-golden/.test(r)) continue;
      for (const m of readFileSync(f, "utf8").matchAll(pattern)) found.add(`${r} ${m[1]}`);
    }
  const allowed = new Set(ALLOWED.map(([f, id]) => `${f} ${id}`));
  assert.equal(allowed.size, ALLOWED.length, "one line per file and id");
  const extra = [...found].filter((k) => !allowed.has(k));
  assert.deepEqual(extra, [], "named outside sources/: move it into the source's folder or manifest, or add it to ALLOWED with why");
  const gone = [...allowed].filter((k) => !found.has(k));
  assert.deepEqual(gone, [], "no longer named there: take it out of ALLOWED");
});
