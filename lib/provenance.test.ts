// Provenance (lib/provenance.ts): the helpers, and the guard that keeps the schema and the store layer to
// PROVENANCE_TABLES. Every listed table has source_id, connector_id and via in db/schema.sql and in migration 0109;
// each listed store function takes a provenance and writes the three columns; every INSERT into a listed table
// anywhere in lib/, netlify/ or sources/ writes them. A table that looks like it holds what a source wrote must be
// listed, or exempt below with the reason:
//  - it has a `source`, `provider`, `source_id` or `connector_id` column, or
//  - code in sources/ or netlify/lib/connectors/ (the sync and import writers) inserts into it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  PROVENANCE_TABLES,
  VIA,
  checkProvenance,
  isProvenance,
  provenanceFill,
  provenanceFromConnector,
  provenanceFromManifest,
  provenanceProblem,
  provenanceValues,
} from "./provenance";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const LISTED = new Set(PROVENANCE_TABLES.map((t) => t.table));
const COLUMNS = ["source_id", "connector_id", "via"];

/** Tables that look like source data but aren't, and why. */
const EXEMPT: Record<string, string> = {
  edges: "source_id is the edge's from-record, not a source",
  goal_progress: "source is 'seed' or 'change': how a goal's figure moved",
  connectors: "the accounts themselves",
  mail_skips: "counts per account, removed with it",
  collections: "a recipe's settings, not data",
  calendar_creates: "Athena's own note of events it added to an account; connector_id is that account",
  ask_plans: "source is which part of Ask made the plan",
  ask_activity: "Ask's own log; source is which part of Ask acted",
  ai_usage: "provider is the AI service a call was billed to: a cost log",
  settings: "configuration, a source's own settings included",
  days: "the day's line: written by Athena or the owner; its entries carry provenance",
  places: "the owner's Library; a visit's day row carries provenance",
  place_geo: "a cache of where a place is",
};

// ---------- the helpers ----------

test("via is one of the nine ways in", () => {
  assert.deepEqual([...VIA], ["sync", "import", "email", "ask", "flow", "recipe", "manual", "extension", "share"]);
  assert.equal(provenanceProblem({ via: "sync" }), null);
  assert.match(provenanceProblem({ via: "fax" }) ?? "", /via must be one of/);
  assert.match(provenanceProblem(null) ?? "", /must be an object/);
});

test("a source_id is a storage key and a connector_id an account's id", () => {
  assert.ok(isProvenance({ source_id: "google_calendar", connector_id: "8f7e6d5c-4b3a-4291-8f7e-6d5c4b3a2910", via: "sync" }));
  assert.ok(isProvenance({ source_id: null, connector_id: null, via: "manual" }));
  assert.match(provenanceProblem({ source_id: "google-calendar", via: "sync" }) ?? "", /storage key/);
  assert.match(provenanceProblem({ source_id: "X", via: "sync" }) ?? "", /storage key/);
  assert.match(provenanceProblem({ connector_id: "not-an-id", via: "sync" }) ?? "", /account's id/);
  assert.throws(() => checkProvenance({ via: "nope" }), /Bad provenance/);
});

test("from a manifest: its storage key, and the account when there is one", () => {
  assert.deepEqual(provenanceFromManifest({ id: "dvsa-mot" }, "sync"), { source_id: "dvsa_mot", connector_id: null, via: "sync" });
  const account = { id: "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9" };
  assert.deepEqual(provenanceFromManifest({ id: "apple-health" }, "import", account), { source_id: "apple_health", connector_id: account.id, via: "import" });
});

test("from a connector row: its provider's key; a custom server has none", () => {
  const id = "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9";
  assert.deepEqual(provenanceFromConnector({ id, provider: "google-calendar" }), { source_id: "google_calendar", connector_id: id, via: "sync" });
  assert.deepEqual(provenanceFromConnector({ id, provider: "custom" }, "flow"), { source_id: null, connector_id: id, via: "flow" });
});

test("the column values, in order; none is three nulls", () => {
  assert.deepEqual(provenanceValues(undefined), [null, null, null]);
  assert.deepEqual(provenanceValues(null), [null, null, null]);
  assert.deepEqual(provenanceValues({ via: "email" }), [null, null, "email"]);
  assert.deepEqual(provenanceValues({ source_id: "gmail", via: "email" }), ["gmail", null, "email"]);
  assert.throws(() => provenanceValues({ source_id: "Gmail", via: "email" }), /Bad provenance/);
  assert.equal(provenanceFill("t"), "source_id = COALESCE(t.source_id, EXCLUDED.source_id), connector_id = COALESCE(t.connector_id, EXCLUDED.connector_id), via = COALESCE(t.via, EXCLUDED.via)");
});

// ---------- the schema ----------

/** Every table's columns in db/schema.sql: its CREATE TABLE and any ALTER TABLE … ADD COLUMN after. */
function schemaColumns(sql: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (t: string, c: string) => (out.get(t) ?? out.set(t, new Set()).get(t)!).add(c);
  for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+) \(\n([\s\S]*?)\n\);/g)) {
    out.set(m[1], out.get(m[1]) ?? new Set());
    for (const line of m[2].split("\n")) {
      const col = /^\s+([a-z_]+)\s+[A-Z]/.exec(line.replace(/--.*$/, ""));
      if (col && !["CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN"].includes(col[1].toUpperCase())) add(m[1], col[1]);
    }
  }
  for (const m of sql.matchAll(/ALTER TABLE (\w+)\s+([\s\S]*?);/g)) for (const c of m[2].matchAll(/ADD COLUMN (?:IF NOT EXISTS )?(\w+)/g)) add(m[1], c[1]);
  return out;
}

