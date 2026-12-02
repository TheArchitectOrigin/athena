// Habitify's hourly check: the habits contract's `<day>:<habit id>` (netlify/lib/connectors/activity-recent.ts).
import { habitEntry } from "../../lib/capabilities/habits";
import { habitsRecent, str, type Dated, type Row } from "../../netlify/lib/connectors/activity-recent";

/** Habitify: one habit entry per habit a day, done (1) or not (0), its note as given, under the habits contract's id. */
export function habitifyRows(date: string, rows: Row[]): Dated[] {
  return rows.flatMap((h) => {
    const id = str(h.habit_id);
    const name = str(h.name);
    if (!id || !name) return [];
    return [{ date, entry: habitEntry("habitify", date, { key: id, name, done: h.done === true, note: str(h.note) }) }];
  });
}

export const habitifyRecent = habitsRecent("habitify", "habits_on", habitifyRows, ["habit_logs"]);
