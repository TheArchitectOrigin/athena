/**
 * What each import's days become as Day entries (lib/days.ts). Pure, so the
 * imports, the conversion of old Life log notes and the tests agree on one
 * id per thing: a Netflix episode converted from an old note and the same
 * episode in a later import are the same entry.
 *
 *  - YouTube (Takeout): `<day>:<video id>`, one entry per video a day, with
 *    its plays as count. YouTube Music plays are listened, source
 *    youtube_music.
 *  - Netflix: `<day>:<episode hash>` per episode (netflix-csv episodeHash),
 *    `<day>:film:<title key>` per film.
 *  - Goodreads: `book:<id>` for a finished book, `want:<id>` for to-read.
 *    One entry per book, on the day it was finished or added.
 *  - Habits (Loop, Daylio activities, Bearable factors): `<day>:<habit key>`
 *    per source, one entry per habit a day: done, or skipped (count 0).
 *  - Overcast: `ep:<Overcast id or audio address>`, one entry per episode,
 *    on the day it was first seen played (a later export keeps that day).
 *  - TfL: `<day>:<start time>:<journey key>`, one entry per journey.
 *  - Amazon export: `<day>:<ASIN>` per book, title or episode a day
 *    (Kindle read, Audible listened, Prime Video watched), the title as
 *    the group so covers can be found; minutes when the export gives them.
 *  - Apple Music: `<day>:<track key>` per song a day (apple-music-export
 *    trackKey, a hash of artist and title), listened, with plays as count.
 *    A Last.fm entry that day for the same song or its artist keeps its
 *    place and the Apple one isn't written (`notOnLastfm`).
 *  - BBC iPlayer: `<day>:<programme id>` per programme a day (the BBC's
 *    PID, else a hash of programme and episode), watched.
 */
import type { EntryInput } from "./days";
import { titleKey } from "./netflix-csv";
import type { HabitDay, HabitMark } from "./loop-csv";
import { HABIT_GROUP, HABIT_KIND, habitEntry as contractHabit, habitKey, SKIPPED_COUNT } from "./capabilities/habits";
import type { MediaDay, MediaSource } from "./amazon-export";
import type { ListenDay, Track } from "./apple-music-export";
import type { WatchDay } from "./iplayer-export";

// ---------- Habits, podcasts and journeys (backfill imports) ----------

/** How a habit is stored: the habits contract's kind and group (lib/capabilities/habits.ts). */
export const HABIT_AS = { kind: HABIT_KIND, group: HABIT_GROUP } as const satisfies Pick<EntryInput, "kind" | "group">;
export { SKIPPED_COUNT };

/** The entry's group for a commute, so journeys share one card. */
export const COMMUTE_GROUP = "commute";

export const habitId = (day: string, name: string) => `${day}:${habitKey(name)}`;

/** A habit done (count 1), or skipped (count 0, note "skipped"), keyed by its name: a file has no habit ids. */
export function habitEntry(source: string, day: string, h: HabitMark): EntryInput {
  return contractHabit(source, day, { key: habitKey(h.name), name: h.name, done: h.done, note: h.note });
}

export const habitEntries = (source: string) => (d: HabitDay): EntryInput[] => d.habits.map((h) => habitEntry(source, d.day, h));

// ---------- Amazon export (Kindle, Audible, Prime Video) ----------

export const AMAZON_SOURCES = ["kindle", "audible", "prime_video"] as const satisfies readonly MediaSource[];
const AMAZON_KIND: Record<MediaSource, EntryInput["kind"]> = { kindle: "read", audible: "listened", prime_video: "watched" };

export const amazonId = (day: string, key: string) => `${day}:${key}`;

