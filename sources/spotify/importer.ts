// Spotify's extended streaming history (Account privacy → Download your data), read on the device in the owner's zone
// (lib/spotify-history.ts): one listened entry per album a day, `albumDayId`, with plays per hour. The hourly check
// writes the same ids, so a day from both is one entry.
import { ImportInputError, readDays, text, whole, type Importer } from "../../lib/capabilities/importer";
import { readHours } from "../../lib/day-hours";
import { spotifyHistoryEntries } from "../../lib/day-imports";
import { parseSpotifyHistory, sniffSpotifyName, type AlbumDay, type SpotifyDay } from "../../lib/spotify-history";

const fail = (m: string) => new ImportInputError(m);

export const spotifyImporter: Importer<SpotifyDay> = {
  source: "spotify",
  sniff: (name, head) => (sniffSpotifyName(name) ? 1 : /"ms_played"/.test(head) && /"master_metadata_album_album_name"/.test(head) ? 0.9 : 0),
  async parse(files, o) {
    const p = await parseSpotifyHistory(files, { tz: o.tz, today: o.today });
    return { days: p.days, items: p.counts.plays };
  },
  read: (raw) =>
    readDays<SpotifyDay>(raw, (o, day) => {
      const list = o.albums;
      if (!Array.isArray(list) || !list.length) throw fail(`days: ${day} has no albums`);
      const albums = list.map((a): AlbumDay => {
        const x = (a ?? {}) as Record<string, unknown>;
        const title = text(x.title, 300);
        if (!title) throw fail(`days: ${day} has an album without its name`);
        const artist = text(x.artist, 200);
        const plays = whole(x.plays, 1, 5000) ?? 1;
        const hours = readHours(x.hours);
        return { title, ...(artist ? { artist } : {}), plays, minutes: whole(x.minutes, 1, 1440) ?? 1, hours: hours ?? [] };
      });
      return { d: { day, albums }, n: albums.length };
    }),
  emit: (d) => ({ entries: spotifyHistoryEntries(d) }),
};
