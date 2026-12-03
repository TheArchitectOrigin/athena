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
  ACCOUNT_TABLES,
  PROVENANCE_TABLES,
  VIA,
  checkProvenance,
  isProvenance,
  provenanceFill,
  provenanceFromConnector,
  provenanceFromManifest,
  provenanceOrParent,
  provenanceProblem,
  provenanceValues,
  sourceIdOf,
} from "./provenance";
import { provenanceIn, withVia } from "./provenance-scope";
import { saveReceipt, type ReceiptStore } from "./receipts-save";
import { UBER_EATS, UBER_RIDE } from "./receipts.fixtures";
import { importProvenance } from "../netlify/lib/days/importer";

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
        for (const i of mine) for (const c of COLUMNS) assert.ok(i.columns.includes(c) || (ACCOUNT_TABLES.includes(table) && c === "connector_id"), `${file} ${fn}: INSERT INTO ${table} writes ${c}`);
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
        if (ACCOUNT_TABLES.includes(i.table) && c === "connector_id") assert.ok(i.columns.includes(c), `${relative(".", file)}: ${i.table} always names its account`);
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

// ---------- the writers ----------

/** A call's text, from its name to its closing parenthesis. */
function callText(src: string, at: number): string {
  let depth = 0;
  let i = src.indexOf("(", at);
  for (; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && !--depth) break;
  }
  return src.slice(at, i + 1);
}

/** The store functions, and the wrappers the sync and import writers reach them through. */
const WRITERS = new Set([
  ...PROVENANCE_TABLES.flatMap((t) => t.store.flatMap((s) => s.fns)),
  "saveMoneyDays",
  "saveHomeDays",
  "saveCheckins",
  "saveReceipt",
  "importToDays",
  "importBooks",
  "importViewing",
  "importDays",
  "importOrders",
  "importMedia",
  "importFinished",
]);

