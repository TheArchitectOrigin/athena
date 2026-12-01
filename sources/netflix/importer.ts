// Netflix's viewing activity CSV (Account → Profile → Viewing activity → Download all), read on the device
// (lib/netflix-csv.ts), for one of the owner's Netflix accounts. Episodes and films as watched entries; each show (as
// watching) and film (as watched) into Watch & read under `show:<title key>` and `film:<title key>`.
import { ImportInputError, readDays, text, type Importer } from "../../lib/capabilities/importer";
import type { WatchReadInput } from "../../lib/capabilities/library";
import { netflixEntries } from "../../lib/day-imports";
import { groupViewsByDay, parseViewingActivity, titleKey, type DayWatch, type NetflixDay } from "../../lib/netflix-csv";

const fail = (m: string) => new ImportInputError(m);

export const netflixImporter: Importer<NetflixDay> = {
  source: "netflix",
  sniff: (name, head) => (/viewingactivity|netflix/i.test(name) ? 0.9 : /^﻿?"?Title"?,"?Date"?\s*$/m.test(head.split(/\r?\n/)[0] ?? "") ? 0.8 : 0),
  async parse(files, o) {
    const views = files.flatMap((f) => parseViewingActivity(f.text, { locale: o.locale, today: o.today }).views);
    const days = groupViewsByDay(views);
    return { days, items: views.length };
  },
  read: (raw) =>
    readDays<NetflixDay>(
      raw,
      (o, day) => {
        const watched = o.watched;
        if (!Array.isArray(watched) || !watched.length) throw fail(`days: ${day} has nothing watched`);
        let n = 0;
        const list = watched.map((w): DayWatch => {
          const x = (w ?? {}) as Record<string, unknown>;
          const title = text(x.title, 300);
          if (!title || !titleKey(title)) throw fail(`days: ${day} has something without a title`);
          if (x.episodes === undefined) {
            n++;
            return { title };
          }
          if (!Array.isArray(x.episodes) || !x.episodes.length || x.episodes.length > 200) throw fail(`days: ${day} has a show without episodes`);
          n += x.episodes.length;
          return { title, season: text(x.season, 40), episodes: x.episodes.map((e) => text(e, 300)) };
        });
        return { d: { day, watched: list }, n };
      },
      { days: 120, items: 3000 },
    ),
  emit: (d) => ({
    entries: netflixEntries(d),
    // A show stays Watching until the owner says it's done; a film is Watched.
    library: d.watched.map((w): WatchReadInput => {
      const kind = w.episodes ? ("tv" as const) : ("film" as const);
      return { kind, title: w.title, status: kind === "tv" ? "reading" : "done", at: d.day, external_id: `${kind === "tv" ? "show" : "film"}:${titleKey(w.title)}`, source: "netflix" };
    }),
  }),
};
