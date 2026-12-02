// Bearable's CSV export, read on the device (lib/bearable-csv.ts): factors as habits, the mood, and symptoms and
// energy, which are health: sealed with the day's health under "bearable", never in Days.
import { ImportInputError, readDays, readMood, whole, type Importer } from "../../lib/capabilities/importer";
import { habitName, readHabitMarks } from "../../lib/capabilities/habits";
import { habitEntries } from "../../lib/day-imports";
import { parseBearable, type BearableDay, type Symptom } from "../../lib/bearable-csv";

const fail = (m: string) => new ImportInputError(m);

export const bearableImporter: Importer<BearableDay> = {
  source: "bearable",
  sniff: (name, head) => (/bearable/i.test(name) ? 1 : /date formatted/i.test(head) && /category/i.test(head) ? 0.8 : 0),
  async parse(files, o) {
    const p = parseBearable(files[0]?.text ?? "", { today: o.today });
    return { days: p.days, items: p.marks + p.moods + p.health_days };
  },
  read: (raw) =>
    readDays<BearableDay>(raw, (o, day) => {
      const habits = readHabitMarks(o, day, false, fail);
      const { mood } = readMood({ mood: o.mood }, day);
      const energy = o.energy === undefined ? undefined : whole(o.energy, 1, 5);
      if (o.energy !== undefined && energy === undefined) throw fail(`days: ${day}: energy is 1 to 5`);
      const rawS = o.symptoms ?? [];
      if (!Array.isArray(rawS) || rawS.length > 100) throw fail(`days: ${day}: symptoms is a list (at most 100)`);
      const symptoms: Symptom[] = rawS.map((s) => {
        const x = (s ?? {}) as Record<string, unknown>;
        const name = habitName(typeof x.name === "string" ? x.name : "");
        if (!name) throw fail(`days: ${day} has a symptom without a name`);
        const severity = whole(x.severity, 0, 10);
        return { name, ...(severity !== undefined ? { severity } : {}) };
      });
      if (!habits.length && !mood && !energy && !symptoms.length) throw fail(`days: ${day} has nothing in it`);
      return { d: { day, habits, ...(mood ? { mood } : {}), ...(energy ? { energy } : {}), ...(symptoms.length ? { symptoms } : {}) }, n: habits.length + symptoms.length + 1 };
    }),
  emit: (d) => ({
    entries: habitEntries("bearable")(d),
    ...(d.mood ? { mood: { mood: d.mood } } : {}),
    ...(d.energy || d.symptoms?.length ? { health: { ...(d.energy ? { energy: d.energy } : {}), ...(d.symptoms?.length ? { symptoms: d.symptoms } : {}) } } : {}),
  }),
};
