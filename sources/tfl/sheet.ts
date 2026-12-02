// TfL's import sheet: how to get the file, what it holds and what Athena keeps. The sheet itself is
// app/src/components/backfill-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openBackfillImport, top, leftOut, list, count, n, type BackfillSpec } from "../../app/src/components/backfill-import";
import { plural } from "../../app/src/lib/format";
import { MAX_CSV_BYTES, readText } from "../../app/src/lib/file-limits";
import { parseTfl, type JourneyDay } from "../../lib/tfl-csv";

const spec: BackfillSpec = {
  name: "TfL",
  title: "Import your journeys",
  many: true,
  accept: ".csv,text/csv",
  file: "the journey history CSV",
  lede: "TfL lets you download the journeys on your Oyster or contactless card. Athena adds each one to the day you made it.",
  steps: [
    { title: "Sign in to your TfL account", sub: "Contactless and Oyster cards are both under your TfL account.", open: "https://contactless.tfl.gov.uk" },
    { title: "Open Journey history", sub: "Pick the card, then the weeks you want. TfL shows the last 8 weeks for Oyster and 12 months for contactless." },
    { title: "Download as CSV", sub: "Do it again for older weeks, or add the CSV from TfL's weekly email. Nothing is added twice." },
  ],
  privacy: "Athena reads the file on this device. Fares, top-ups and balances never leave it.",
  unit: ["journey", "journeys"],
  wrong: "That isn't a TfL journey history. In your TfL account, open Journey history and download it as CSV.",
  empty: "That file has no journeys, only top-ups or payments.",
  read: async (files, o) => {
    const texts = await Promise.all(files.map((f) => readText(f, MAX_CSV_BYTES)));
    const parses = texts.map((t) => parseTfl(t, { today: o.today }));
    // Several weeks' files as one: each day's journeys once.
    const by = new Map<string, JourneyDay>();
    for (const p of parses)
      for (const d of p.days) {
        const have = by.get(d.day);
        if (!have) by.set(d.day, { day: d.day, journeys: [...d.journeys] });
        else for (const j of d.journeys) if (!have.journeys.some((x) => x.title === j.title && x.start === j.start)) have.journeys.push(j);
      }
    const days = [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
    const journeys = days.reduce((k, d) => k + d.journeys.length, 0);
    const minutes = days.reduce((k, d) => k + d.journeys.reduce((m, j) => m + (j.minutes ?? 0), 0), 0);
    const stations = new Map<string, number>();
    for (const p of parses) p.top.forEach((s, i) => stations.set(s, (stations.get(s) ?? 0) + (5 - i)));
    const most = top(stations);
    const other = parses.reduce((k, p) => k + p.skipped.other, 0);
    return {
      days,
      items: journeys,
      headline: [journeys, plural(journeys, "journey", "journeys")],
      size: (d) => (d as JourneyDay).journeys.length,
      most: most.length ? `Most often: ${list(most)}.` : undefined,
      left: [
        other ? `${count(other, "row is", "rows are")} a top-up, refund or payment, so ${plural(other, "it's", "they're")} left out.` : "",
        ...leftOut({ undated: parses.reduce((k, p) => k + p.skipped.undated, 0), future: parses.reduce((k, p) => k + p.skipped.future, 0) }, ["journey", "journeys"]),
      ].filter(Boolean),
      rows: [
        { icon: "train", title: "Each journey goes into Days", meta: "Under Commute, with the time it took" },
        { icon: "clock", title: minutes ? `${n(Math.round(minutes / 60))} hours on the move` : "No journey times", meta: "From touching in to touching out. Buses have a start time only" },
      ],
    };
  },
  done: (r) => ({
    title: r.added ? `Added ${count(r.added, "journey", "journeys")}` : "Nothing new to add",
    sub: r.added ? `Across ${count(r.days_created + r.days_updated, "day", "days")} in Days, under Commute.` : "Everything in this file is already in Days.",
    extra: [],
  }),
};

export default (changed?: () => void): void => openBackfillImport("tfl", spec, changed);
