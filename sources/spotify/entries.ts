// Spotify's streaming history as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import { albumDayId } from "../../lib/day-imports";
import type { SpotifyDay } from "../../lib/spotify-history";

export const SPOTIFY_SOURCE = "spotify";

/** A day of Spotify's streaming history as listened entries, one per album. */
export function spotifyHistoryEntries(d: SpotifyDay): EntryInput[] {
  return d.albums.map((a) => ({
    kind: "listened",
    source: SPOTIFY_SOURCE,
    external_id: albumDayId(d.day, a.title, a.artist),
    title: a.title,
    ...(a.artist ? { subtitle: a.artist, group: a.artist } : {}),
    ...(a.plays > 1 ? { count: a.plays } : {}),
    minutes: a.minutes,
    hours: a.hours,
  }));
}