export function amazonEntries(d: MediaDay): EntryInput[] {
  return d.items.map((x) => ({
    kind: AMAZON_KIND[x.source],
    source: x.source,
    external_id: amazonId(d.day, x.key),
    title: x.title,
    ...(x.subtitle ? { subtitle: x.subtitle } : {}),
    // A film's title is its own group; a show's episodes and a book's days share the title.
    group: x.title,
    ...(x.minutes ? { minutes: x.minutes } : {}),
  }));
}

// ---------- Apple Music and BBC iPlayer (data downloads) ----------

export const APPLE_MUSIC_SOURCE = "apple_music";
export const IPLAYER_SOURCE = "iplayer";

export const appleMusicId = (day: string, key: string) => `${day}:${key}`;
export const iplayerId = (day: string, key: string) => `${day}:${key}`;
export const iplayerUrl = (pid: string) => (/^[bmpw][0-9a-z]{7}$/.test(pid) ? `https://www.bbc.co.uk/iplayer/episode/${pid}` : undefined);

export function appleMusicEntries(d: ListenDay): EntryInput[] {
  return d.tracks.map((t) => ({
    kind: "listened",
    source: APPLE_MUSIC_SOURCE,
    external_id: appleMusicId(d.day, t.key),
    title: t.title,
    ...(t.artist ? { subtitle: t.artist, group: t.artist } : {}),
    ...(t.plays > 1 ? { count: t.plays } : {}),
    minutes: t.minutes,
  }));
}

export function iplayerEntries(d: WatchDay): EntryInput[] {
  return d.programmes.map((p) => {
    const url = iplayerUrl(p.key);
    return {
      kind: "watched",
      source: IPLAYER_SOURCE,
      external_id: iplayerId(d.day, p.key),
      title: p.title,
      ...(p.episode ? { subtitle: [p.series, p.episode].filter(Boolean).join(" · "), group: p.title } : {}),
      ...(url ? { url } : {}),
      ...(p.minutes ? { minutes: p.minutes } : {}),
    };
  });
}

// ---------- Music folded by album and day (Last.fm and ListenBrainz loads, Spotify's streaming history, the hourly sync) ----------

/**
 * The id of a day's listening to one album (or the artist, without one):
 * `<day>:<album and artist, normalised>`. Every writer that folds plays this
 * way uses it, so the same day from two of them is one entry, not two.
 */
export const albumDayId = (day: string, title: string, artist?: string) => `${day}:${titleKey(`${title}\u0000${artist ?? ""}`)}`.slice(0, 300);

/** What a Last.fm entry says, enough to match: its title, subtitle (artist) and group. */
export type LastfmLine = Pick<EntryInput, "title" | "subtitle" | "group">;

/**
 * Does a Last.fm entry already cover this song? The Life log writes Last.fm
 * as one entry per song, album or artist session (recipes.ts: title the
 * song, album or artist; subtitle and group the artist), so a match on the
 * song's title, or on its artist anywhere in the entry, means Last.fm has it.
 */
export function lastfmCovers(t: Pick<Track, "title" | "artist">, lines: LastfmLine[]): boolean {
  const title = titleKey(t.title);
  const artist = t.artist ? titleKey(t.artist) : "";
  return lines.some((l) => {
    const keys = [l.title, l.subtitle, l.group].filter((x): x is string => !!x).map(titleKey);
    if (titleKey(l.title) === title && (!artist || !l.subtitle || titleKey(l.subtitle) === artist)) return true;
    return !!artist && keys.includes(artist);
  });
}

/** The Apple Music days without the songs Last.fm already has on that day, and how many were left out. */
export function notOnLastfm(days: ListenDay[], lastfm: ReadonlyMap<string, LastfmLine[]>): { days: ListenDay[]; skipped: number } {
  let skipped = 0;
  const out = days.map((d) => {
    const lines = lastfm.get(d.day);
    if (!lines?.length) return d;
    const tracks = d.tracks.filter((t) => !lastfmCovers(t, lines));
    skipped += d.tracks.length - tracks.length;
    return { day: d.day, tracks };
  });
  return { days: out, skipped };
}
