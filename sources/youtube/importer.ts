// YouTube's watch history from Google Takeout (YouTube doesn't share it through its API), read on the device in the
// owner's zone (lib/youtube-takeout.ts), for one of the owner's YouTube accounts. One entry per video a day with its
// plays as count, `<day>:<video id>`; YouTube Music plays are listened, under youtube_music.
import { ImportInputError, readDays, type Importer } from "../../lib/capabilities/importer";
import { youtubeEntries } from "../../lib/day-imports";
import { groupByDay, parseWatchHistory, type DayVideo, type TakeoutDay } from "../../lib/youtube-takeout";

const fail = (m: string) => new ImportInputError(m);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "");

export const youtubeImporter: Importer<TakeoutDay> = {
  source: "youtube",
  sniff: (name, head) => (/watch-history\.(json|html)$/i.test(name) ? 1 : /"titleUrl"\s*:\s*"https:\/\/www\.youtube\.com\/watch/.test(head) ? 0.9 : 0),
  async parse(files, o) {
    const p = parseWatchHistory(files[0]?.text ?? "");
    const days = groupByDay(p.watches, o.tz).filter((d) => d.day <= o.today);
    return { days, items: p.watches.length };
  },
  read: (raw) =>
    readDays<TakeoutDay>(
      raw,
      (o, day) => {
        const videos = o.videos;
        if (!Array.isArray(videos) || !videos.length) throw fail(`days: ${day} has no videos`);
        return {
          d: {
            day,
            videos: videos.map((v): DayVideo => {
              const x = (v ?? {}) as Record<string, unknown>;
              if (typeof x.id !== "string" || !/^[\w-]{11}$/.test(x.id)) throw fail(`days: ${day} has a video without a YouTube id`);
              const count = typeof x.count === "number" && Number.isInteger(x.count) && x.count > 0 ? Math.min(x.count, 500) : 1;
              return { id: x.id, title: str(x.title, 300), channel: str(x.channel, 120), count, music: x.music === true };
            }),
          },
          n: videos.length,
        };
      },
      { days: 62, items: 4000 },
    ),
  emit: (d) => ({ entries: youtubeEntries(d) }),
};