test("every sync and import writer passes a provenance (a change by id keeps the row's own)", () => {
  const missing: string[] = [];
  for (const file of CODE.filter((f) => f.startsWith("sources/") || f.startsWith("netlify/lib/connectors/") || f.startsWith("netlify/lib/days/"))) {
    const src = read(file);
    for (const m of src.matchAll(/(?<![\w.])(?:await |return |\? |: |= |\(|\[)(\w+)\(/g)) {
      if (!WRITERS.has(m[1])) continue;
      const at = m.index! + m[0].length - m[1].length - 1;
      if (/function\s+$/.test(src.slice(Math.max(0, at - 12), at))) continue;
      const call = callText(src, at);
      if (/provenance/i.test(call) || /^\w+\(\s*\{\s*id[,:]/.test(call)) continue;
      missing.push(`${file}:${src.slice(0, at).split("\n").length}: ${call.replace(/\s+/g, " ").slice(0, 100)}`);
    }
  }
  assert.deepEqual(missing, [], "pass a provenance (lib/provenance.ts) from these writers");
});

test("a source id from a provider: its storage key; none for a custom server or a name that isn't one", () => {
  assert.equal(sourceIdOf("google-calendar"), "google_calendar");
  assert.equal(sourceIdOf("custom"), null);
  assert.equal(sourceIdOf("Not A Key"), null);
  assert.equal(sourceIdOf(undefined), null);
});

test("a derived row's VALUES: its own provenance, else its parent's", () => {
  const sql = provenanceOrParent(6, { table: "saved_items", id: "$9::uuid" });
  assert.equal(
    sql,
    "CASE WHEN $8::text IS NULL THEN (SELECT p.source_id FROM saved_items p WHERE p.id = $9::uuid) ELSE $6::text END, " +
      "CASE WHEN $8::text IS NULL THEN (SELECT p.connector_id FROM saved_items p WHERE p.id = $9::uuid) ELSE $7::uuid END, " +
      "COALESCE($8::text, (SELECT p.via FROM saved_items p WHERE p.id = $9::uuid))",
  );
});

test("the way in follows what's running: Ask's tools write ask, a flow around them flow, a form manual", async () => {
  assert.deepEqual(provenanceIn("manual"), { via: "manual" });
  assert.deepEqual(await withVia("ask", async () => provenanceIn("manual")), { via: "ask" });
  // The outermost holds: Ask's tools inside a flow's step write flow.
  assert.deepEqual(await withVia("flow", () => withVia("ask", async () => provenanceIn("ask"))), { via: "flow" });
  assert.deepEqual(provenanceIn("ask"), { via: "ask" });
});

test("an import: the source's, import, and the account only when it belongs to one", () => {
  const account = { id: "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9" };
  assert.deepEqual(importProvenance({ manifest: { id: "netflix" } as never }), { source_id: "netflix", connector_id: null, via: "import" });
  assert.deepEqual(importProvenance({ manifest: { id: "goodreads" } as never, account: account as never }), { source_id: "goodreads", connector_id: account.id, via: "import" });
});

test("an email receipt: the sender's source and the mailbox, by email; the day's sealed rows only the mailbox", async () => {
  process.env.ATHENA_DATA_KEY ??= "33".repeat(32);
  const mailbox = { source_id: null, connector_id: "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9", via: "email" as const };
  const seen: Record<string, unknown> = {};
  const store: ReceiptStore = {
    places: async () => [],
    writeEntries: async (_items, ctx) => {
      seen.entry = ctx.provenance;
      return { created: 1, updated: 0, unchanged: 0, skipped: 0, folded: 0, new_days: [], changed_days: [], outcomes: [] };
    },
    savePurchase: async (input) => {
      seen.purchase = input.provenance;
      return { action: "created", purchase: { id: "p1", status: input.status } as never };
    },
    readSealed: async () => null,
    writeSealed: async (row) => {
      seen[`sealed:${row.domain}`] = row.provenance;
    },
  };
  await saveReceipt(UBER_RIDE, { tz: "Europe/London", source: "email-digest-personal", sourceRef: "email-digest-personal:1", store, provenance: mailbox });
  assert.deepEqual(seen.entry, { ...mailbox, source_id: "uber" });
  assert.deepEqual(seen["sealed:finance"], mailbox);
  assert.deepEqual(seen["sealed:location"], mailbox);
  await saveReceipt(UBER_EATS, { tz: "Europe/London", source: "email-digest-personal", sourceRef: "email-digest-personal:2", store, provenance: mailbox });
  assert.deepEqual(seen.purchase, { ...mailbox, source_id: "uber" });
});

test("a recipe run: its one account's source; mail by email with no source; several accounts only how; Ask's item ask", async () => {
  const { AthenaWriter } = await import("../netlify/lib/connectors/runner");
  const cal = { id: "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9", provider: "google-calendar" };
  const mail = { id: "1c2d3e4f-5061-4728-93a4-b5c6d7e8f901", provider: "gmail" };
  const other = { id: "2d3e4f50-6172-4839-a4b5-c6d7e8f90112", provider: "linear" };
  const writer = (accounts: Array<{ id: string; provider: string }>, recipe = "custom") => {
    const w = new AthenaWriter({ source: "custom-work", recipe, label: "Work", lookahead_days: 0 } as never, "run", {} as never, new Date(), "Europe/London");
    w.accounts = accounts;
    return w;
  };
  assert.deepEqual(writer([cal]).provenanceFor({ externalId: "e1" }), { source_id: "google_calendar", connector_id: cal.id, via: "recipe" });
  assert.deepEqual(writer([mail], "email-digest").provenanceFor({ externalId: "m1" }), { source_id: null, connector_id: mail.id, via: "email" });
  assert.deepEqual(writer([cal, other]).provenanceFor({ externalId: "x" }), { via: "recipe" });
  assert.deepEqual(writer([other, { ...other, id: cal.id }]).provenanceFor(), { source_id: "linear", via: "recipe" });
  const synced = writer([cal, { ...cal, id: mail.id }], "calendar-sync");
  synced.via = "sync";
  // The calendar result said which account the event lives in.
  synced.noteCalendarResult({ id: mail.id, provider: "google-calendar" }, {}, JSON.stringify({ events: [{ id: "ev1" }] }));
  assert.deepEqual(synced.provenanceFor({ externalId: "ev1" }), { source_id: "google_calendar", connector_id: mail.id, via: "sync" });
  const ask = writer([other]);
  ask.via = "ask";
  assert.deepEqual(ask.provenanceFor(), { source_id: "linear", connector_id: other.id, via: "ask" });
});
