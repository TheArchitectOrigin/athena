// Todoist's hourly check: the habits contract's `<day>:<task id>` (netlify/lib/connectors/activity-recent.ts).
import { habitEntry } from "../../lib/capabilities/habits";
import { habitsRecent, str, type Dated, type Row } from "../../netlify/lib/connectors/activity-recent";

/** Todoist: routines done that day (recurring, or labelled habit). It can't say what was missed. */
export function todoistRows(date: string, rows: Row[]): Dated[] {
  return rows.flatMap((t) => {
    const id = str(t.task_id);
    const name = str(t.name);
    if (!id || !name) return [];
    return [{ date, entry: habitEntry("todoist", date, { key: id, name, done: true, at: str(t.at) }) }];
  });
}

export const todoistRecent = habitsRecent("todoist", "routines_on", todoistRows, ["completed_tasks", "completed_events"]);
