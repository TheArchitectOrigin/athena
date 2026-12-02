/**
 * The `habits` capability: one Day entry per habit a day, kind `habit` in the group `habits`, count 1 when done and 0
 * when skipped or missed. Accounts (Habitify, Todoist's routines) and imports (Loop, Daylio, Bearable) write the same
 * shape under one id scheme, `<day>:<habitKey>`, where the key is the source's own stable id for the habit (Habitify's
 * habit id, Todoist's task id) or, for a file with none, the habit's name folded (habitKey).
 *
 * Days written before the scheme (Habitify and Todoist as `<id>:<day>`) keep their ids: the hourly check looks for the
 * old id on a day before writing (netlify/lib/connectors/activity-recent.ts), so a day is never written twice.
 *
 * Pure: types and checks, no I/O.
 */
import type { EntryInput } from "../day-types";

export interface HabitsMeta {
  /** It can say a habit was skipped or missed (count 0), not only done. */
  skips?: boolean;
  /** The hourly check writes all of its habits: the evening run writes only the day's line. */
  whole?: boolean;
}

export const HABIT_KIND = "habit" as const;
export const HABIT_GROUP = "habits" as const;
/** A skipped habit's count (migration 0034 allows 0). */
export const SKIPPED_COUNT = 0;

/** A habit's name folded to a key: case, accents and punctuation ignored. */
export const habitKey = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "habit";

/** The one id scheme: `<day>:<key>`. */
export const habitEntryId = (day: string, key: string) => `${day}:${key}`;

/** One habit on one day. */
export function habitEntry(source: string, day: string, h: { key: string; name: string; done: boolean; note?: string; at?: string }): EntryInput {
  return {
    kind: HABIT_KIND,
    group: HABIT_GROUP,
    source,
    external_id: habitEntryId(day, h.key),
    title: h.name,
    ...(h.done ? {} : { count: SKIPPED_COUNT }),
    ...(h.note ? { note: h.note } : {}),
    ...(h.at ? { at: h.at } : {}),
  };
}

const ID = /^\d{4}-\d{2}-\d{2}:[^\s:][^\s]{0,288}$/u;

/** What's wrong with one habit entry; empty when it fits. */
export function habitProblems(p: { date: string; entry: EntryInput }, source: string): string[] {
  const e = p.entry;
  const out: string[] = [];
  if (e.kind !== HABIT_KIND) out.push(`kind ${e.kind} isn't habit`);
  if (e.group !== HABIT_GROUP) out.push(`group ${e.group} isn't ${HABIT_GROUP}`);
  if (e.source !== source) out.push(`source ${e.source} isn't ${source}`);
  if (!ID.test(e.external_id) || !e.external_id.startsWith(`${p.date}:`)) out.push(`external_id ${e.external_id} isn't <day>:<key> for ${p.date}`);
  if (e.count !== undefined && e.count !== 0 && e.count !== 1) out.push("count is 1 (done) or 0 (skipped)");
  if (!e.title?.trim()) out.push("title is empty");
  return out;
}

/** A habit name from a file: control characters gone, Days' " · " kept for its own, one line, at most 120. */
export const habitName = (s: string) =>
  s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s*·\s*/g, " - ").replace(/\s+/g, " ").trim().slice(0, 120);

/** One habit on a day as a file gives it. */
export interface HabitMark {
  name: string;
  done: boolean;
  /** "skipped", "3 km", "2 of 3". */
  note?: string;
}

/** A day's habits as the device sent them, checked (at most 200). `required`: the day must have at least one. */
export function readHabitMarks(o: Record<string, unknown>, day: string, required: boolean, fail: (message: string) => Error): HabitMark[] {
  const raw = o.habits ?? [];
  if (!Array.isArray(raw) || (required && !raw.length) || raw.length > 200) throw fail(`days: ${day} needs its habits (at most 200)`);
  return raw.map((h) => {
    const x = (h ?? {}) as Record<string, unknown>;
    const name = habitName(typeof x.name === "string" ? x.name : "");
    if (!name) throw fail(`days: ${day} has a habit without a name`);
    if (typeof x.done !== "boolean") throw fail(`days: ${day}: each habit is done (true) or skipped (false)`);
    const note = typeof x.note === "string" ? x.note.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s*·\s*/g, " - ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
    return { name, done: x.done, ...(note ? { note } : {}) };
  });
}
