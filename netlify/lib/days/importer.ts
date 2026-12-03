/**
 * The server side of a file import (lib/capabilities/importer.ts). A source's server module gives `importer`, an
 * ImportServer: its pure Importer, and what's particular to it. The route (import-route.ts) does the rest.
 *
 * By default a batch is written through each capability's own write, from what the importer emits for each day:
 *  - entries (`plays`, `habits`): importToDays, keyed by the source's own ids, so the same file again adds nothing.
 *    Music whose manifest `yieldsTo` names another source leaves out a song or album that source has that day.
 *  - library: syncWatchRead, one item per title, on the first day the file has it.
 *  - mood and journal: a mood only on a day with none (Athena's own always wins); notes once, under `journal`.
 *  - health: sealed in sensitive_blobs (domain health, under the source's storage key), never in Days.
 *
 * Nothing here logs a value.
 */
import { provenanceFill, provenanceFromManifest, provenanceValues, type Provenance } from "#lib/provenance";
import { archiveEntity, getOwnerTimeZone, q, qRaw } from "#lib/db";
import { dataKeyConfigured, DataKeyMissing, openStrict, sealText } from "#lib/data-box";
import { zonedToday, zonedToInstant } from "#lib/dates";
import { extKeys, MAX_JOURNAL_CHARS, touchDays, type EntryInput, type Mood } from "#lib/days";
import { collectionSource } from "#lib/connector-presets";
import { listCollections, type Connector } from "#lib/connectors";
import { lastfmCovers, type LastfmLine } from "#lib/day-imports";
import { ImportInputError, type Importer, type ImportDay, type ImportRecords } from "#lib/capabilities/importer";
import { playSources } from "#lib/capabilities/plays";
import { syncWatchRead, type WatchReadInput } from "#lib/watch-read-sync";
import { storageKeyOf, type SourceManifest } from "#lib/sources/types";
import { importToDays, type FoldResult, type HistoryTarget } from "../connectors/day-import";

/** Everything a batch can say; each import's sheet reads its own part. */
export interface ImportResult extends FoldResult {
  /** Entries Days didn't have before. */
  added: number;
  /** Days that gained one. */
  days_added: number;
  /** Minutes those entries add up to. */
  minutes_added: number;
  /** Music left out because a source it yields to has it that day. */
  skipped_lastfm: number;
  /** Days given a mood from the file, and days that kept the mood the owner set. */
  moods_set: number;
  moods_kept: number;
  /** Days whose journal got the file's notes. */
  journals_added: number;
  /** Days of health sealed. */
  health_days: number;
  /** Titles put in Watch & read, and ones there already that were filled in. */
  watch_read: { created: number; updated: number };
  /** What this batch created, for undo. */
  ids: { entries: string[]; watch_read: string[] };
}

/** What a write, undo or part gets besides the request. */
export interface ImportCtx {
  manifest: SourceManifest;
  target: HistoryTarget;
  /** The account an attached import runs against. */
  account?: Connector;
  now?: Date;
  /** Where what it writes came from (lib/provenance.ts): importProvenance when left out. */
  provenance?: Provenance | null;
}

