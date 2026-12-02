// BBC iPlayer's viewing history from the BBC's account data, read on the device in the owner's zone
// (lib/iplayer-export.ts). Programmes as watched entries, `<day>:<programme id>`; each series (as watching) and film
// (as watched) into Watch & read, as Netflix's are. News, weather and live channels stay out of Watch & read.
import { ImportInputError, readDays, text, whole, type Importer } from "../../lib/capabilities/importer";
import { iplayerEntries } from "../../lib/day-imports";
import { NOT_FOR_WATCH_READ, parseIplayer, sniffIplayer, type Programme, type WatchDay } from "../../lib/iplayer-export";
import { titleKey } from "../../lib/netflix-csv";

const fail = (m: string) => new ImportInputError(m);
const PROGRAMME_KEY = /^(p[0-9a-z]{7}|[bmpw][0-9a-z]{7})$/;

export const iplayerImporter: Importer<WatchDay> = {
  source: "iplayer",
  sniff: (name, head) => (/iplayer/i.test(name) ? 0.9 : sniffIplayer((head.split(/\r?\n/)[0] ?? "").split(",")) ? 0.8 : 0),
  async parse(files, o) {
    const p = await parseIplayer(files, { tz: o.tz, today: o.today });
    return { days: p.days, items: p.counts.watches };
  },
  read: (raw) =>
    readDays<WatchDay>(raw, (o, day) => {
      const list = o.programmes;
      if (!Array.isArray(list) || !list.length) throw fail(`days: ${day} has no programmes`);
      const programmes = list.map((p): Programme => {
        const x = (p ?? {}) as Record<string, unknown>;
        const key = typeof x.key === "string" && PROGRAMME_KEY.test(x.key) ? x.key : "";
        const title = text(x.title, 300);
        if (!key || !title) throw fail(`days: ${day} has a programme without its id or title`);
        const episode = text(x.episode, 200);
        const series = episode ? text(x.series, 80) : "";
        const minutes = whole(x.minutes, 1, 1440);
        return { key, title, ...(series ? { series } : {}), ...(episode ? { episode } : { film: true }), ...(minutes ? { minutes } : {}) };
      });
      return { d: { day, programmes }, n: programmes.length };
    }),
  emit: (d) => ({
    entries: iplayerEntries(d),
    // One Watch & read item per series and film; a series stays Watching until the owner says it's done.
    library: d.programmes
      .filter((p) => !NOT_FOR_WATCH_READ.test(p.title))
      .map((p) => {
        const kind = p.film ? ("film" as const) : ("tv" as const);
        return { kind, title: p.title, status: kind === "tv" ? ("reading" as const) : ("done" as const), at: d.day, external_id: `${kind === "tv" ? "show" : "film"}:${titleKey(p.title)}`, source: "iplayer" };
      }),
  }),
};
