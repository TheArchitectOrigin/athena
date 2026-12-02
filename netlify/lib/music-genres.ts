/**
 * Music learns each artist's genres, for its genre radar (lib/genre-mix.ts
 * folds them into families). Kept sealed in one settings row
 * (lib/music-genre-store.ts).
 *
 * Asked by GET /api/life/music, in the background after it replies and
 * within a budget: the period's artists, most played first. Anything left
 * is asked on a later load. An artist neither source knew is asked again
 * after a month.
 *
 *  - A connected account's own catalogue first, from a source whose server
 *    has a `genres` lookup (Spotify's: sources/spotify/genres.ts). An
 *    answer with no genres falls through.
 *  - The sources with the genres capability otherwise (lib/capabilities/genres.ts:
 *    no key, no account; MusicBrainz's community tags), lowest order first,
 *    each spaced by the gap its manifest asks for.
 *
 * Only the artist's name is sent: a performer, not one of the owner's
 * contacts (docs: security/outside-services). Never throws.
 */
import { ArtFetchError, lookupKit, lookups } from "../../lib/art";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { getConnectorWithSecrets, listConnectors } from "../../lib/connectors";
import type { GenreLookup } from "./sources";
import { artistKey } from "../../lib/genre-mix";
import { due, loadGenreBook, saveGenres, type ArtistGenres, type GenreBook } from "../../lib/music-genre-store";

/** Artists looked up per run. */
const ARTISTS_PER_RUN = 12;
const DEFAULT_BUDGET_MS = 8_000;
/** The longest gap a genres source asks for between two requests (its manifest's capabilities.genres.gapMs). */
export const lookupGap = (): number => Math.max(0, ...SOURCE_MANIFESTS.map((m) => m.capabilities.genres?.gapMs ?? 0));

// ---------- The sources (swapped in tests) ----------

export interface GenreSources {
  /**
   * A connected account's genres for an artist, and the source that answered: genres null when it has no such artist.
   * Undefined when no account with a genre lookup is connected.
   */
  account(name: string): Promise<{ from: string; genres: string[] | null } | undefined>;
  /**
   * The genres sources' answer for an artist: the first with genres, and which it was. Genres null when none had the
   * artist (or there's none to ask). Throws when one can't be reached.
   */
  lookup(name: string): Promise<{ from?: string; genres: string[] | null }>;
  wait(ms: number): Promise<void>;
}

function liveSources(): GenreSources {
  // Opened once a run, on the first artist: most loads have nothing to ask.
  let opened: Promise<{ from: string; ask: (name: string) => Promise<string[] | null> } | null> | null = null;
  const open = () =>
    (opened ??= (async () => {
      const { SOURCE_SERVERS } = await import("../../sources/server");
      const lookups = new Map<string, GenreLookup>(SOURCE_SERVERS.flatMap((s) => (s.genres ? [[s.id, s.genres] as [string, GenreLookup]] : [])));
      const found = (await listConnectors()).find((c) => lookups.has(c.provider) && c.status === "connected");
      if (!found) return null;
      const account = await getConnectorWithSecrets(found.id);
      if (!account?.secrets.tokens) return null;
      return { from: found.provider, ask: lookups.get(found.provider)!.open(account.connector, account.secrets) };
    })().catch(() => null));
  return {
    async account(name) {
      const a = await open();
      if (!a) return undefined;
      return { from: a.from, genres: await a.ask(name) };
    },
    async lookup(name) {
      for (const l of await lookups("genres")) {
        const genres = await l.implementation.artist(name, lookupKit(l.id));
        if (genres?.length) return { from: l.id, genres };
      }
      return { genres: null };
    },
    wait: (ms) => new Promise((res) => setTimeout(res, ms)),
  };
}

/** A lookup that answered "no such thing", as opposed to one that couldn't be reached (or was told to slow down). */
const answeredNo = (error: unknown): boolean => error instanceof ArtFetchError && error.reason === "http" && /^4\d\d$/.test(error.message) && error.message !== "429";

export interface GenreRun {
  /** Artists due a look. */
  due: number;
  /** Of those, how many were asked this run. */
  looked: number;
  /** How many came back with genres. */
  learned: number;
}

/**
 * Look up the artists (most played first) not known yet, and return what
 * was learned. Never throws: an artist neither source could be reached for
 * is left for next time.
 */
export async function learnGenres(names: string[], book: GenreBook, opts: { sources?: GenreSources; budgetMs?: number; now?: Date; most?: number } = {}): Promise<{ run: GenreRun; learned: GenreBook }> {
  const src = opts.sources ?? liveSources();
  const now = opts.now ?? new Date();
  const deadline = Date.now() + (opts.budgetMs ?? DEFAULT_BUDGET_MS);
  const seen = new Set<string>();
  const todo = names.filter((n) => {
    const k = artistKey(n);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return due(book[k], now.getTime());
  });
  const run: GenreRun = { due: todo.length, looked: 0, learned: 0 };
  const learned: GenreBook = {};
  let accountOn = true;
  let lastAsked = 0;
  const gap = lookupGap();
  for (const name of todo.slice(0, opts.most ?? ARTISTS_PER_RUN)) {
    if (Date.now() >= deadline) break;
    let genres: string[] | null = null;
    let from: ArtistGenres["from"];
    let reached = false;
    if (accountOn) {
      try {
        const a = await src.account(name);
        if (a === undefined) accountOn = false;
        else {
          reached = true;
          if (a.genres?.length) {
            genres = a.genres;
            from = a.from;
          }
        }
      } catch {
        // Signed out, or limited just now: the genres sources for the rest of this run.
        accountOn = false;
      }
    }
    if (!genres) {
      const wait = lastAsked + gap - Date.now();
      if (lastAsked && wait > 0) {
        if (Date.now() + wait >= deadline) break;
        await src.wait(wait);
      }
      lastAsked = Date.now();
      try {
        const m = await src.lookup(name);
        reached = true;
        if (m.genres?.length) {
          genres = m.genres;
          from = m.from;
        }
      } catch (error) {
        if (answeredNo(error)) reached = true;
      }
    }
    // Neither could be reached: left due.
    if (!reached) continue;
    run.looked++;
    if (genres) run.learned++;
    learned[artistKey(name)] = { name, genres: genres ?? [], ...(from ? { from } : {}), checked: now.toISOString() };
  }
  return { run, learned };
}

/** The whole of it, against the database: what GET /api/life/music runs in the background. */
export async function learnMusicGenres(names: string[], opts: { budgetMs?: number } = {}): Promise<GenreRun> {
  try {
    const book = await loadGenreBook();
    const { run, learned } = await learnGenres(names, book, opts);
    await saveGenres(learned);
    return run;
  } catch {
    return { due: 0, looked: 0, learned: 0 };
  }
}
