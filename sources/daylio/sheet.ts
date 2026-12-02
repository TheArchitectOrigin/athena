// Daylio's import sheet: how to get the file, what it holds and what Athena keeps. The sheet itself is
// app/src/components/backfill-import.ts; this is opened from Sources through sources/sheets.ts. App only.
import { openBackfillImport, top, habitCounts, leftOut, moodRow, moodDone, habitsDone, list, count, type BackfillSpec } from "../../app/src/components/backfill-import";
import type { IconName } from "../../app/src/components/icons";
import { plural } from "../../app/src/lib/format";
import { MAX_CSV_BYTES, readText } from "../../app/src/lib/file-limits";
import { parseDaylio, type MoodDay } from "../../lib/daylio-csv";

const spec: BackfillSpec = {
  name: "Daylio",
  title: "Import your Daylio entries",
  accept: ".csv,text/csv",
  file: "daylio_export.csv",
  lede: "Daylio can export every entry as a spreadsheet. Athena takes the mood, the activities and the notes, day by day.",
  steps: [
    { title: "Open More, then Export entries", sub: "In Daylio, tap More at the bottom, then Export entries. Exporting needs Daylio Premium." },
    { title: "Choose CSV", sub: "Daylio makes daylio_export.csv. Save it to Files, or share it to this device." },
    { title: "Add it here", sub: "Run it again later with a newer export: nothing is added twice." },
  ],
  privacy: "Athena reads the file on this device. Moods and notes are encrypted on your server.",
  unit: ["entry", "entries"],
  wrong: "That isn't a Daylio export. In Daylio, open More, Export entries, and choose CSV.",
  empty: "There are no entries in that file.",
  read: async (files, o) => {
    const p = parseDaylio(await readText(files[0], MAX_CSV_BYTES), { today: o.today });
    const most = top(habitCounts(p.days));
    return {
      days: p.days,
      items: p.rows,
      headline: [p.rows, plural(p.rows, "entry", "entries")],
      size: (d) => (d as MoodDay).habits.length + 1,
      most: most.length ? `Most logged: ${list(most)}.` : undefined,
      left: [
        p.skipped.unknown_moods.length ? `Moods Athena doesn't know (${list(p.skipped.unknown_moods.slice(0, 3).map((m) => `“${m}”`))}) are left out. The rest of those entries comes over.` : "",
        ...leftOut(p.skipped, ["entry", "entries"]),
      ].filter(Boolean),
      rows: [
        { ...moodRow, title: `${count(p.moods, "mood", "moods")}, for the days you haven't rated` },
        { icon: "loop", title: `${count(p.habits.length, "activity", "activities")} as habits`, meta: "Each on the day you logged it" },
        ...(p.journals ? [{ icon: "pen" as IconName, title: `${count(p.journals, "day's notes", "days' notes")} in your journal`, meta: "Under “From Daylio”, after anything you wrote" }] : []),
      ],
    };
  },
  done: (r) => {
    const extra = [...moodDone(r), r.journals_added ? `${count(r.journals_added, "journal", "journals")} got Daylio's notes.` : ""].filter(Boolean);
    return habitsDone(r, extra);
  },
};

export default (changed?: () => void): void => openBackfillImport("daylio", spec, changed);
