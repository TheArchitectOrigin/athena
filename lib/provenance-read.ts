/**
 * Reading provenance (migration 0109, lib/provenance.ts) back: what a source or an account brought in, counted by
 * kind, with the newest items and a way to page through them; and, for one item, where it came from with the source
 * and account named. Built on the three columns alone, never on which writer filled them.
 *
 * Archived rows are left out, so the counts match what the lists show. Titles are opened here (lib/data-box.ts): a
 * title that can't be opened comes back as its placeholder, as everywhere else.
 */
import { qRaw } from "./db";
import { openText } from "./data-box";
import { SOURCE_MANIFESTS } from "#sources/index";
import { STORAGE_KEY, storageKeyOf } from "./sources/types";
import { isVia, type Via } from "./provenance";
import type { KindCount, ResolvedProvenance } from "./provenance-words";

export type { KindCount, ResolvedProvenance } from "./provenance-words";

/** Rows from one source (by storage key), or from one account. */
export type ProvenanceTarget = { source_id: string } | { connector_id: string };

/**
 * Where each kind lives. `where` narrows a shared table (sensitive_blobs holds several kinds); `live` is the
 * condition for a row the lists still show. Kinds with `title` have items worth listing, newest first.
 */
interface KindTable {
  kind: string;
  table: string;
  where?: string;
  live?: string;
  /** SQL for the item's title (opened after), its date when it has one, and when it arrived. */
  title?: string;
  day?: string;
  at?: string;
}

const LIVE = "archived_at IS NULL";

const KIND_TABLES: readonly KindTable[] = [
  { kind: "note", table: "notes", live: LIVE, title: "title" },
  { kind: "event", table: "events", live: LIVE, title: "title", day: "date" },
  { kind: "todo", table: "commitments", live: LIVE, title: "title", day: "due_on" },
  { kind: "watch", table: "reading_items", live: LIVE, title: "title" },
  { kind: "purchase", table: "purchases", live: LIVE, title: "retailer", day: "ordered_on" },
  { kind: "trip", table: "trips", live: LIVE, title: "title", day: "starts_on" },
  { kind: "booking", table: "trip_bookings", live: LIVE, title: "title", day: "start_date" },
  { kind: "saved", table: "saved_items", live: LIVE, title: "COALESCE(NULLIF(title, ''), NULLIF(quote, ''), url, '')", at: "saved_at" },
  { kind: "day", table: "day_entries", live: `${LIVE} AND folded_into IS NULL`, title: "title", day: "date" },
  { kind: "person", table: "people", live: LIVE, title: "name" },
  { kind: "organisation", table: "organisations", live: LIVE, title: "name" },
  { kind: "project", table: "projects", live: LIVE, title: "name" },
  { kind: "asset", table: "assets", live: LIVE, title: "name", day: "renews_on" },
  { kind: "fact", table: "facts", live: `${LIVE} AND superseded_at IS NULL` },
  { kind: "interaction", table: "interactions", live: LIVE },
  { kind: "identity", table: "identities" },
  { kind: "suggestion", table: "suggestions", live: "status = 'pending'" },
  { kind: "work", table: "work_items" },
  { kind: "health", table: "sensitive_blobs", where: "domain = 'health'" },
  { kind: "places", table: "sensitive_blobs", where: "domain = 'location'" },
  { kind: "money", table: "sensitive_blobs", where: "domain IN ('money', 'finance')" },
  { kind: "home", table: "sensitive_blobs", where: "domain = 'home'" },
  { kind: "metric", table: "metrics" },
  { kind: "tracker", table: "tracker_points", live: "removed_at IS NULL" },
];

/** The table an item kind is kept in, for one item's provenance: only kinds with ids of their own. */
const ITEM_TABLES: Record<string, string> = Object.fromEntries(KIND_TABLES.filter((k) => k.title).map((k) => [k.kind, k.table]));

export const ITEM_KINDS: readonly string[] = Object.keys(ITEM_TABLES);
export const COUNTED_KINDS: readonly string[] = KIND_TABLES.map((k) => k.kind);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function targetSql(t: ProvenanceTarget, param = "$1"): { col: string; value: string; cast: string } {
  return "source_id" in t ? { col: "source_id", value: t.source_id, cast: `${param}::text` } : { col: "connector_id", value: t.connector_id, cast: `${param}::uuid` };
}

function checkTarget(t: ProvenanceTarget): void {
  if ("source_id" in t ? !STORAGE_KEY.test(t.source_id) : !UUID.test(t.connector_id)) throw new Error("Bad provenance target");
}

const conditions = (k: KindTable, col: string, cast: string) => [`${col} = ${cast}`, k.where, k.live].filter(Boolean).join(" AND ");

/** How many live rows of each kind came from a source or an account. Kinds with none are left out. */
export async function provenanceCounts(t: ProvenanceTarget): Promise<KindCount[]> {
  checkTarget(t);
  const { col, value, cast } = targetSql(t);
  const sql = KIND_TABLES.map((k) => `SELECT '${k.kind}' AS kind, count(*)::int AS count FROM ${k.table} WHERE ${conditions(k, col, cast)}`).join("\nUNION ALL\n");
  const rows = await qRaw<KindCount>(sql, [value]);
  return rows.filter((r) => r.count > 0);
}

