// The source registry (sources/): generated lists up to date, manifests that fit storage and the directory, the
// app kept away from server code, no source reaching into another's folder, and provider ids named outside sources/
// only where ALLOWED says why.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { liveSockets, renderCsp, sourceFolders, renderArt, renderIndex, renderMarks, renderPanels, renderServer, renderSheets } from "../../scripts/sources-index";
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

test("sources/index.ts, server.ts, marks.ts, sheets.ts, art.ts and panels.ts match the folders (npm run sources:index)", () => {
  const folders = sourceFolders();
  assert.equal(readFileSync(join(ROOT, "sources/index.ts"), "utf8"), renderIndex(folders));
  assert.equal(readFileSync(join(ROOT, "sources/server.ts"), "utf8"), renderServer(folders));
  assert.equal(readFileSync(join(ROOT, "sources/marks.ts"), "utf8"), renderMarks(folders));
  assert.equal(readFileSync(join(ROOT, "sources/sheets.ts"), "utf8"), renderSheets(folders));
  assert.equal(readFileSync(join(ROOT, "sources/art.ts"), "utf8"), renderArt(folders));
  assert.equal(readFileSync(join(ROOT, "sources/panels.ts"), "utf8"), renderPanels(folders));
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

test("every import has a file connection, a card or an account, and one format; a public source has neither", () => {
  const formats = new Set<string>();
  for (const m of SOURCE_MANIFESTS) {
    const files = m.connections.filter((c) => c.via === "import");
    // Set up on its page in Settings (a key) is like public here: no account to add, nothing signed in to.
    const open = m.connections.filter((c) => c.via === "public" || c.via === "settings");
    assert.ok(open.every((c) => c.auth === "none") && (!open.length || m.account === false), `${m.id}: a public connection signs in with nothing, and its source has no account`);
    if (m.account === false && open.length) {
      assert.equal(open.length, m.connections.length, `${m.id}: a public source has only public connections`);
      assert.ok(!m.importer, `${m.id}: a public source has no file import`);
    } else if (m.account === false) {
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
    if (m.importer.card) assert.ok(existsSync(join(ROOT, "sources", m.id, "sheet.ts")), `${m.id}: a card opens sources/${m.id}/sheet.ts`);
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

test("server code never imports a drawn mark, an import sheet or a settings panel: they're the app's", () => {
  const appOnly = /(?:from\s+|import\()\s*["'][^"']*sources\/(?:marks|sheets|panels|[^"'/]+\/(?:mark|file-mark|sheet|panel))["']/;
  for (const dir of ["lib", "netlify"])
    for (const f of files(join(ROOT, dir)).filter((p) => !p.endsWith(".test.ts"))) assert.doesNotMatch(readFileSync(f, "utf8"), appOnly, `${relative(ROOT, f)} imports app-only source code`);
  for (const f of files(join(ROOT, "sources")).filter((p) => !/\/(mark|file-mark|marks|sheet|sheets|panel|panels)\.ts$|\.test\.ts$/.test(p)))
    assert.doesNotMatch(readFileSync(f, "utf8"), /(?:from\s+|import\()\s*["']\.{1,2}\/(?:[^"']*\/)?(?:marks?|file-mark|sheets?|panels?)["']/, `${relative(ROOT, f)} imports app-only source code`);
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
const WORDS = ["custom", "make", "box", "close", "front", "neon", "monday", "linear", "loop", "general", "meta"];

/**
 * Provider ids written as string literals in product code outside sources/ (and the region packs): each one that
 * must stay, by file, with why. Everything else about a source belongs in sources/<id>/, read through the registry.
 * A move into sources/ takes its line out; a new line needs a reason no manifest field could carry.
 */
const ALLOWED: Array<[file: string, id: string, reason: string]> = [
  ["app/src/components/connector-settings.ts", "gmail", "sample mode's email-rules account"],
  ["app/src/components/draft-sheet.ts", "gmail", "sample mode's mail accounts, and a draft saved with no provider (Gmail's, from before it was recorded)"],
  ["app/src/components/draft-sheet.ts", "outlook-mail", "sample mode's second mail account"],
  ["app/src/db/documents.ts", "google-docs", "sample mode's pretend account"],
  ["app/src/db/documents.ts", "notion", "sample mode's pretend account"],
  ["app/src/db/health.ts", "oura", "sample mode's connected accounts"],
  ["app/src/db/health.ts", "strava", "sample mode's connected accounts"],
  ["app/src/db/health.ts", "withings", "sample mode's connected accounts"],
  ["app/src/db/item-accounts.ts", "gmail", "sample mode's accounts"],
  ["app/src/db/item-accounts.ts", "google-calendar", "sample mode's accounts"],
  ["app/src/db/scheduling.ts", "google-calendar", "sample mode's calendars"],
  ["app/src/db/scheduling.ts", "icloud-calendar", "sample mode's calendars"],
  ["app/src/editor/link-data.ts", "apple-music", "sample mode's link previews"],
  ["app/src/editor/link-data.ts", "spotify", "sample mode's link previews"],
  ["app/src/editor/link-data.ts", "youtube", "sample mode's link previews"],
  ["app/src/views/ask.ts", "google-docs", "sample mode's drafts and send-to cards"],
  ["app/src/views/ask.ts", "notion", "sample mode's drafts and send-to cards"],
  ["app/src/views/money.ts", "dropbox", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "github", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "letterboxd", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "netflix", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "notion", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "octopus", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "oura", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "plex", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "readwise", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "spotify", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "strava", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "todoist", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "whoop", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["app/src/views/money.ts", "youtube", "a merchant's name matched to a drawn mark for a regular payment, not an account"],
  ["lib/drafts.ts", "gmail", "a draft saved before its provider was recorded is Gmail's"],
  ["lib/flow-draft.ts", "gmail", "an example account in the flow-drafting prompt"],
  ["lib/places-visits.ts", "swarm", "the check-in rows in sealed location storage are named for Swarm, and the merge reads its check-in shape"],
  ["lib/recurring.ts", "netflix", "merchant names in an example of the merchant key, not accounts"],
  ["lib/recurring.ts", "spotify", "merchant names in an example of the merchant key, not accounts"],
  ["lib/skill-fetch.ts", "github", "a skill link to a GitHub repository, not an account"],
  ["lib/taste.ts", "iplayer", "iPlayer's programmes aren't films"],
  ["lib/taste.ts", "spotify", "Music's saved songs and albums are Spotify's own entry notes"],
  ["lib/taste.ts", "youtube", "TASTE_AREAS' public area name, part of the taste profile's API"],
  ["lib/team-share.ts", "github", "a shared folder link to a GitHub repository, not an account"],
  ["lib/trip-text.ts", "amazon", "a merchant's name in a receipt"],
  ["netlify/lib/connectors/routes.ts", "octopus", "Octopus's address carries its account number beside the meters: changing the number alone keeps the history"],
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

test("the CSP's connect-src is 'self', blob: and the sockets the app opens itself, from the manifests", () => {
  const live = { hosts: ["stt.example.com"], capabilities: { "voice.listen": { model: "Example", live: true as const } } };
  const quiet = { hosts: ["api.example.com"], capabilities: { "voice.listen": { model: "Example" }, "map.tiles": { about: "Example" } } };
  assert.deepEqual(liveSockets([live, quiet, live]), ["wss://stt.example.com"], "only a live source's hosts, once each");
  const toml = 'Content-Security-Policy = "default-src \'self\'; connect-src \'self\' blob: wss://old.example.com; frame-src \'self\'"';
  assert.match(renderCsp(toml, [], ["wss://stt.example.com"]), /connect-src 'self' blob: wss:\/\/stt\.example\.com;/);
  assert.match(renderCsp(toml, []), /wss:\/\/old\.example\.com/, "left alone when no sockets are given");
  for (const s of liveSockets(SOURCE_MANIFESTS)) assert.match(s, /^wss:\/\/[a-z0-9.-]+$/);
});

