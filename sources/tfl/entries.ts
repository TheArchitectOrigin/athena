// A TfL journey history day as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import { COMMUTE_GROUP } from "../../lib/day-imports";
import { habitKey } from "../../lib/capabilities/habits";
import type { JourneyDay } from "../../lib/tfl-csv";

export const TFL_SOURCE = "tfl";

const journeyKey = (title: string) => habitKey(title).slice(0, 60);

export const tflId = (day: string, start: string | undefined, title: string, n: number) => `${day}:${start ?? `n${n}`}:${journeyKey(title)}`;

export function tflEntries(d: JourneyDay): EntryInput[] {
  return d.journeys.map((j, i) => ({
    kind: "other",
    source: TFL_SOURCE,
    external_id: tflId(d.day, j.start, j.title, i),
    title: j.title,
    ...(j.start ? { subtitle: j.end ? `${j.start}–${j.end}` : j.start } : {}),
    group: COMMUTE_GROUP,
    ...(j.minutes ? { minutes: j.minutes } : {}),
    ...(j.note ? { note: j.note } : {}),
  }));
}
