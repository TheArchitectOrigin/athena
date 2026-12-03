/**
 * Provenance: which source made a row, through which account, and how it arrived, so the owner can see what came from
 * where. Every table that holds synced, imported or derived data has three columns (migration 0109):
 *  - source_id: the source's storage key ("google_calendar", lib/sources/types.ts storageKeyOf). NULL: made by hand.
 *  - connector_id: the account (connectors.id) it came through. NULL when there's none, or once it's removed.
 *  - via: how it arrived (VIA).
 * A table's own `source`/`provider` column keeps its old meaning beside these.
 *
 * A store function takes an optional `provenance` and writes it when it adds a row. A row that's there keeps its own:
 * an upsert that meets one fills only what it doesn't know yet (provenanceFill). No provenance: all three NULL.
 *
 * Pure: no I/O. PROVENANCE_TABLES is the list the guard test (lib/provenance.test.ts) holds the schema and the
 * store layer to.
 */
import type { SourceManifest } from "./sources/types";
import { STORAGE_KEY, storageKeyOf } from "./sources/types";

/** How a row arrived. */
export const VIA = ["sync", "import", "email", "ask", "flow", "recipe", "manual", "extension", "share"] as const;
export type Via = (typeof VIA)[number];

export interface Provenance {
  /** A source's storage key. */
  source_id?: string | null;
  /** The account's connectors.id. */
  connector_id?: string | null;
  via: Via;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isVia(v: unknown): v is Via {
  return typeof v === "string" && (VIA as readonly string[]).includes(v);
}

/** Why `p` isn't a provenance, or null when it is one. */
export function provenanceProblem(p: unknown): string | null {
  if (!p || typeof p !== "object") return "provenance must be an object";
  const { source_id, connector_id, via } = p as Record<string, unknown>;
  if (!isVia(via)) return `via must be one of ${VIA.join(", ")}`;
  if (source_id != null && (typeof source_id !== "string" || !STORAGE_KEY.test(source_id))) return "source_id must be a source's storage key";
  if (connector_id != null && (typeof connector_id !== "string" || !UUID.test(connector_id))) return "connector_id must be an account's id";
  return null;
}

export function isProvenance(p: unknown): p is Provenance {
  return provenanceProblem(p) === null;
}

/** `p`, checked; throws on a bad one. */
export function checkProvenance(p: unknown): Provenance {
  const problem = provenanceProblem(p);
  if (problem) throw new Error(`Bad provenance: ${problem}`);
  return p as Provenance;
}

/** A row a source made, by its manifest, and the account when there is one. */
export function provenanceFromManifest(m: Pick<SourceManifest, "id">, via: Via, connector?: { id: string } | null): Provenance {
  return checkProvenance({ source_id: storageKeyOf(m.id), connector_id: connector?.id ?? null, via });
}

/**
 * A row an account made, by its connectors row. A custom MCP server ("custom"), or a provider that isn't a storage
 * key, has no source: only the account is kept.
 */
export function provenanceFromConnector(c: { id: string; provider: string }, via: Via = "sync"): Provenance {
  return checkProvenance({ source_id: sourceIdOf(c.provider), connector_id: c.id, via });
}

/** A provider's or source id's storage key ("google-calendar" → "google_calendar"); null for a custom server or a name that isn't one. */
export function sourceIdOf(provider: string | null | undefined): string | null {
  if (!provider || provider === "custom") return null;
  const key = storageKeyOf(provider);
  return STORAGE_KEY.test(key) ? key : null;
}

/** The three column values in order (source_id, connector_id, via): checked, or all null for none. */
export function provenanceValues(p?: Provenance | null): [string | null, string | null, Via | null] {
  if (!p) return [null, null, null];
  const ok = checkProvenance(p);
  return [ok.source_id ?? null, ok.connector_id ?? null, ok.via];
}

/** The columns, in provenanceValues' order. */
export const PROVENANCE_COLUMNS = "source_id, connector_id, via";

/**
 * A derived row (a person's birthday event, a saved item's price point) inherits its parent's provenance when its
 * caller passes none. For an INSERT's VALUES: the three placeholders from `first` (as provenanceValues fills them),
 * or, when no provenance was given (via NULL), the parent row's columns. `parent` is the parent's table and an SQL
 * expression for its id.
 */
export function provenanceOrParent(first: number, parent: { table: string; id: string }): string {
  const [src, acc, via] = [`$${first}`, `$${first + 1}`, `$${first + 2}`];
  const of = (c: string) => `(SELECT p.${c} FROM ${parent.table} p WHERE p.id = ${parent.id})`;
  return [
    `CASE WHEN ${via}::text IS NULL THEN ${of("source_id")} ELSE ${src}::text END`,
    `CASE WHEN ${via}::text IS NULL THEN ${of("connector_id")} ELSE ${acc}::uuid END`,
    `COALESCE(${via}::text, ${of("via")})`,
  ].join(", ");
}

/** For an upsert's ON CONFLICT … DO UPDATE: fill what the row doesn't know yet, keep what it does. */
export function provenanceFill(table: string): string {
  return ["source_id", "connector_id", "via"].map((c) => `${c} = COALESCE(${table}.${c}, EXCLUDED.${c})`).join(", ");
}

/**
 * A table with the three columns, and the functions that add its rows: each takes a provenance and writes the three
 * columns (file relative to the repo root).
 */
export interface ProvenanceTable {
  table: string;
  store: { file: string; fns: string[] }[];
}

/** Every table that holds synced, imported or derived data. A new one joins this list (lib/provenance.test.ts). */
export const PROVENANCE_TABLES: readonly ProvenanceTable[] = [
  { table: "notes", store: [{ file: "lib/db.ts", fns: ["createNote"] }] },
  { table: "events", store: [{ file: "lib/db.ts", fns: ["upsertEvent", "upsertPerson"] }] },
  { table: "people", store: [{ file: "lib/db.ts", fns: ["upsertPerson"] }] },
  { table: "organisations", store: [{ file: "lib/db.ts", fns: ["upsertOrganisation"] }] },
  { table: "projects", store: [{ file: "lib/db.ts", fns: ["upsertProject"] }] },
  { table: "metrics", store: [{ file: "lib/db.ts", fns: ["upsertMetric"] }, { file: "lib/connectors.ts", fns: ["replaceDailyMetric"] }] },
  { table: "commitments", store: [{ file: "lib/memory.ts", fns: ["upsertCommitment"] }] },
  { table: "interactions", store: [{ file: "lib/memory.ts", fns: ["logInteraction"] }] },
  { table: "facts", store: [{ file: "lib/memory.ts", fns: ["addFact"] }] },
  { table: "identities", store: [{ file: "lib/memory.ts", fns: ["addIdentity", "mergePeople"] }] },
  { table: "suggestions", store: [{ file: "lib/memory.ts", fns: ["propose"] }] },
  { table: "assets", store: [{ file: "lib/memory.ts", fns: ["upsertAsset"] }] },
  { table: "reading_items", store: [{ file: "lib/memory.ts", fns: ["upsertReadingItem"] }, { file: "lib/watch-read-sync.ts", fns: ["syncWatchRead"] }] },
  { table: "trips", store: [{ file: "lib/trips.ts", fns: ["createTrip", "tripFor"] }] },
  { table: "trip_bookings", store: [{ file: "lib/trips.ts", fns: ["saveBooking"] }] },
  { table: "purchases", store: [{ file: "lib/trips.ts", fns: ["savePurchase", "addPurchase"] }] },
  { table: "tracker_points", store: [{ file: "lib/trackers-store.ts", fns: ["recordPoint", "keepSavePoint"] }] },
  {
    table: "sensitive_blobs",
    store: [
      { file: "lib/health.ts", fns: ["saveHealthDay"] },
      { file: "lib/places-visits.ts", fns: ["writeRow"] },
      { file: "lib/meter-readings.ts", fns: ["saveReadings"] },
      { file: "lib/receipts-save.ts", fns: ["dbStore"] },
      { file: "lib/money.ts", fns: ["saveDay", "saveRecurringStore"] },
      { file: "lib/tariff-store.ts", fns: ["saveTariffStore"] },
      { file: "netlify/lib/days/importer.ts", fns: ["sealHealth"] },
      { file: "sources/amazon/orders.ts", fns: ["sealPrices"] },
    ],
  },
  { table: "collected_items", store: [{ file: "lib/connectors.ts", fns: ["recordCollected"] }] },
  { table: "saved_items", store: [{ file: "lib/saved.ts", fns: ["saveItem"] }] },
  { table: "day_entries", store: [{ file: "lib/days.ts", fns: ["writeEntries"] }] },
  { table: "work_items", store: [{ file: "lib/work.ts", fns: ["saveWorkItems"] }] },
  { table: "document_exports", store: [{ file: "lib/documents.ts", fns: ["keepFolder", "sendNote"] }] },
  { table: "calendar_creates", store: [{ file: "lib/calendar-creates.ts", fns: ["recordCreate"] }] },
];

/**
 * Tables whose connector_id is the account Athena wrote to, never a provenance's: always written, and kept when a
 * provenance names another account.
 */
export const ACCOUNT_TABLES: readonly string[] = ["document_exports", "calendar_creates"];
