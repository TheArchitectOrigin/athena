// Overcast's import sheet: how to get the file, what it holds and what Athena keeps. The sheet itself is
// app/src/components/backfill-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openBackfillImport, top, leftOut, list, count, n, type BackfillSpec } from "../../app/src/components/backfill-import";
import { plural } from "../../app/src/lib/format";
import { MAX_CSV_BYTES, readText } from "../../app/src/lib/file-limits";
import { parseOvercast, type PodcastDay } from "../../lib/overcast-opml";

const spec: BackfillSpec = {
  name: "Overcast",
  title: "Import your podcasts",
  accept: ".opml,.xml,text/xml,text/x-opml,application/xml",
  file: "overcast.opml",
  lede: "Overcast's website exports what you've played. Athena puts each episode under Listened, on the day you played it.",
  steps: [
    { title: "Sign in at overcast.fm", sub: "The app can't export, so this opens the website. Use the same sign-in as the app.", open: "https://overcast.fm/account" },
    { title: "Download “All data”", sub: "Under Export, choose the extended OPML. It's the one with your played episodes." },
    { title: "Add it here", sub: "Export again later for newer episodes: nothing is added twice." },
  ],
  privacy: "Athena reads the file on this device and sends only played episodes: show, title, link and how long you listened.",
  unit: ["episode", "episodes"],
  wrong: "That isn't Overcast's export. On overcast.fm, open your account and download the extended OPML (All data).",
  empty: "That file has your podcasts but no played episodes. Download the extended OPML (All data), not the plain one.",
  read: async (files, o) => {
    const p = parseOvercast(await readText(files[0], MAX_CSV_BYTES), { tz: o.tz, today: o.today });
    const shows = new Map<string, number>();
    for (const d of p.days) for (const e of d.episodes) shows.set(e.show, (shows.get(e.show) ?? 0) + 1);
    const most = top(shows);
    const partial = p.days.reduce((k, d) => k + d.episodes.filter((e) => e.partial).length, 0);
    return {
      days: p.days,
      items: p.episodes,
      headline: [p.episodes, plural(p.episodes, "episode", "episodes")],
      size: (d) => (d as PodcastDay).episodes.length,
      most: most.length ? `Most played: ${list(most)}.` : undefined,
      left: [partial ? `${count(partial, "episode is", "episodes are")} part played. ${plural(partial, "It comes", "They come")} over with the minutes you heard.` : "", ...leftOut(p.skipped, ["episode", "episodes"])].filter(Boolean),
      rows: [
        { icon: "mic", title: `${count(p.shows.length, "show", "shows")} under Listened`, meta: "Each episode on the day Overcast last saw it played" },
        { icon: "clock", title: p.minutes ? `${n(Math.round(p.minutes / 60))} hours with times` : "No listening times", meta: "Overcast only keeps the time for episodes you haven't finished" },
      ],
    };
  },
  done: (r) => ({
    title: r.added ? `Added ${count(r.added, "episode", "episodes")}` : "Nothing new to add",
    sub: r.added ? `Across ${count(r.days_created + r.days_updated, "day", "days")} in Days, under Listened.` : "Everything in this file is already in Days.",
    extra: [],
  }),
};

export default (changed?: () => void): void => openBackfillImport("overcast", spec, changed);
