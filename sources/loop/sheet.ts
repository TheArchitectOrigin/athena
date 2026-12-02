// Loop Habit Tracker's import sheet: how to get the file, what it holds and what Athena keeps. The sheet itself is
// app/src/components/backfill-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openBackfillImport, top, habitCounts, leftOut, habitsDone, list, count, n, type BackfillSpec } from "../../app/src/components/backfill-import";
import { plural } from "../../app/src/lib/format";
import { MAX_CSV_BYTES, readText } from "../../app/src/lib/file-limits";
import { entriesFromZip, isZip } from "../../app/src/lib/takeout-zip";
import { parseLoopExport, type HabitDay } from "../../lib/loop-csv";

const spec: BackfillSpec = {
  name: "Loop Habit Tracker",
  title: "Import your habits",
  accept: ".zip,.csv,application/zip,text/csv",
  file: "Loop Habits CSV.zip",
  lede: "Loop keeps every tick on your phone. Export them once and Athena puts each habit on the day you did it.",
  steps: [
    { title: "Open Loop's settings", sub: "In Loop, tap the three dots at the top, then Settings." },
    { title: "Tap Export as CSV", sub: "Loop makes a zip of all your habits. Save it to Files or Google Drive, or email it to yourself." },
    { title: "Bring it here", sub: "Open Athena on the device that has the zip. You don't need to unzip it." },
  ],
  privacy: "Athena reads the zip on this device and sends only habit names, dates and whether you did or skipped each.",
  unit: ["check-in", "check-ins"],
  wrong: "That isn't Loop's export. In Loop, open Settings, tap Export as CSV, and choose the zip it makes.",
  empty: "There are no ticks in that export yet.",
  read: async (files, o) => {
    const entries = (await Promise.all(files.map(async (f) => ((await isZip(f)) ? entriesFromZip(f, /(^|\/)(Checkmarks|Habits)\.csv$/i, { paths: true }) : [{ name: f.name, text: await readText(f, MAX_CSV_BYTES) }])))).flat();
    const p = parseLoopExport(entries, { today: o.today });
    const done = p.days.reduce((k, d) => k + d.habits.filter((x) => x.done).length, 0);
    const skips = p.marks - done;
    const most = top(habitCounts(p.days));
    return {
      days: p.days,
      items: p.marks,
      headline: [done, plural(done, "habit ticked", "habits ticked")],
      size: (d) => (d as HabitDay).habits.length,
      most: most.length ? `Most often: ${list(most)}.` : undefined,
      left: [skips ? `And ${n(skips)} missed or skipped, which come over as skipped.` : "", ...leftOut(p.skipped, ["row", "rows"])].filter(Boolean),
      rows: [
        { icon: "loop", title: `${count(p.habits.length, "habit", "habits")} go into Days`, meta: "Each on the day you ticked it" },
        { icon: "check", title: "Missed days come over as skipped", meta: "So each day shows what you kept and what you didn't" },
      ],
    };
  },
  done: (r) => habitsDone(r),
};

export default (changed?: () => void): void => openBackfillImport("loop", spec, changed);
