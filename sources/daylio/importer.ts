// Daylio's CSV export, read on the device (lib/daylio-csv.ts): activities as habits, the mood, and notes for the
// day's journal under "From Daylio".
import { ImportInputError, readDays, readMood, type Importer } from "../../lib/capabilities/importer";
import { readHabitMarks } from "../../lib/capabilities/habits";
import { habitEntries } from "../../lib/day-imports";
import { parseDaylio, type MoodDay } from "../../lib/daylio-csv";

const fail = (m: string) => new ImportInputError(m);

export const daylioImporter: Importer<MoodDay> = {
  source: "daylio",
  sniff: (name, head) => (/daylio/i.test(name) ? 1 : /full_date|^﻿?year,date,weekday/i.test(head) && /\bmood\b/i.test(head) ? 0.8 : 0),
  async parse(files, o) {
    const p = parseDaylio(files[0]?.text ?? "", { today: o.today });
    return { days: p.days, items: p.marks + p.moods };
  },
  read: (raw) =>
    readDays<MoodDay>(raw, (o, day) => {
      const habits = readHabitMarks(o, day, false, fail);
      const m = readMood(o, day);
      if (!habits.length && !m.mood && !m.journal) throw fail(`days: ${day} has nothing in it`);
      return { d: { day, habits, ...m }, n: habits.length + 1 };
    }),
  emit: (d) => ({ entries: habitEntries("daylio")(d), ...(d.mood || d.journal ? { mood: { ...(d.mood ? { mood: d.mood } : {}), ...(d.journal ? { journal: d.journal } : {}) } } : {}) }),
};
