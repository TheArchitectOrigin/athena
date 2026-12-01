// Apple's data download (privacy.apple.com): the zip or the Apple Music Play Activity CSV in it, read on the device in
// the owner's zone (lib/apple-music-export.ts). Each song a day is a listened entry, `<day>:<track key>`.
import { ImportInputError, readDays, text, whole, type Importer } from "../../lib/capabilities/importer";
import { appleMusicEntries } from "../../lib/day-imports";
import { parseAppleMusic, sniffApple, type ListenDay, type Track } from "../../lib/apple-music-export";

const fail = (m: string) => new ImportInputError(m);
const TRACK_KEY = /^t[0-9a-z]{7}$/;

export const appleMusicImporter: Importer<ListenDay> = {
  source: "apple-music",
  sniff: (name, head) => (/apple media services|apple music/i.test(name) ? 0.9 : sniffApple((head.split(/\r?\n/)[0] ?? "").split(",")) ? 1 : 0),
  async parse(files, o) {
    const p = await parseAppleMusic(files, { tz: o.tz, today: o.today });
    return { days: p.days, items: p.counts.plays };
  },
  read: (raw) =>
    readDays<ListenDay>(raw, (o, day) => {
      const list = o.tracks;
      if (!Array.isArray(list) || !list.length) throw fail(`days: ${day} has no songs`);
      const tracks = list.map((t): Track => {
        const x = (t ?? {}) as Record<string, unknown>;
        const key = typeof x.key === "string" && TRACK_KEY.test(x.key) ? x.key : "";
        const title = text(x.title, 300);
        if (!key || !title) throw fail(`days: ${day} has a song without its key or title`);
        const artist = text(x.artist, 200);
        const album = text(x.album, 200);
        return { key, title, ...(artist ? { artist } : {}), ...(album ? { album } : {}), minutes: whole(x.minutes, 1, 1440) ?? 1, plays: whole(x.plays, 1, 1000) ?? 1 };
      });
      return { d: { day, tracks }, n: tracks.length };
    }),
  emit: (d) => ({ entries: appleMusicEntries(d) }),
};