/** One item a source or account brought in. */
export interface ProvenanceItem {
  kind: string;
  id: string;
  title: string;
  /** Its own date (an event's, a day entry's), when it has one. */
  day: string | null;
  /** When it arrived. */
  at: string;
}

/** A page of items, and where the next one starts (null at the end). */
export interface ProvenancePage {
  items: ProvenanceItem[];
  next: string | null;
}

/** A page's position: the last item's time and id. */
const cursorOf = (i: ProvenanceItem) => Buffer.from(`${i.at}|${i.id}`).toString("base64url");
function readCursor(c: string | null | undefined): { at: string; id: string } | null {
  if (!c) return null;
  const [at, id] = Buffer.from(c, "base64url").toString("utf8").split("|");
  if (!at || !id || Number.isNaN(Date.parse(at)) || id.length > 64) return null;
  return { at, id };
}

/** The newest items first, `limit` at a time (at most 100), optionally of one kind. */
export async function provenanceItems(t: ProvenanceTarget, opts: { kind?: string | null; before?: string | null; limit?: number } = {}): Promise<ProvenancePage> {
  checkTarget(t);
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 20), 1), 100);
  const tables = KIND_TABLES.filter((k) => k.title && (!opts.kind || k.kind === opts.kind));
  if (!tables.length) return { items: [], next: null };
  const { col, value, cast } = targetSql(t);
  const union = tables
    .map((k) => `SELECT '${k.kind}' AS kind, id::text AS id, ${k.title} AS title, ${k.day ? `${k.day}::text` : "NULL::text"} AS day, ${k.at ?? "created_at"} AS at FROM ${k.table} WHERE ${conditions(k, col, cast)}`)
    .join("\nUNION ALL\n");
  const cursor = readCursor(opts.before);
  const rows = await qRaw<{ kind: string; id: string; title: string | null; day: string | null; at: Date | string }>(
    `SELECT * FROM (${union}) u
      WHERE $2::timestamptz IS NULL OR (u.at, u.id) < ($2::timestamptz, $3::text)
      ORDER BY u.at DESC, u.id DESC
      LIMIT $4`,
    [value, cursor?.at ?? null, cursor?.id ?? "", limit + 1],
  );
  const items = rows.slice(0, limit).map((r) => ({
    kind: r.kind,
    id: r.id,
    title: openText(r.title ?? "").trim(),
    day: r.day,
    at: r.at instanceof Date ? r.at.toISOString() : new Date(r.at).toISOString(),
  }));
  return { items, next: rows.length > limit ? cursorOf(items[items.length - 1]) : null };
}

/** Counts, the total, and the first page of items. */
export async function provenanceSummary(t: ProvenanceTarget, opts: { kind?: string | null; before?: string | null; limit?: number } = {}): Promise<{ counts: KindCount[]; total: number } & ProvenancePage> {
  const [counts, page] = await Promise.all([provenanceCounts(t), provenanceItems(t, opts)]);
  return { counts, total: counts.reduce((n, c) => n + c.count, 0), ...page };
}

// ---------- one item ----------

/** The source with this storage key (or manifest id), by its manifest. */
export function sourceByKey(key: string): { id: string; key: string; label: string } | null {
  const k = storageKeyOf(key.trim().toLowerCase());
  const m = SOURCE_MANIFESTS.find((x) => storageKeyOf(x.id) === k);
  return m ? { id: m.id, key: k, label: m.label } : null;
}

/** A source by its id, storage key or name ("Monzo", "google-calendar", "google_calendar"). */
export function findSource(words: string): { id: string; key: string; label: string } | null {
  const w = words.trim().toLowerCase();
  if (!w) return null;
  const byKey = STORAGE_KEY.test(storageKeyOf(w)) ? sourceByKey(w) : null;
  if (byKey) return byKey;
  const m = SOURCE_MANIFESTS.find((x) => x.label.toLowerCase() === w);
  return m ? { id: m.id, key: storageKeyOf(m.id), label: m.label } : null;
}

/** The three columns with their source and account named. Null when none of them is set. */
export async function resolveProvenance(row: { source_id: string | null; connector_id: string | null; via: string | null }): Promise<ResolvedProvenance | null> {
  if (!row.source_id && !row.connector_id && !row.via) return null;
  const via: Via | null = isVia(row.via) ? row.via : null;
  const source = row.source_id ? sourceByKey(row.source_id) : null;
  let account: ResolvedProvenance["account"] = null;
  if (row.connector_id) {
    const [c] = await qRaw<{ id: string; name: string; account_label: string; provider: string }>(`SELECT id::text, name, account_label, provider FROM connectors WHERE id = $1::uuid`, [row.connector_id]);
    if (c) account = { id: c.id, name: c.name, label: c.account_label, provider: c.provider };
  }
  return { via, source, account };
}

/** Where one item came from, or null when it isn't known (or there's no such item). */
export async function itemProvenance(kind: string, id: string): Promise<ResolvedProvenance | null> {
  const table = ITEM_TABLES[kind];
  if (!table || !UUID.test(id)) return null;
  const [row] = await qRaw<{ source_id: string | null; connector_id: string | null; via: string | null }>(`SELECT source_id, connector_id::text, via FROM ${table} WHERE id = $1::uuid`, [id]);
  return row ? resolveProvenance(row) : null;
}
