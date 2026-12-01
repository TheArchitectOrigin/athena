// TfL's journey history (Oyster and contactless), CSV files read on the device (lib/tfl-csv.ts): each journey as an
// entry in the day's commute group. Charges never leave the device.
import { ImportInputError, readDays, text, whole, type Importer } from "../../lib/capabilities/importer";
import { tflEntries } from "../../lib/day-imports";
import { parseTfl, type Journey, type JourneyDay } from "../../lib/tfl-csv";

const fail = (m: string) => new ImportInputError(m);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const tflImporter: Importer<JourneyDay> = {
  source: "tfl",
  sniff: (name, head) => (/journey.?history/i.test(name) ? 0.9 : /journey\/action/i.test(head) && /charge/i.test(head) ? 1 : 0),
  async parse(files, o) {
    const days = new Map<string, Journey[]>();
    let items = 0;
    for (const f of files) {
      const p = parseTfl(f.text, { today: o.today });
      items += p.journeys;
      for (const d of p.days) days.set(d.day, [...(days.get(d.day) ?? []), ...d.journeys]);
    }
    return { days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, journeys]) => ({ day, journeys })), items };
  },
  read: (raw) =>
    readDays<JourneyDay>(raw, (o, day) => {
      const list = o.journeys;
      if (!Array.isArray(list) || !list.length) throw fail(`days: ${day} has no journeys`);
      const journeys = list.map((j): Journey => {
        const x = (j ?? {}) as Record<string, unknown>;
        const title = text(x.title, 170);
        if (!title) throw fail(`days: ${day} has a journey without stations`);
        const start = typeof x.start === "string" && HHMM.test(x.start) ? x.start : undefined;
        const end = typeof x.end === "string" && HHMM.test(x.end) ? x.end : undefined;
        const minutes = whole(x.minutes, 1, 240);
        const note = text(x.note, 40);
        return { title, ...(start ? { start } : {}), ...(end ? { end } : {}), ...(minutes ? { minutes } : {}), ...(x.bus === true ? { bus: true } : {}), ...(note ? { note } : {}) };
      });
      return { d: { day, journeys }, n: journeys.length };
    }),
  emit: (d) => ({ entries: tflEntries(d) }),
};
