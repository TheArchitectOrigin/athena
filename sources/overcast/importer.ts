// Overcast's OPML export, read on the device in the owner's zone (lib/overcast-opml.ts): each episode played, on the
// day it was first seen played, as a listened entry under `ep:<id>`.
import { ImportInputError, readDays, text, whole, type Importer } from "../../lib/capabilities/importer";
import { overcastEntries } from "../../lib/day-imports";
import { parseOvercast, type Episode, type PodcastDay } from "../../lib/overcast-opml";

const fail = (m: string) => new ImportInputError(m);

export const overcastImporter: Importer<PodcastDay> = {
  source: "overcast",
  sniff: (name, head) => (/overcast.*\.opml$/i.test(name) ? 1 : /<opml[\s>]/i.test(head) && /overcastId|overcast\.fm/i.test(head) ? 0.9 : /\.opml$/i.test(name) ? 0.5 : 0),
  async parse(files, o) {
    const p = parseOvercast(files[0]?.text ?? "", { tz: o.tz, today: o.today });
    return { days: p.days, items: p.episodes };
  },
  read: (raw) =>
    readDays<PodcastDay>(raw, (o, day) => {
      const list = o.episodes;
      if (!Array.isArray(list) || !list.length) throw fail(`days: ${day} has no episodes`);
      const episodes = list.map((e): Episode => {
        const x = (e ?? {}) as Record<string, unknown>;
        const id = typeof x.id === "string" ? x.id.trim().slice(0, 280) : "";
        const title = text(x.title, 300);
        if (!id || !title) throw fail(`days: ${day} has an episode without an id or title`);
        const url = typeof x.url === "string" && /^https:\/\//.test(x.url) && x.url.length <= 2000 ? x.url : undefined;
        const minutes = whole(x.minutes, 1, 1440);
        return { id, title, show: text(x.show, 200) || "A podcast", ...(url ? { url } : {}), ...(minutes ? { minutes } : {}), ...(x.partial === true ? { partial: true } : {}) };
      });
      return { d: { day, episodes }, n: episodes.length };
    }),
  emit: (d) => ({ entries: overcastEntries(d) }),
};
