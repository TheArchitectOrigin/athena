/**
 * Spotify's streaming history import, server side: the default write (netlify/lib/days/importer.ts), except that a day
 * the hourly check already wrote for Spotify under its own ids keeps its entries and only gains when they were played.
 * An album Last.fm has that day is left to Last.fm (the manifest's `yieldsTo`). Server only.
 */
import { q } from "../../lib/db";
import { extKeys, fillEntryHours } from "../../lib/days";
import { spotifyHistoryEntries } from "../../lib/day-imports";
import type { SpotifyDay } from "../../lib/spotify-history";
import { storageKeyOf } from "../../lib/sources/types";
import { writeImport, type ImportServer } from "../../netlify/lib/days/importer";
import { spotifyImporter } from "./importer";

const SOURCE = storageKeyOf("spotify");

export const spotifyHistoryImport: ImportServer<SpotifyDay> = {
  importer: spotifyImporter,
  async write(days, ctx) {
    // Days with a Spotify entry this import didn't make: the hourly check's.
    const ours = new Set(days.flatMap((d) => spotifyHistoryEntries(d).flatMap((e) => extKeys(SOURCE, e.external_id))));
    const theirs = new Set(
      (await q<{ date: string; ext_key: string }>(`SELECT to_char(date, 'YYYY-MM-DD') AS date, ext_key FROM day_entries WHERE source = $1 AND kind = 'listened' AND date = ANY($2::date[])`, [SOURCE, days.map((d) => d.day)]))
        .filter((r) => !ours.has(r.ext_key))
        .map((r) => r.date),
    );
    await fillEntryHours(days.filter((d) => theirs.has(d.day)).flatMap((d) => spotifyHistoryEntries(d).map((entry) => ({ date: d.day, entry }))));
    return writeImport(spotifyHistoryImport, days.filter((d) => !theirs.has(d.day)), ctx);
  },
};
