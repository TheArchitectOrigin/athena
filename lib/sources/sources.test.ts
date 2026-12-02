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
  ["app/src/components/amazon-import.ts", "amazon", "its file import sheet posts this format"],
  ["app/src/components/ask-answer.ts", "reddit", "Ask's topic words for questions about posts"],
  ["app/src/components/backfill-import.ts", "bearable", "a file format with its own import sheet spec (BackfillFormat)"],
  ["app/src/components/backfill-import.ts", "daylio", "a file format with its own import sheet spec (BackfillFormat)"],
  ["app/src/components/backfill-import.ts", "overcast", "a file format with its own import sheet spec (BackfillFormat)"],
  ["app/src/components/backfill-import.ts", "tfl", "a file format with its own import sheet spec (BackfillFormat)"],
  ["app/src/components/backfill-marks.ts", "amazon", "a file format with its own import sheet (FileImportFormat)"],
  ["app/src/components/backfill-marks.ts", "iplayer", "a file format with its own import sheet (FileImportFormat)"],
  ["app/src/components/brand-logo.ts", "google-calendar", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-logo.ts", "home-connect", "p4hm's manifest has no app.noMark yet (NO_MARK_YET)"],
  ["app/src/components/brand-logo.ts", "octopus", "p4hm's manifest has no app.noMark yet (NO_MARK_YET)"],
  ["app/src/components/brand-marks/apple.ts", "icloud-calendar", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/apple.ts", "icloud-contacts", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/documents.ts", "google-docs", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/live-travel.ts", "google-routes", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/live-travel.ts", "national-rail", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/microsoft.ts", "outlook-calendar", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/microsoft.ts", "outlook-mail", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/brand-marks/reading-social.ts", "readwise-reader", "a drawn mark, keyed by id: marks stay app-side so their SVGs aren't in server bundles"],
  ["app/src/components/connector-settings.ts", "gmail", "sample mode's email-rules account"],
  ["app/src/components/download-import.ts", "iplayer", "the download-file sheets' formats"],
  ["app/src/components/draft-settings.ts", "slack", "Slack is a draft channel (DraftChannel)"],
  ["app/src/components/draft-sheet.ts", "gmail", "sample mode's mail accounts, and a draft saved with no provider (Gmail's, from before it was recorded)"],
  ["app/src/components/draft-sheet.ts", "outlook-mail", "sample mode's second mail account"],
  ["app/src/components/draft-sheet.ts", "slack", "Slack is a draft channel (DraftChannel), not only a source"],
  ["app/src/components/iplayer-import.ts", "iplayer", "its file import sheet posts this format"],
  ["app/src/components/notion-write.ts", "notion", "Notion's own \"Let Athena create pages\" panel"],
  ["app/src/components/person-memory.ts", "slack", "Slack is a person identity kind (@handle)"],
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
  ["app/src/editor/link-render.ts", "apple-music", "an embed's button and colour, beside other embed providers"],
  ["app/src/lib/collection-words.ts", "todoist", "habits are read only with a token; signed in, it's Todoist's MCP"],
  ["app/src/types.ts", "slack", "Slack is an identity kind and a draft channel"],
  ["app/src/views/ask.ts", "google-docs", "sample mode's drafts and send-to cards"],
  ["app/src/views/ask.ts", "notion", "sample mode's drafts and send-to cards"],
  ["app/src/views/ask.ts", "slack", "sample mode's drafts and send-to cards"],
  ["app/src/views/connect.ts", "amazon", "opens the format's own import sheet"],
  ["app/src/views/connect.ts", "iplayer", "opens the format's own import sheet"],
  ["app/src/views/habits.ts", "todoist", "Todoist logs only done days, so no \"of N\" (HabitsMeta can't say so yet)"],
  ["app/src/views/health.ts", "polar", "recovery scales differ by service"],
  ["app/src/views/health.ts", "strava", "workouts always merge Strava's, and the line names it"],
  ["app/src/views/health.ts", "whoop", "recovery scales differ by service"],
  ["app/src/views/money.ts", "dropbox", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "github", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "letterboxd", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "netflix", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "notion", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "oura", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "plex", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "readwise", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "spotify", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "strava", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "todoist", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "whoop", "p4hm's money and home code, left for its follow-up"],
  ["app/src/views/money.ts", "youtube", "p4hm's money and home code, left for its follow-up"],
  ["lib/art.ts", "letterboxd", "an art lookup kind (ArtHint): the service's public cover or poster, not an account"],
  ["lib/art.ts", "spotify", "an art lookup kind (ArtHint): the service's public cover or poster, not an account"],
  ["lib/art.ts", "steam", "an art lookup kind (ArtHint): the service's public cover or poster, not an account"],
  ["lib/art.ts", "youtube", "an art lookup kind (ArtHint): the service's public cover or poster, not an account"],
  ["lib/assistant.ts", "slack", "the label for a Slack-channel draft"],
  ["lib/carriers.ts", "amazon", "Amazon as a parcel carrier, not the order import"],
  ["lib/data-box.ts", "slack", "the Slack identity's blind-index purpose, stored"],
  ["lib/day-imports.ts", "iplayer", "the iPlayer download's Day entries source (IPLAYER_SOURCE)"],
  ["lib/draft-prefs.ts", "slack", "Slack's place in the draft channel order"],
  ["lib/drafts.ts", "gmail", "a draft saved before its provider was recorded is Gmail's"],
  ["lib/drafts.ts", "slack", "Slack is a draft channel and identity kind (MessageChannel, SlackPort)"],
  ["lib/embeds.ts", "apple-music", "an embed provider (beside Vimeo and Loom), not an account"],
  ["lib/embeds.ts", "spotify", "an embed provider (beside Vimeo and Loom), not an account"],
  ["lib/embeds.ts", "youtube", "an embed provider (beside Vimeo and Loom), not an account"],
  ["lib/flow-draft.ts", "gmail", "an example account in the flow-drafting prompt"],
  ["lib/house-data.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["lib/house-data.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["lib/house-data.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["lib/iplayer-export.ts", "iplayer", "the iPlayer download's entries name their source"],
  ["lib/memory.ts", "slack", "Slack is a person identity kind, stored in identities.kind and its blind indexes"],
  ["lib/money.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["lib/money.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["lib/money.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["lib/music-genre-store.ts", "spotify", "the same stored value, as a type"],
  ["lib/places-visits.ts", "swarm", "the check-in rows in sealed location storage are named for Swarm, and the merge reads its check-in shape"],
  ["lib/playlists.ts", "spotify", "a value stored on playlist rows"],
  ["lib/presets/life.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["lib/presets/life.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["lib/presets/life.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["lib/recurring.ts", "netflix", "p4hm's money and home code, left for its follow-up"],
  ["lib/recurring.ts", "spotify", "p4hm's money and home code, left for its follow-up"],
  ["lib/shared-scope-db.ts", "slack", "the Slack accounts the SlackPort scope reads"],
  ["lib/skill-fetch.ts", "github", "a skill link to a GitHub repository, not an account"],
  ["lib/steps.ts", "slack", "the step line for writing a Slack message"],
  ["lib/taste.ts", "iplayer", "iPlayer's programmes aren't films"],
  ["lib/taste.ts", "spotify", "Music's saved songs and albums are Spotify's own entry notes"],
  ["lib/taste.ts", "youtube", "TASTE_AREAS' public area name, part of the taste profile's API"],
  ["lib/team-share-store.ts", "slack", "the Slack identity kind in a query on identities.kind"],
  ["lib/team-share.ts", "github", "a shared folder link to a GitHub repository, not an account"],
  ["lib/trip-text.ts", "amazon", "a merchant's name in a receipt"],
  ["lib/writing-style.ts", "slack", "Slack is a message channel with its own writing style"],
  ["netlify/functions/api.ts", "slack", "the Slack identity in the people lookup's query"],
  ["netlify/functions/mcp.ts", "slack", "the Slack identity kind in the MCP tool's enum"],
  ["netlify/lib/connectors/answer-sources.ts", "home-connect", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/homeconnect-direct.ts", "home-connect", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/mcp-client.ts", "notion", "the writes session's file, left alone"],
  ["netlify/lib/connectors/money-sync.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/money-sync.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/money-sync.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/monzo-direct.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/octopus-direct.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/routes.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/connectors/starling-direct.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/days/amazon-import.ts", "amazon", "Amazon's order import writes its own entries"],
  ["netlify/lib/home/appliance-sync.ts", "home-connect", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/home/home-accounts.ts", "home-connect", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/home/home-accounts.ts", "monzo", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/home/home-accounts.ts", "octopus", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/home/home-accounts.ts", "starling", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/home/home-run.ts", "home-connect", "p4hm's money and home code, left for its follow-up"],
  ["netlify/lib/music-genres.ts", "spotify", "where a genre came from, stored in Music's genre cache"],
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
