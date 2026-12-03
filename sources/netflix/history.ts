/**
 * Netflix viewing activity (NetflixViewingHistory.csv, one per profile), into
 * Days and Watch & read. ./csv.ts has the parser; the app parses
 * the file on the device and sends days of title parts in batches.
 *
 * Each episode and film is one Day entry (lib/day-imports.ts). A Life log
 * run's Trakt or Letterboxd entry for the same thing that day folds into it
 * (lib/days.ts), adding its episode numbers, rating and link. Each show and
 * film also becomes one Watch & read item with no rating: a film as watched,
 * a show as watching until the owner marks it watched (lib/watch-read-sync.ts
 * never moves it back), so the owner's own edits there stand.
 *
 * The account itself holds nothing and Athena never calls Netflix: the
 * adapter below only stops the account being treated as an MCP server.
 */
import type { Connector } from "#lib/connectors";
import { titleKey } from "#lib/title-key";
import type { NetflixDay } from "./csv";
import { netflixEntries } from "./entries";
import { syncWatchRead, type WatchReadInput } from "#lib/watch-read-sync";
import { historyTarget, importToDays, type FoldResult, type HistoryTarget } from "#netlify/lib/connectors/day-import";
import type { DirectAdapter } from "#netlify/lib/connectors/direct";
import type { Provenance } from "#lib/provenance";

export const MAX_DAYS = 120;
export const MAX_ITEMS = 3000;

/** An import-only account: no tools, nothing to open but itself. */
export const netflixAdapter: DirectAdapter = {
  id: "netflix",
  handles: (c) => c.provider === "netflix",
  tools: () => [],
  serverInfo: () => ({ website_url: "https://www.netflix.com" }),
  open: async () => ({
    tools: [],
    call: async () => ({ text: "Netflix has nothing to read here: its history comes from the owner's import.", isError: true }),
  }),
  accountProblem: () => false,
  failure: () => null,
};

/** The same Life log as the other imports. No metric: the Life log run owns episodes and films per day. */
export async function viewingTarget(account: Connector): Promise<HistoryTarget> {
  return historyTarget(account);
}


/** The request's days, checked: real dates, titles, sensible sizes. */
export interface ViewingResult extends FoldResult {
  /** Episodes and films Days didn't have before. */
  added: number;
  /** Of those, films. */
  added_films: number;
  /** Shows and films put in Watch & read, and ones there already that were filled in. */
  watch_read: { created: number; updated: number };
}

/** Write a batch of days as Day entries, and the shows and films into Watch & read. Safe to repeat. */
/** provenance: where the file came from (lib/provenance.ts); it's on what this adds. */
export async function importViewing(target: HistoryTarget, days: NetflixDay[], opts: { now?: Date; provenance?: Provenance | null } = {}): Promise<ViewingResult> {
  const { outcomes, ...r } = await importToDays(target, days, netflixEntries, { metric: null, from: "netflix-viewing", now: opts.now, provenance: opts.provenance });
  const created = outcomes.filter((o) => o.action === "created");
  const added = created.length;
  const addedFilms = created.filter((o) => !o.entry.group).length;
  // One Watch & read item per show and film in this batch, on the first day it was watched.
  // A show stays Watching until the owner says it's done; a film is Watched.
  const items = new Map<string, WatchReadInput>();
  for (const d of days)
    for (const w of d.watched) {
      const kind = w.episodes ? ("tv" as const) : ("film" as const);
      const k = `${kind}:${titleKey(w.title)}`;
      if (!items.has(k)) items.set(k, { kind, title: w.title, status: kind === "tv" ? "reading" : "done", at: d.day, external_id: `${kind === "tv" ? "show" : "film"}:${titleKey(w.title)}`, source: "netflix" });
    }
  const synced = await syncWatchRead([...items.values()], { collection: target.source, now: opts.now, provenance: opts.provenance });
  const watch_read = { created: synced.filter((x) => x.action === "created").length, updated: synced.filter((x) => x.action === "updated").length };
  return { ...r, added, added_films: addedFilms, watch_read };
}
