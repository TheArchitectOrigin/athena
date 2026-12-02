// Bearable's import sheet: how to get the file, what it holds and what Athena keeps. The sheet itself is
// app/src/components/backfill-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openBackfillImport, top, habitCounts, leftOut, moodRow, moodDone, habitsDone, list, count, type BackfillSpec } from "../../app/src/components/backfill-import";
import type { IconName } from "../../app/src/components/icons";
import { plural } from "../../app/src/lib/format";
import { MAX_CSV_BYTES, readText } from "../../app/src/lib/file-limits";
import { parseBearable, type BearableDay } from "../../lib/bearable-csv";

const spec: BackfillSpec = {
  name: "Bearable",
  title: "Import from Bearable",
  accept: ".csv,text/csv",
  file: "bearable-export.csv",
  lede: "Bearable exports everything you've tracked, free. Athena takes mood, energy, symptoms and factors.",
  steps: [
    { title: "Open Bearable's settings", sub: "In Bearable, tap the menu, then Settings." },
    { title: "Export your data as CSV", sub: "Pick all time. Bearable saves a CSV, or emails it to you." },
    { title: "Add it here", sub: "Save the file to Files or your downloads first." },
  ],
  privacy: "Athena reads the file on this device. Symptoms and energy are encrypted, like your health data.",
  unit: ["day", "days"],
  wrong: "That isn't a Bearable export. In Bearable's settings, export your data as CSV and choose that file.",
  empty: "There's no mood, energy, symptom or factor in that file.",
  read: async (files, o) => {
    const p = parseBearable(await readText(files[0], MAX_CSV_BYTES), { today: o.today });
    const most = top(habitCounts(p.days));
    return {
      days: p.days,
      items: p.days.length,
      headline: [p.days.length, plural(p.days.length, "day", "days")],
      size: (d) => (d as BearableDay).habits.length + ((d as BearableDay).symptoms?.length ?? 0) + 1,
      most: most.length ? `Most common factors: ${list(most)}.` : undefined,
      left: leftOut(p.skipped, ["row", "rows"]),
      rows: [
        ...(p.moods ? [{ ...moodRow, title: `${count(p.moods, "mood", "moods")}, for the days you haven't rated` }] : []),
        ...(p.habits.length ? [{ icon: "loop" as IconName, title: `${count(p.habits.length, "factor", "factors")} as habits`, meta: "Caffeine, a walk, a late night: each on its day" }] : []),
        ...(p.health_days ? [{ icon: "shield" as IconName, title: `Symptoms and energy on ${count(p.health_days, "day", "days")}`, meta: "Encrypted like your health data and kept out of Days" }] : []),
      ],
    };
  },
  done: (r) => {
    const extra = [...moodDone(r), r.health_days ? `Symptoms and energy for ${count(r.health_days, "day", "days")} are encrypted, like your health data.` : ""].filter(Boolean);
    return habitsDone(r, extra);
  },
};

export default (changed?: () => void): void => openBackfillImport("bearable", spec, changed);
