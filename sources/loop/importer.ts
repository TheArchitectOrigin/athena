// Loop Habit Tracker's export: the zip (or one CSV from it), read on the device (lib/loop-csv.ts). Each habit on each
// day it was ticked or skipped becomes a habit entry under the habits contract's id, `<day>:<habit key>`.
import { readDays, type Importer } from "../../lib/capabilities/importer";
import { readHabitMarks } from "../../lib/capabilities/habits";
import { ImportInputError } from "../../lib/capabilities/importer";
import { habitEntries } from "../../lib/day-imports";
import { parseLoopExport, type HabitDay } from "../../lib/loop-csv";

const fail = (m: string) => new ImportInputError(m);

export const loopImporter: Importer<HabitDay> = {
  source: "loop",
  sniff: (name, head) => (/loop habits csv\.zip$/i.test(name) ? 1 : /(^|\/)(habits|checkmarks)\.csv$/i.test(name) || /^Date,/.test(head) ? 0.6 : 0),
  async parse(files, o) {
    const p = parseLoopExport(files, { today: o.today });
    return { days: p.days, items: p.marks };
  },
  read: (raw) =>
    readDays<HabitDay>(raw, (o, day) => {
      const habits = readHabitMarks(o, day, true, fail);
      return { d: { day, habits }, n: habits.length };
    }),
  emit: (d) => ({ entries: habitEntries("loop")(d) }),
};