/** An import's provenance: the source's, `import`, and the account only when the import belongs to one. */
export function importProvenance(ctx: Pick<ImportCtx, "manifest" | "account" | "provenance">): Provenance {
  return ctx.provenance ?? provenanceFromManifest(ctx.manifest, "import", ctx.account ?? null);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface ImportServer<D extends ImportDay = any> {
  importer: Importer<D>;
  /** Where its entries go: the Life log that reads the account, else the first Life log there is (importTarget). */
  target?(account?: Connector): Promise<HistoryTarget>;
  /** The heading the file's notes go under in a day's journal ("From Daylio"). */
  journal?: string;
  /** Write a batch another way than the default (Netflix's fold into Trakt's entries, Spotify's hours). */
  write?(days: D[], ctx: ImportCtx, body: Record<string, unknown>): Promise<object>;
  /** After a batch: more to keep than the file's size (Goodreads' books for its feed). */
  remember?(days: D[], ctx: ImportCtx): Promise<void>;
  /** Archive what an import created (default: its entries by id, and its Watch & read items). */
  undo?(body: Record<string, unknown>, ctx: ImportCtx): Promise<object>;
  /** Steps besides days and undo (Amazon's orders and finished titles): each reads its own part of the body. */
  parts?: Record<string, (body: Record<string, unknown>, ctx: ImportCtx) => Promise<object>>;
}

/** The Life log an import's entries belong to: the first one there is, else the one a Life log made later gets. */
export async function importTarget(): Promise<HistoryTarget> {
  const col = (await listCollections()).filter((c) => c.recipe === "life-log").sort((a, b) => a.created_at.localeCompare(b.created_at))[0] ?? null;
  return { source: col?.source ?? collectionSource("life-log", "", ""), collection: col ? { id: col.id, name: col.name } : null, metric: "", tz: await getOwnerTimeZone() };
}

// ---------- Music another source has ----------

/** The listened entries these sources have on these days, for leaving out what they already have. */
async function musicLines(sources: string[], days: string[]): Promise<Map<string, LastfmLine[]>> {
  const out = new Map<string, LastfmLine[]>();
  if (!days.length || !sources.length) return out;
  const rows = await q<{ date: string; title: string; subtitle: string | null; grp: string | null }>(
    `SELECT to_char(date, 'YYYY-MM-DD') AS date, title, subtitle, grp FROM day_entries WHERE source = ANY($1::text[]) AND kind = 'listened' AND archived_at IS NULL AND date = ANY($2::date[])`,
    [sources, days],
  );
  for (const r of rows) (out.get(r.date) ?? out.set(r.date, []).get(r.date)!).push({ title: r.title, ...(r.subtitle ? { subtitle: r.subtitle } : {}), ...(r.grp ? { group: r.grp } : {}) });
  return out;
}

/** Each day's entries without the music `lines` already have that day, and how many were left out. */
export function withoutCovered(days: Array<{ day: string; entries: EntryInput[] }>, lines: ReadonlyMap<string, LastfmLine[]>): { days: Array<{ day: string; entries: EntryInput[] }>; skipped: number } {
  let skipped = 0;
  const out = days.map((d) => {
    const have = lines.get(d.day);
    if (!have?.length) return d;
    const entries = d.entries.filter((e) => e.kind !== "listened" || !lastfmCovers({ title: e.title, artist: e.subtitle }, have));
    skipped += d.entries.length - entries.length;
    return { day: d.day, entries };
  });
  return { days: out, skipped };
}

// ---------- Mood, journal and health ----------

interface Private {
  mood?: Mood;
  journal?: string;
}

/** The journal with the file's notes under its heading, once each; null when nothing changes. */
export function appendJournal(before: string | undefined, notes: string, heading: string): string | null {
  const have = before ?? "";
  const fresh = notes.split(/\n{2,}/).map((p) => p.trim()).filter((p) => p && !have.includes(p));
  if (!fresh.length) return null;
  const add = `${have.includes(heading) ? "" : `${heading}\n`}${fresh.join("\n\n")}`;
  const next = (have ? `${have.trimEnd()}\n\n${add}` : add).slice(0, MAX_JOURNAL_CHARS).trimEnd();
  return next === have ? null : next;
}

/** A day's mood (only when it has none) and journal text. Athena's own mood always wins. */
async function fillPrivate(days: Array<{ day: string; mood?: Mood; journal?: string }>, heading: string): Promise<Pick<ImportResult, "moods_set" | "moods_kept" | "journals_added">> {
  const out = { moods_set: 0, moods_kept: 0, journals_added: 0 };
  const want = days.filter((d) => d.mood || d.journal);
  if (!want.length) return out;
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  const rows = await qRaw<{ date: string; private: string | null }>(`SELECT to_char(date, 'YYYY-MM-DD') AS date, private FROM days WHERE date = ANY($1::date[])`, [want.map((d) => d.day)]);
  const by = new Map(rows.map((r) => [r.date, r.private]));
  const changed: string[] = [];
  for (const d of want) {
    const sealed = by.get(d.day) ?? null;
    let before: Private;
    try {
      before = sealed ? (JSON.parse(openStrict(sealed)) as Private) : {};
    } catch {
      // A day that won't open is left as it is, never overwritten.
      if (d.mood) out.moods_kept++;
      continue;
    }
    const next: Private = { ...before };
    if (d.mood) {
      if (before.mood) out.moods_kept++;
      else {
        next.mood = d.mood;
        out.moods_set++;
      }
    }
    if (d.journal) {
      const j = appendJournal(before.journal, d.journal, heading);
      if (j) {
        next.journal = j;
        out.journals_added++;
      }
    }
    if (next.mood === before.mood && next.journal === before.journal) continue;
    await qRaw(
      `INSERT INTO days (date, private) VALUES ($1::date, $2) ON CONFLICT (date) DO UPDATE SET private = EXCLUDED.private, updated_at = now() WHERE days.private IS NOT DISTINCT FROM $3`,
      [d.day, sealText(JSON.stringify(next)), sealed],
    );
    changed.push(d.day);
  }
  if (changed.length) await touchDays(changed);
  return out;
}

/** Health figures from a file, sealed with the day's health under the source's storage key. */
/** provenance: which source the file came from, and how (lib/provenance.ts). */
async function sealHealth(
  source: string,
  label: string,
  days: Array<{ day: string; value: Record<string, unknown> }>,
  tz: string,
  provenance?: Provenance | null,
): Promise<number> {
  if (!days.length) return 0;
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  let n = 0;
  for (const d of days) {
    const [prev] = await qRaw<{ ciphertext: string }>(`SELECT ciphertext FROM sensitive_blobs WHERE domain = 'health' AND source = $2 AND day = $1::date`, [d.day, source]);
    let same = false;
    try {
      same = !!prev && openStrict(prev.ciphertext) === JSON.stringify(d.value);
    } catch {
      same = false;
    }
    if (same) continue;
    await qRaw(
      `INSERT INTO sensitive_blobs (domain, label, ciphertext, recorded_at, day, source, source_id, connector_id, via)
       VALUES ('health', $1, $2, $3::timestamptz, $4::date, $5, $6, $7, $8)
       ON CONFLICT (domain, source, day) WHERE day IS NOT NULL
       DO UPDATE SET ciphertext = EXCLUDED.ciphertext, label = EXCLUDED.label, recorded_at = EXCLUDED.recorded_at, ${provenanceFill("sensitive_blobs")}`,
      [`Health · ${d.day} · ${label}`, sealText(JSON.stringify(d.value)), zonedToInstant(d.day, "12:00", tz).toISOString(), d.day, source, ...provenanceValues(provenance)],
    );
    n++;
  }
  return n;
}

// ---------- The default write ----------

const ZERO = { days_created: 0, days_updated: 0, days_unchanged: 0, days_skipped: 0 };

/** The source values an import writes, from its manifest: its storage key and every capability's `writes`. */
export function importSources(m: SourceManifest): string[] {
  const key = storageKeyOf(m.id);
  return [...new Set([...playSources(key, m.capabilities.plays), ...Object.keys(m.capabilities.library?.writes ?? {})])];
}

/** Write a batch of days through each capability's write. Safe to repeat: the same days again change nothing. */
export async function writeImport<D extends ImportDay>(server: ImportServer<D>, days: D[], ctx: ImportCtx): Promise<ImportResult> {
  const { manifest: m, target } = ctx;
  const now = ctx.now ?? new Date();
  const provenance = importProvenance(ctx);
  const today = zonedToday(now, target.tz);
  const records = new Map<string, ImportRecords>(days.map((d) => [d.day, server.importer.emit(d)]));
  const format = m.importer?.format ?? m.id;

  // Entries, without music a source it yields to has that day.
  let dayEntries = days.map((d) => ({ day: d.day, entries: records.get(d.day)?.entries ?? [] }));
  let skipped = 0;
  const yields = m.capabilities.plays?.yieldsTo ?? [];
  if (yields.length) {
    const r = withoutCovered(dayEntries, await musicLines(yields.map(storageKeyOf), days.map((d) => d.day)));
    dayEntries = r.days;
    skipped = r.skipped;
  }
  const withEntries = dayEntries.filter((d) => d.entries.length);
  const { outcomes, ...fold } = withEntries.length
    ? await importToDays(target, withEntries, (d) => d.entries, { metric: null, from: `import-${format}`, now, provenance })
    : { outcomes: [], ...ZERO, days_skipped: days.filter((d) => d.day > today).length };
  const created = outcomes.filter((o) => o.action === "created");

  // What's dated after today waits for a later import.
  const due = days.filter((d) => d.day <= today);

  // Titles for Watch & read, once each, on the first day the file has them.
  const titles = new Map<string, WatchReadInput>();
  for (const d of [...due].sort((a, b) => a.day.localeCompare(b.day)))
    for (const w of records.get(d.day)?.library ?? []) {
      const k = `${w.kind}:${w.external_id ?? w.title.toLowerCase()}`;
      if (!titles.has(k)) titles.set(k, w);
    }
  const synced = titles.size ? await syncWatchRead([...titles.values()], { collection: target.source, now, provenance }) : [];
  const made = synced.filter((x) => x.action === "created");

  const priv = await fillPrivate(
    due.flatMap((d) => {
      const mood = records.get(d.day)?.mood;
      return mood ? [{ day: d.day, ...mood }] : [];
    }),
    server.journal ?? `From ${m.label}`,
  );
  const health = due.flatMap((d) => {
    const value = records.get(d.day)?.health;
    return value && Object.keys(value).length ? [{ day: d.day, value }] : [];
  });
  const health_days = await sealHealth(storageKeyOf(m.id), m.label, health, target.tz, provenance);

  return {
    ...fold,
    added: created.length,
    days_added: new Set(created.map((c) => c.day)).size,
    minutes_added: created.reduce((k, c) => k + (c.entry.minutes ?? 0), 0),
    skipped_lastfm: skipped,
    ...priv,
    health_days,
    watch_read: { created: made.length, updated: synced.filter((x) => x.action === "updated").length },
    ids: { entries: created.map((c) => c.entry.external_id), watch_read: made.map((x) => x.id).filter((id): id is string => !!id) },
  };
}

// ---------- Undo ----------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_UNDO = 5000;
/** An entry id as an import returned it: one line of up to 300 characters. Only the source's own entries can match. */
const ENTRY_ID = /^[^\u0000-\u001f]{1,300}$/u;

/**
 * Archive what one import created: its entries (under the source values it writes) and its Watch & read items.
 * Hidden entries stay hidden on a later import.
 */
export async function undoImport(body: Record<string, unknown>, ctx: ImportCtx): Promise<{ entries: number; watch_read: number }> {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const ids = list(body.entries).filter((e): e is string => typeof e === "string" && ENTRY_ID.test(e));
  const watch = ctx.manifest.capabilities.library ? list(body.watch_read).filter((id): id is string => typeof id === "string" && UUID.test(id)) : [];
  if (ids.length + watch.length > MAX_UNDO) throw new ImportInputError(`undo: at most ${MAX_UNDO} per request`);
  let entries = 0;
  const touched = new Set<string>();
  for (const source of importSources(ctx.manifest)) {
    const keys = ids.flatMap((e) => extKeys(source, e));
    if (!keys.length) continue;
    const rows = await qRaw<{ date: string }>(
      `UPDATE day_entries SET archived_at = now(), updated_at = now() WHERE source = $1 AND ext_key = ANY($2::text[]) AND archived_at IS NULL RETURNING to_char(date, 'YYYY-MM-DD') AS date`,
      [source, keys],
    );
    entries += rows.length;
    for (const r of rows) touched.add(r.date);
  }
  if (touched.size) await touchDays([...touched]);
  let watch_read = 0;
  for (const id of watch) if (await archiveEntity("reading", id)) watch_read++;
  return { entries, watch_read };
}