const schema = schemaColumns(read("db/schema.sql"));

test("every listed table has the three columns in db/schema.sql", () => {
  for (const t of LISTED) {
    const cols = schema.get(t);
    assert.ok(cols, `${t} is in db/schema.sql`);
    for (const c of COLUMNS) assert.ok(cols.has(c), `${t}.${c} is in db/schema.sql`);
  }
});

test("migration 0109 adds them to every listed table", () => {
  const sql = read("netlify/database/migrations/0109_provenance/migration.sql");
  const array = /FOREACH t IN ARRAY ARRAY\[([\s\S]*?)\]/.exec(sql)?.[1] ?? "";
  const tables = new Set([...array.matchAll(/'(\w+)'/g)].map((m) => m[1]));
  assert.deepEqual([...tables].sort(), [...LISTED].sort());
});

// ---------- the store layer ----------

/** A top-level function's text, from its declaration to its closing brace at the start of a line. */
function functionText(src: string, name: string): string | null {
  const start = new RegExp(`^(?:export )?(?:async )?function ${name}\\b`, "m").exec(src);
  if (!start) return null;
  const end = src.indexOf("\n}\n", start.index);
  return src.slice(start.index, end < 0 ? undefined : end + 2);
}

/** Each INSERT's table and column list. */
const inserts = (src: string) => [...src.matchAll(/INSERT INTO (\w+)\s*\(([^)]*)\)/g)].map((m) => ({ table: m[1], columns: m[2].split(",").map((c) => c.trim()) }));

test("each listed store function takes a provenance and writes the three columns", () => {
  for (const { table, store } of PROVENANCE_TABLES) {
    for (const { file, fns } of store) {
      const src = read(file);
      for (const fn of fns) {
        const text = functionText(src, fn);
        assert.ok(text, `${file} has ${fn}`);
        assert.match(text, /provenance/i, `${file} ${fn} takes a provenance`);
        const mine = inserts(text).filter((i) => i.table === table);
        assert.ok(mine.length, `${file} ${fn} inserts into ${table}`);
        for (const i of mine) for (const c of COLUMNS) assert.ok(i.columns.includes(c) || (table === "document_exports" && c === "connector_id"), `${file} ${fn}: INSERT INTO ${table} writes ${c}`);
      }
    }
  }
});

/** Non-test TypeScript under a folder. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir))) {
    const p = join(dir, name);
    if (name === "node_modules") continue;
    if (statSync(join(root, p)).isDirectory()) out.push(...sourceFiles(p));
    else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

const CODE = ["lib", "netlify", "sources"].flatMap(sourceFiles);

test("every INSERT into a listed table writes the three columns", () => {
  for (const file of CODE) {
    for (const i of inserts(read(file))) {
      if (!LISTED.has(i.table)) continue;
      for (const c of COLUMNS) {
        if (i.table === "document_exports" && c === "connector_id") assert.ok(i.columns.includes(c), `${relative(".", file)}: document_exports always names its account`);
        else assert.ok(i.columns.includes(c), `${file}: INSERT INTO ${i.table} writes ${c}; add a provenance to it (lib/provenance.ts)`);
      }
    }
  }
});

test("a table that holds what a source wrote is listed, or exempt with a reason", () => {
  const looksLikeSource = new Set<string>();
  for (const [t, cols] of schema) if (["source", "provider", "source_id", "connector_id"].some((c) => cols.has(c))) looksLikeSource.add(t);
  for (const file of CODE.filter((f) => f.startsWith("sources/") || f.startsWith("netlify/lib/connectors/"))) {
    for (const i of inserts(read(file))) looksLikeSource.add(i.table);
  }
  for (const t of looksLikeSource) {
    assert.ok(LISTED.has(t) || EXEMPT[t], `${t} looks like it holds what a source wrote: add it to PROVENANCE_TABLES (lib/provenance.ts) and migrate it, or exempt it in lib/provenance.test.ts with the reason`);
  }
  for (const t of Object.keys(EXEMPT)) assert.ok(!LISTED.has(t), `${t} is listed and exempt`);
});
